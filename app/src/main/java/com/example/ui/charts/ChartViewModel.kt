package com.example.ui.charts

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.CandleDto
import com.example.data.api.IndicatorSpecDto
import com.example.data.api.QuoteTick
import com.example.data.api.SearchInstrumentItem
import com.example.data.repository.ChartRepository
import com.example.data.repository.IndicatorRequestDef
import com.example.data.repository.MarketRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.min

data class ChartUiState(
    val instId: String = "NSE:99926000",
    val symbol: String = "NIFTY 50",
    val timeframe: ChartTimeframe = ChartTimeframe.M5,
    val style: ChartStyle = ChartStyle.CANDLES,
    val display: ChartDisplayOptions = ChartDisplayOptions(),
    val candleCount: Int = 350,
    val candles: List<CandleDto> = emptyList(),
    val indicatorData: Map<String, Map<String, List<Double?>>> = emptyMap(),
    val volumeFrom: String? = null,
    val volumePending: Boolean = false,
    val liveQuote: QuoteTick? = null,
    val catalog: List<IndicatorSpecDto> = emptyList(),
    val indicators: List<ActiveIndicator> = listOf(
        ActiveIndicator(
            id = "ema1",
            type = "ema",
            label = "EMA (21)",
            overlay = true,
            params = mapOf("period" to "21", "source" to "close"),
            colorIndex = 0,
        ),
    ),
    val drawings: List<ChartDrawing> = emptyList(),
    val activeTool: DrawingTool = DrawingTool.NONE,
    val pendingPoint: Pair<Int, Double>? = null, // first tap for 2-point tools (Trend, Fib)
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    val isLoading: Boolean = false,
    val error: String? = null,
    val message: String? = null,
)

class ChartViewModel(
    private val chartRepository: ChartRepository,
    private val marketRepository: MarketRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChartUiState())
    val uiState: StateFlow<ChartUiState> = _uiState.asStateFlow()

    private var baseUrl: String = ""
    private var pollJob: Job? = null
    private var sseJob: Job? = null
    private var active = false
    private var pendingInstrument: Pair<String, String>? = null

    private val undoStack = ArrayDeque<List<ChartDrawing>>()
    private val redoStack = ArrayDeque<List<ChartDrawing>>()
    private var colorCursor = 1

    fun attach(serverBaseUrl: String) {
        if (serverBaseUrl.isBlank()) return
        baseUrl = serverBaseUrl
        active = true
        pendingInstrument?.let { (id, sym) ->
            pendingInstrument = null
            _uiState.update { it.copy(instId = id, symbol = sym, candles = emptyList(), indicatorData = emptyMap()) }
        }
        loadCatalogIfNeeded()
        startPolling()
        startQuoteStream()
    }

    fun detach() {
        active = false
        pollJob?.cancel()
        pollJob = null
        sseJob?.cancel()
        sseJob = null
    }

    fun stop() {
        detach()
        baseUrl = ""
        undoStack.clear()
        redoStack.clear()
        pendingInstrument = null
        _uiState.value = ChartUiState()
    }

    fun openInstrument(instId: String, symbol: String) {
        if (instId.isBlank()) return
        if (baseUrl.isBlank()) {
            pendingInstrument = instId to symbol
            return
        }
        undoStack.clear()
        redoStack.clear()
        _uiState.update {
            it.copy(
                instId = instId,
                symbol = symbol,
                candles = emptyList(),
                indicatorData = emptyMap(),
                liveQuote = null,
                drawings = emptyList(),
                pendingPoint = null,
                activeTool = DrawingTool.NONE,
                canUndo = false,
                canRedo = false,
                candleCount = 350,
                error = null,
            )
        }
        if (active) {
            startPolling()
            startQuoteStream()
        }
    }

    fun selectInstrument(item: SearchInstrumentItem) {
        openInstrument(item.id, item.symbol)
    }

    fun selectTimeframe(tf: ChartTimeframe) {
        _uiState.update {
            it.copy(
                timeframe = tf,
                pendingPoint = null,
                error = null,
            )
        }
        startPolling()
    }

    fun selectStyle(style: ChartStyle) {
        _uiState.update { it.copy(style = style) }
    }

    fun updateDisplay(options: ChartDisplayOptions) {
        _uiState.update { it.copy(display = options) }
    }

    fun loadMoreCandles() {
        _uiState.update { it.copy(candleCount = (it.candleCount + 350).coerceAtMost(2400)) }
        refreshNow()
    }

    fun addIndicator(spec: IndicatorSpecDto) {
        val current = _uiState.value.indicators
        if (current.size >= 12) {
            _uiState.update { it.copy(message = "Maximum 12 indicators per chart") }
            return
        }
        var n = 1
        while (current.any { it.id == "${spec.type}$n" }) n++
        val params = defaultParamsFor(spec)
        val periodTag = params["period"]?.let { " ($it)" }.orEmpty()
        val entry = ActiveIndicator(
            id = "${spec.type}$n",
            type = spec.type,
            label = "${spec.label}$periodTag",
            overlay = spec.overlay || spec.type in OverlayOutputKeys,
            params = params,
            colorIndex = (colorCursor++) % IndicatorPalette.size,
        )
        _uiState.update {
            it.copy(
                indicators = it.indicators + entry,
                message = "Added ${entry.label}",
            )
        }
        refreshNow()
    }

    fun toggleIndicatorHidden(id: String) {
        _uiState.update { current ->
            current.copy(
                indicators = current.indicators.map { if (it.id == id) it.copy(hidden = !it.hidden) else it },
            )
        }
    }

    fun removeIndicator(id: String) {
        _uiState.update { current ->
            current.copy(
                indicators = current.indicators.filterNot { it.id == id },
                indicatorData = current.indicatorData - id,
            )
        }
    }

    fun updateIndicatorParams(id: String, newParams: Map<String, String>) {
        _uiState.update { current ->
            val next = current.indicators.map { ind ->
                if (ind.id != id) ind
                else {
                    val spec = current.catalog.firstOrNull { it.type == ind.type }
                    val base = spec?.label ?: ind.type.uppercase()
                    val periodTag = newParams["period"]?.let { " ($it)" }.orEmpty()
                    ind.copy(params = newParams, label = "$base$periodTag")
                }
            }
            current.copy(indicators = next)
        }
        refreshNow()
    }

    // --- Drawings ---

    fun selectTool(tool: DrawingTool) {
        _uiState.update { it.copy(activeTool = tool, pendingPoint = null) }
    }

    fun onChartTapForDrawing(barIndex: Int, price: Double) {
        val s = _uiState.value
        val tool = s.activeTool
        if (tool == DrawingTool.NONE) return
        if (tool.pointsNeeded == 1) {
            pushDrawing(ChartDrawing(tool = tool, index1 = barIndex, price1 = price))
            _uiState.update { it.copy(activeTool = DrawingTool.NONE, pendingPoint = null, message = "${tool.label} added") }
        } else {
            val first = s.pendingPoint
            if (first == null) {
                _uiState.update { it.copy(pendingPoint = barIndex to price) }
            } else {
                pushDrawing(
                    ChartDrawing(
                        tool = tool,
                        index1 = first.first,
                        price1 = first.second,
                        index2 = barIndex,
                        price2 = price,
                    ),
                )
                _uiState.update { it.copy(activeTool = DrawingTool.NONE, pendingPoint = null, message = "${tool.label} added") }
            }
        }
    }

    private fun pushDrawing(d: ChartDrawing) {
        undoStack.addLast(_uiState.value.drawings)
        if (undoStack.size > 50) undoStack.removeFirst()
        redoStack.clear()
        _uiState.update {
            it.copy(
                drawings = it.drawings + d,
                canUndo = undoStack.isNotEmpty(),
                canRedo = false,
            )
        }
    }

    fun undoDrawing() {
        val prev = undoStack.removeLastOrNull() ?: return
        redoStack.addLast(_uiState.value.drawings)
        _uiState.update {
            it.copy(drawings = prev, canUndo = undoStack.isNotEmpty(), canRedo = redoStack.isNotEmpty())
        }
    }

    fun redoDrawing() {
        val next = redoStack.removeLastOrNull() ?: return
        undoStack.addLast(_uiState.value.drawings)
        _uiState.update {
            it.copy(drawings = next, canUndo = undoStack.isNotEmpty(), canRedo = redoStack.isNotEmpty())
        }
    }

    fun clearDrawings() {
        if (_uiState.value.drawings.isEmpty()) return
        undoStack.addLast(_uiState.value.drawings)
        redoStack.clear()
        _uiState.update {
            it.copy(
                drawings = emptyList(),
                pendingPoint = null,
                canUndo = undoStack.isNotEmpty(),
                canRedo = false,
                message = "Cleared drawings",
            )
        }
    }

    fun clearMessage() {
        _uiState.update { it.copy(message = null) }
    }

    fun refreshNow() {
        if (baseUrl.isBlank()) return
        viewModelScope.launch { fetchCandles() }
    }

    private fun loadCatalogIfNeeded() {
        if (_uiState.value.catalog.isNotEmpty() || baseUrl.isBlank()) return
        viewModelScope.launch {
            chartRepository.getCatalog(baseUrl)
                .onSuccess { cat -> _uiState.update { it.copy(catalog = cat.indicators) } }
        }
    }

    private fun startPolling() {
        pollJob?.cancel()
        pollJob = viewModelScope.launch {
            if (_uiState.value.candles.isEmpty()) {
                _uiState.update { it.copy(isLoading = true, error = null) }
            }
            while (active) {
                fetchCandles()
                delay(3_500L)
            }
        }
    }

    private suspend fun fetchCandles() {
        val url = baseUrl
        if (url.isBlank()) return
        val s = _uiState.value
        val reqInds = s.indicators.map { ind ->
            val spec = s.catalog.firstOrNull { it.type == ind.type }
            IndicatorRequestDef(
                id = ind.id,
                type = ind.type,
                params = toApiParams(ind.params, spec),
            )
        }
        chartRepository.getCandles(
            baseUrl = url,
            instId = s.instId,
            interval = s.timeframe.minutes,
            count = s.candleCount,
            indicators = reqInds,
        ).onSuccess { resp ->
            // Ignore stale response if user switched instrument mid-flight
            if (_uiState.value.instId != resp.id) return@onSuccess
            _uiState.update {
                it.copy(
                    symbol = resp.symbol.ifBlank { it.symbol },
                    candles = resp.candles,
                    indicatorData = resp.indicators,
                    volumeFrom = resp.volumeFrom,
                    volumePending = resp.volumePending,
                    isLoading = false,
                    error = null,
                )
            }
        }.onFailure { err ->
            _uiState.update {
                it.copy(isLoading = false, error = chartRepository.readableError(err))
            }
        }
    }

    private fun startQuoteStream() {
        val url = baseUrl
        val id = _uiState.value.instId
        if (url.isBlank() || id.isBlank() || !active) return
        sseJob?.cancel()
        sseJob = viewModelScope.launch {
            marketRepository.streamTicks(url, listOf(id)).collect { delta ->
                val tick = delta[id] ?: return@collect
                _uiState.update { current ->
                    val ltp = tick.ltp
                    val updatedCandles = if (ltp != null && current.candles.isNotEmpty()) {
                        val last = current.candles.last()
                        val patched = last.copy(
                            c = ltp,
                            h = max(last.h, ltp),
                            l = min(last.l, ltp),
                        )
                        current.candles.dropLast(1) + patched
                    } else current.candles
                    current.copy(liveQuote = tick, candles = updatedCandles)
                }
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        detach()
    }
}
