package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.PlaceOrderRequest
import com.example.data.api.QuoteTick
import com.example.data.api.RequiredFundsItem
import com.example.data.api.RequiredFundsResponse
import com.example.data.api.SearchInstrumentItem
import com.example.data.api.TradeModeResponse
import com.example.data.repository.MarketRepository
import com.example.data.repository.TradingRepository
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrderTicketSheet(
    inst: SearchInstrumentItem,
    initialSide: String = "BUY",
    serverBaseUrl: String,
    tradeMode: TradeModeResponse?,
    marketRepository: MarketRepository,
    tradingRepository: TradingRepository,
    onDismiss: () -> Unit,
    onOrderPlaced: (String) -> Unit,
) {
    val c = TradingTheme.colors
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val isReal = tradeMode?.isReal == true

    var quote by remember(inst.id) { mutableStateOf<QuoteTick?>(null) }
    var side by remember(inst.id, initialSide) { mutableStateOf(initialSide) }
    var lots by remember(inst.id) { mutableIntStateOf(1) }
    var orderType by remember(inst.id) { mutableStateOf("MARKET") }
    var product by remember(inst.id) { mutableStateOf("INTRADAY") }
    var priceText by remember(inst.id) { mutableStateOf("") }
    var triggerText by remember(inst.id) { mutableStateOf("") }
    var slText by remember(inst.id) { mutableStateOf("") }
    var tpText by remember(inst.id) { mutableStateOf("") }
    var realConfirmed by remember(inst.id) { mutableStateOf(false) }

    var funds by remember { mutableStateOf<RequiredFundsResponse?>(null) }
    var fundsError by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val lot = (inst.lot ?: 1).coerceAtLeast(1)
    val qty = lots * lot
    val isDeriv = inst.type == "OPT" || inst.type == "FUT" ||
        inst.exch in setOf("NFO", "BFO", "MCX", "CDS")

    // Load live quote
    LaunchedEffect(inst.id, serverBaseUrl) {
        marketRepository.getQuotes(serverBaseUrl, listOf(inst.id))
            .onSuccess { quote = it[inst.id] }
    }

    // Debounced required funds check matching Funds.jsx
    val effectiveLimitPrice = priceText.toDoubleOrNull()?.takeIf { it > 0.0 }
    LaunchedEffect(inst.id, side, qty, orderType, effectiveLimitPrice, serverBaseUrl) {
        if (qty <= 0) {
            funds = null
            return@LaunchedEffect
        }
        delay(300)
        val priceArg = if (orderType == "LIMIT" || orderType == "SL") effectiveLimitPrice else null
        tradingRepository.getRequiredFunds(
            serverBaseUrl,
            listOf(RequiredFundsItem(instId = inst.id, side = side, qty = qty, price = priceArg)),
        ).onSuccess {
            funds = it
            fundsError = false
        }.onFailure {
            fundsError = true
        }
    }

    val ltp = quote?.ltp
    val submitEnabled = qty > 0 && !busy && (!isReal || realConfirmed)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = c.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = (if (isReal) "REAL order: " else "") + inst.symbol,
                style = MaterialTheme.typography.titleLarge,
                color = c.ink,
            )

            if (isReal) {
                StatusBanner(
                    text = "Real money. This order routes to your ${tradeMode.execBrokerName ?: "broker"} account.",
                    tone = BannerTone.ERROR,
                )
            }

            // Live quote row
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column {
                    Text(
                        text = ltp?.let { Formatters.number(it, 2) } ?: "—",
                        style = MaterialTheme.typography.headlineMedium.merge(TabularNumberStyle),
                        color = c.ink,
                    )
                    quote?.changePct?.let { chg ->
                        Text(
                            text = Formatters.pct(chg),
                            style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                            color = if (chg > 0) c.up else if (chg < 0) c.down else c.ink2,
                        )
                    }
                }
                if (quote?.bid != null || quote?.ask != null) {
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = "Bid ${Formatters.number(quote?.bid, 2)}",
                            style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                            color = c.ink2,
                        )
                        Text(
                            text = "Ask ${Formatters.number(quote?.ask, 2)}",
                            style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                            color = c.ink2,
                        )
                    }
                }
            }

            // BUY / SELL segmented toggle
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(c.surface3)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                listOf("BUY" to c.up, "SELL" to c.down).forEach { (option, tone) ->
                    val selected = side == option
                    Surface(
                        onClick = { side = option },
                        shape = RoundedCornerShape(8.dp),
                        color = if (selected) tone else Color.Transparent,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .testTag("ticket_side_${option.lowercase()}"),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Text(
                                text = option,
                                style = MaterialTheme.typography.labelLarge,
                                color = if (selected) Color.White else c.ink2,
                            )
                        }
                    }
                }
            }

            // Lots / Qty stepper
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = c.surface2,
                border = BorderStroke(1.dp, c.line),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text(
                            text = if (lot > 1) "Lots (1 lot = $lot)" else "Quantity",
                            style = MaterialTheme.typography.labelMedium,
                            color = c.ink2,
                        )
                        Text(
                            text = "${Formatters.number(qty.toDouble(), 0)} qty" +
                                (ltp?.let { " · ~${Formatters.rupees(qty * it)}" }.orEmpty()),
                            style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                            color = c.ink3,
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = { if (lots > 1) lots-- },
                            modifier = Modifier.testTag("ticket_lots_minus"),
                        ) {
                            Icon(Icons.Outlined.Remove, contentDescription = "Decrease lots", modifier = Modifier.size(20.dp))
                        }
                        Text(
                            text = "$lots",
                            style = MaterialTheme.typography.titleMedium.merge(TabularNumberStyle),
                            color = c.ink,
                            modifier = Modifier.padding(horizontal = 8.dp),
                        )
                        IconButton(
                            onClick = { if (lots < 1000) lots++ },
                            modifier = Modifier.testTag("ticket_lots_plus"),
                        ) {
                            Icon(Icons.Outlined.Add, contentDescription = "Increase lots", modifier = Modifier.size(20.dp))
                        }
                    }
                }
            }

            // Order type chips
            val types = if (isReal) listOf("MARKET", "LIMIT", "SL", "SLM") else listOf("MARKET", "LIMIT", "SLM")
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                types.forEach { t ->
                    FilterChip(
                        selected = orderType == t,
                        onClick = { orderType = t },
                        label = { Text(if (t == "SLM") "SL-M" else t.lowercase().replaceFirstChar { it.uppercase() }) },
                        modifier = Modifier.testTag("ticket_type_${t.lowercase()}"),
                    )
                }
            }

            // Product type in real mode
            if (isReal) {
                val options = if (isDeriv) listOf("INTRADAY" to "Intraday", "CARRYFORWARD" to "Carry fwd")
                else listOf("INTRADAY" to "Intraday", "DELIVERY" to "Delivery")
                val validProduct = if (options.any { it.first == product }) product else "INTRADAY"
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    options.forEach { (key, label) ->
                        FilterChip(
                            selected = validProduct == key,
                            onClick = { product = key },
                            label = { Text(label) },
                        )
                    }
                }
            }

            // Conditional Limit / Trigger price inputs
            if (orderType == "LIMIT" || orderType == "SL") {
                OutlinedTextField(
                    value = priceText,
                    onValueChange = { priceText = it },
                    label = { Text("Limit price") },
                    placeholder = { ltp?.let { Text(Formatters.number(it, 2)) } },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth().testTag("ticket_limit_price"),
                )
            }
            if (orderType == "SL" || orderType == "SLM") {
                OutlinedTextField(
                    value = triggerText,
                    onValueChange = { triggerText = it },
                    label = { Text("Trigger price") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth().testTag("ticket_trigger_price"),
                )
            }

            // Optional SL / TP in Paper mode
            if (!isReal) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedTextField(
                        value = slText,
                        onValueChange = { slText = it },
                        label = { Text("SL price (opt)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f).testTag("ticket_sl_price"),
                    )
                    OutlinedTextField(
                        value = tpText,
                        onValueChange = { tpText = it },
                        label = { Text("Target (opt)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f).testTag("ticket_tp_price"),
                    )
                }
            }

            // Live FundsBox
            FundsBox(funds = funds, failed = fundsError)

            if (isReal) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { realConfirmed = !realConfirmed }
                        .padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = realConfirmed,
                        onCheckedChange = { realConfirmed = it },
                        modifier = Modifier.testTag("ticket_real_confirm_checkbox"),
                    )
                    Text(
                        text = "I understand this places a real order with real money",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.ink,
                    )
                }
            }

            if (!error.isNullOrBlank()) {
                StatusBanner(text = error!!, tone = BannerTone.ERROR)
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    modifier = Modifier.weight(1f).height(48.dp).testTag("ticket_cancel_button"),
                ) {
                    Text("Cancel")
                }
                Button(
                    onClick = {
                        scope.launch {
                            busy = true
                            error = null
                            val pVal = if (orderType == "LIMIT" || orderType == "SL") priceText.toDoubleOrNull() else null
                            val tVal = if (orderType == "SL" || orderType == "SLM") triggerText.toDoubleOrNull() else null
                            val slVal = if (!isReal) slText.toDoubleOrNull() else null
                            val tpVal = if (!isReal) tpText.toDoubleOrNull() else null
                            val prodArg = if (isReal) {
                                if (isDeriv && product == "DELIVERY") "INTRADAY"
                                else if (!isDeriv && product == "CARRYFORWARD") "INTRADAY"
                                else product
                            } else null

                            val req = PlaceOrderRequest(
                                instId = inst.id,
                                side = side,
                                qty = qty,
                                type = orderType,
                                price = pVal,
                                trigger = tVal,
                                sl = slVal,
                                tp = tpVal,
                                product = prodArg,
                            )
                            tradingRepository.placeOrder(serverBaseUrl, req)
                                .onSuccess {
                                    val msg = if (isReal) {
                                        "REAL order sent: $side $qty ${inst.symbol}"
                                    } else {
                                        "${if (side == "BUY") "Bought" else "Sold"} $qty ${inst.symbol}"
                                    }
                                    onOrderPlaced(msg)
                                    onDismiss()
                                }
                                .onFailure { err ->
                                    error = tradingRepository.readableError(err)
                                    busy = false
                                }
                        }
                    },
                    enabled = submitEnabled,
                    shape = RoundedCornerShape(8.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (side == "BUY") c.up else c.down,
                        contentColor = Color.White,
                    ),
                    modifier = Modifier.weight(1f).height(48.dp).testTag("ticket_submit_button"),
                ) {
                    if (busy) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = Color.White,
                        )
                    } else {
                        Text(
                            text = "${if (side == "BUY") "Buy" else "Sell"} $qty" + if (isReal) " (REAL)" else "",
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun FundsBox(
    funds: RequiredFundsResponse?,
    failed: Boolean,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(10.dp),
        color = c.surface2,
        border = BorderStroke(1.dp, c.line),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            when {
                funds == null && failed -> Text(
                    text = "Could not check account balance right now.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink3,
                )
                funds == null -> Text(
                    text = "Checking balance…",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink3,
                )
                else -> {
                    val isShort = funds.shortfall > 0.0
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Available balance", style = MaterialTheme.typography.bodySmall, color = c.ink2)
                        Text(
                            text = Formatters.rupees(funds.available),
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                            color = c.ink,
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = when {
                                funds.margin == 0.0 -> "Required (premium)"
                                funds.premium > 0.0 -> "Required (premium + margin)"
                                else -> "Required margin (approx.)"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = c.ink2,
                        )
                        Text(
                            text = Formatters.rupees(funds.required),
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                            color = if (isShort) c.down else c.ink,
                        )
                    }
                    if (isShort) {
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = "Short by ${Formatters.rupees(funds.shortfall)}. Reduce quantity or add funds.",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.down,
                        )
                    }
                    if (funds.approx) {
                        Text(
                            text = "Margin for sold options is an estimate; hedged spreads usually require less.",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.ink3,
                        )
                    }
                }
            }
        }
    }
}
