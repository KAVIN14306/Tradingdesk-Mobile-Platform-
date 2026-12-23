package com.example.ui.codespace

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.PineSampleDto
import com.example.data.repository.AutomationRepository
import com.example.data.repository.PineIndicatorResult
import com.example.data.repository.PineParseMeta
import com.example.data.repository.PineRunConfig
import com.example.data.repository.SavedPineScript
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

enum class CodespaceTab(val label: String) {
    STRATEGY("Strategy"),
    INDICATOR("Indicator"),
}

data class CodespaceUiState(
    val tab: CodespaceTab = CodespaceTab.STRATEGY,
    val strategySource: String = DEFAULT_STRATEGY_SOURCE,
    val indicatorSource: String = DEFAULT_INDICATOR_SOURCE,
    val scriptName: String = "",
    val samplesLoading: Boolean = false,
    val strategySamples: List<PineSampleDto> = emptyList(),
    val indicatorSamples: List<PineSampleDto> = emptyList(),
    val savedScripts: List<SavedPineScript> = emptyList(),
    val parsing: Boolean = false,
    val parseMeta: PineParseMeta? = null,
    val parseError: String? = null,
    val inputValues: Map<String, String> = emptyMap(),
    val inputBools: Map<String, Boolean> = emptyMap(),
    // Strategy backtest runner config
    val underlying: String = "NIFTY",
    val underlyingLabel: String = "NIFTY 50",
    val interval: Int = 5,
    val fromDate: String = defaultDateOffset(-90),
    val toDate: String = defaultDateOffset(0),
    val lots: String = "1",
    val mode: String = "underlying", // "underlying" | "options"
    val expiry: String = "CURRENT_WEEK",
    val strikeType: String = "ATM",
    val strikeSteps: String = "0",
    val slippagePoints: String = "0",
    val processOrdersOnClose: Boolean = false,
    val chargesOn: Boolean = true,
    val ivMode: String = "FIXED",
    val ivValue: String = "14",
    val ivSkew: String = "0.8",
    val longAction: String = "BUY",
    val longOptType: String = "CE",
    val shortAction: String = "BUY",
    val shortOptType: String = "PE",
    // Indicator preview config
    val indicatorInstId: String = "NSE:99926000",
    val indicatorSymbol: String = "NIFTY",
    val indicatorInterval: Int = 5,
    val indicatorCount: Int = 300,
    val indicatorResult: PineIndicatorResult? = null,
    // Action states
    val running: Boolean = false,
    val error: String? = null,
    val lastMessage: String? = null,
) {
    val activeSource: String
        get() = if (tab == CodespaceTab.STRATEGY) strategySource else indicatorSource
}

private fun defaultDateOffset(days: Int): String {
    val cal = Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata"))
    cal.add(Calendar.DAY_OF_YEAR, days)
    return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.time)
}

private const val DEFAULT_STRATEGY_SOURCE = """//@version=5
strategy("EMA Crossover", overlay=true)
fast = input.int(9, "Fast EMA", minval=1)
slow = input.int(21, "Slow EMA", minval=1)
f = ta.ema(close, fast)
s = ta.ema(close, slow)
if ta.crossover(f, s)
    strategy.entry("Long", strategy.long)
if ta.crossunder(f, s)
    strategy.close("Long")
"""

private const val DEFAULT_INDICATOR_SOURCE = """//@version=5
indicator("EMA Ribbon", overlay=true)
fastLen = input.int(9, "Fast EMA", minval=1)
slowLen = input.int(21, "Slow EMA", minval=1)
plot(ta.ema(close, fastLen), "Fast", color=color.blue)
plot(ta.ema(close, slowLen), "Slow", color=color.orange)
"""

class CodespaceViewModel(
    private val repository: AutomationRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(CodespaceUiState())
    val uiState: StateFlow<CodespaceUiState> = _uiState.asStateFlow()

    private var activeBaseUrl: String = ""
    private var parseJob: Job? = null
    private var loadedForUrl: String? = null

    fun ensureLoaded(baseUrl: String) {
        if (baseUrl.isBlank()) return
        activeBaseUrl = baseUrl
        if (loadedForUrl == baseUrl) return
        loadedForUrl = baseUrl

        viewModelScope.launch {
            val saved = repository.scriptsStore.load()
            _uiState.update { it.copy(savedScripts = saved, samplesLoading = true) }
            val strat = repository.getStrategySamples(baseUrl).getOrDefault(emptyList())
            val ind = repository.getIndicatorSamples(baseUrl).getOrDefault(emptyList())
            _uiState.update {
                it.copy(
                    samplesLoading = false,
                    strategySamples = strat,
                    indicatorSamples = ind,
                )
            }
            scheduleParse(immediate = true)
        }
    }

    fun stop() {
        parseJob?.cancel()
        parseJob = null
        loadedForUrl = null
        activeBaseUrl = ""
        _uiState.value = CodespaceUiState()
    }

    fun selectTab(tab: CodespaceTab) {
        if (_uiState.value.tab == tab) return
        _uiState.update {
            it.copy(
                tab = tab,
                error = null,
                parseMeta = null,
                parseError = null,
            )
        }
        scheduleParse(immediate = true)
    }

    fun updateSource(code: String) {
        _uiState.update {
            if (it.tab == CodespaceTab.STRATEGY) it.copy(strategySource = code, error = null)
            else it.copy(indicatorSource = code, error = null)
        }
        scheduleParse(immediate = false)
    }

    fun loadSample(sample: PineSampleDto) {
        _uiState.update {
            val next = if (it.tab == CodespaceTab.STRATEGY) {
                it.copy(strategySource = sample.code, scriptName = sample.name, error = null)
            } else {
                it.copy(indicatorSource = sample.code, scriptName = sample.name, error = null)
            }
            next
        }
        scheduleParse(immediate = true)
    }

    fun loadSavedScript(script: SavedPineScript) {
        val targetTab = if (script.kind == "indicator") CodespaceTab.INDICATOR else CodespaceTab.STRATEGY
        _uiState.update {
            if (targetTab == CodespaceTab.STRATEGY) {
                it.copy(tab = targetTab, strategySource = script.source, scriptName = script.name, error = null)
            } else {
                it.copy(tab = targetTab, indicatorSource = script.source, scriptName = script.name, error = null)
            }
        }
        scheduleParse(immediate = true)
    }

    fun saveCurrentScript(name: String) {
        val st = _uiState.value
        val src = st.activeSource
        if (src.isBlank()) return
        val kind = if (st.tab == CodespaceTab.STRATEGY) "strategy" else "indicator"
        val cleanName = name.trim().ifBlank { st.parseMeta?.title?.ifBlank { "Untitled script" } ?: "Untitled script" }
        viewModelScope.launch {
            val next = repository.scriptsStore.save(cleanName, kind, src)
            _uiState.update { it.copy(savedScripts = next, scriptName = cleanName, lastMessage = "Saved \"$cleanName\".") }
        }
    }

    fun deleteSavedScript(id: String) {
        viewModelScope.launch {
            val next = repository.scriptsStore.delete(id)
            _uiState.update { it.copy(savedScripts = next, lastMessage = "Script deleted.") }
        }
    }

    fun updateScriptName(v: String) = _uiState.update { it.copy(scriptName = v) }
    fun setUnderlying(key: String, label: String) = _uiState.update { it.copy(underlying = key, underlyingLabel = label) }
    fun setInterval(iv: Int) = _uiState.update { it.copy(interval = iv) }
    fun setFromDate(v: String) = _uiState.update { it.copy(fromDate = v) }
    fun setToDate(v: String) = _uiState.update { it.copy(toDate = v) }
    fun setLots(v: String) = _uiState.update { it.copy(lots = v.filter { ch -> ch.isDigit() }) }
    fun setMode(v: String) = _uiState.update { it.copy(mode = v) }
    fun setExpiry(v: String) = _uiState.update { it.copy(expiry = v) }
    fun setStrikeType(v: String) = _uiState.update { it.copy(strikeType = v) }
    fun setStrikeSteps(v: String) = _uiState.update { it.copy(strikeSteps = v.filter { ch -> ch.isDigit() || ch == '-' }) }
    fun setSlippagePoints(v: String) = _uiState.update { it.copy(slippagePoints = v) }
    fun setProcessOrdersOnClose(v: Boolean) = _uiState.update { it.copy(processOrdersOnClose = v) }
    fun setChargesOn(v: Boolean) = _uiState.update { it.copy(chargesOn = v) }
    fun setIvMode(v: String) = _uiState.update { it.copy(ivMode = v) }
    fun setIvValue(v: String) = _uiState.update { it.copy(ivValue = v) }
    fun setIvSkew(v: String) = _uiState.update { it.copy(ivSkew = v) }
    fun setLongAction(v: String) = _uiState.update { it.copy(longAction = v) }
    fun setLongOptType(v: String) = _uiState.update { it.copy(longOptType = v) }
    fun setShortAction(v: String) = _uiState.update { it.copy(shortAction = v) }
    fun setShortOptType(v: String) = _uiState.update { it.copy(shortOptType = v) }

    fun setIndicatorInstrument(instId: String, symbol: String) =
        _uiState.update { it.copy(indicatorInstId = instId, indicatorSymbol = symbol) }
    fun setIndicatorInterval(iv: Int) = _uiState.update { it.copy(indicatorInterval = iv) }
    fun setIndicatorCount(count: Int) = _uiState.update { it.copy(indicatorCount = count) }

    fun setInputText(name: String, value: String) {
        _uiState.update { it.copy(inputValues = it.inputValues + (name to value)) }
    }

    fun setInputBool(name: String, value: Boolean) {
        _uiState.update { it.copy(inputBools = it.inputBools + (name to value)) }
    }

    fun clearMessage() = _uiState.update { it.copy(lastMessage = null) }
    fun clearError() = _uiState.update { it.copy(error = null) }

    private fun scheduleParse(immediate: Boolean) {
        val url = activeBaseUrl
        if (url.isBlank()) return
        parseJob?.cancel()
        parseJob = viewModelScope.launch {
            if (!immediate) delay(600)
            val src = _uiState.value.activeSource
            if (src.isBlank()) {
                _uiState.update { it.copy(parsing = false, parseMeta = null, parseError = null) }
                return@launch
            }
            _uiState.update { it.copy(parsing = true, parseError = null) }
            repository.parsePine(url, src)
                .onSuccess { meta ->
                    _uiState.update { st ->
                        val nextVals = st.inputValues.toMutableMap()
                        val nextBools = st.inputBools.toMutableMap()
                        meta.inputs.forEach { inp ->
                            if (inp.type == "bool") {
                                if (!nextBools.containsKey(inp.name)) nextBools[inp.name] = inp.defaultBool
                            } else {
                                if (!nextVals.containsKey(inp.name)) nextVals[inp.name] = inp.defaultValue
                            }
                        }
                        st.copy(
                            parsing = false,
                            parseMeta = meta,
                            parseError = null,
                            inputValues = nextVals,
                            inputBools = nextBools,
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(parsing = false, parseError = repository.readableError(err)) }
                }
        }
    }

    private fun buildTypedInputs(): Map<String, Any> {
        val st = _uiState.value
        val defs = st.parseMeta?.inputs ?: return emptyMap()
        val out = mutableMapOf<String, Any>()
        defs.forEach { inp ->
            when (inp.type) {
                "bool" -> out[inp.name] = st.inputBools[inp.name] ?: inp.defaultBool
                "int" -> st.inputValues[inp.name]?.toIntOrNull()?.let { out[inp.name] = it }
                "float" -> st.inputValues[inp.name]?.toDoubleOrNull()?.let { out[inp.name] = it }
                else -> {
                    val v = st.inputValues[inp.name] ?: inp.defaultValue
                    if (v.isNotBlank()) out[inp.name] = v
                }
            }
        }
        return out
    }

    fun runStrategyBacktest(onSuccess: (String) -> Unit) {
        val url = activeBaseUrl
        if (url.isBlank()) return
        val st = _uiState.value
        if (st.strategySource.isBlank()) {
            _uiState.update { it.copy(error = "Paste your Pine Script strategy first.") }
            return
        }
        val cfg = PineRunConfig(
            source = st.strategySource,
            underlying = st.underlying,
            interval = st.interval,
            from = st.fromDate,
            to = st.toDate,
            lots = st.lots.toIntOrNull()?.coerceAtLeast(1) ?: 1,
            mode = st.mode,
            expiry = st.expiry,
            strikeType = st.strikeType,
            strikeSteps = st.strikeSteps.toIntOrNull() ?: 0,
            slippagePoints = st.slippagePoints.toDoubleOrNull() ?: 0.0,
            processOrdersOnClose = st.processOrdersOnClose,
            chargesOn = st.chargesOn,
            ivMode = st.ivMode,
            ivValue = st.ivValue.toDoubleOrNull() ?: 14.0,
            ivSkew = st.ivSkew.toDoubleOrNull() ?: 0.8,
            longAction = st.longAction,
            longOptType = st.longOptType,
            shortAction = st.shortAction,
            shortOptType = st.shortOptType,
            inputs = buildTypedInputs(),
        )
        val runName = st.scriptName.trim().ifBlank { st.parseMeta?.title?.ifBlank { "Pine Strategy" } ?: "Pine Strategy" }
        viewModelScope.launch {
            _uiState.update { it.copy(running = true, error = null) }
            repository.runPineStrategy(url, runName, cfg)
                .onSuccess { runId ->
                    _uiState.update { it.copy(running = false, lastMessage = "Backtest completed.") }
                    onSuccess(runId)
                }
                .onFailure { err ->
                    _uiState.update { it.copy(running = false, error = repository.readableError(err)) }
                }
        }
    }

    fun runIndicatorPreview() {
        val url = activeBaseUrl
        if (url.isBlank()) return
        val st = _uiState.value
        if (st.indicatorSource.isBlank()) {
            _uiState.update { it.copy(error = "Paste your Pine Script indicator first.") }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(running = true, error = null) }
            repository.previewPineIndicator(
                baseUrl = url,
                source = st.indicatorSource,
                instId = st.indicatorInstId,
                interval = st.indicatorInterval,
                count = st.indicatorCount,
                inputs = buildTypedInputs(),
            )
                .onSuccess { result ->
                    _uiState.update {
                        it.copy(
                            running = false,
                            indicatorResult = result,
                            lastMessage = "Rendered ${result.candles.size} bars, ${result.plots.size} plot(s).",
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(running = false, error = repository.readableError(err)) }
                }
        }
    }
}
