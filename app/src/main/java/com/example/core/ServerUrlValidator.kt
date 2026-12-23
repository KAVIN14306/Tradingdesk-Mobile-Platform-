package com.example.core

import com.example.BuildConfig
import java.net.URI

sealed class ServerUrlResult {
    data class Valid(val normalizedUrl: String) : ServerUrlResult()
    data class Invalid(val message: String) : ServerUrlResult()
}

object ServerUrlValidator {
    fun normalizeAndValidate(raw: String, allowHttp: Boolean = BuildConfig.DEBUG): ServerUrlResult {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty()) {
            return ServerUrlResult.Invalid("Enter your TradingDesk server URL.")
        }
        if (trimmed.contains(" ") || trimmed.contains("\n") || trimmed.contains("\r")) {
            return ServerUrlResult.Invalid("Server URL cannot contain spaces.")
        }
        val uri = try {
            URI(trimmed)
        } catch (_: Exception) {
            return ServerUrlResult.Invalid("Enter a valid URL (e.g. https://desk.yourdomain.com).")
        }
        val scheme = uri.scheme?.lowercase() ?: ""
        if (scheme != "https" && !(allowHttp && scheme == "http")) {
            return ServerUrlResult.Invalid(
                if (allowHttp) "URL must start with https:// or http:// (debug only)."
                else "Release builds require an https:// server URL."
            )
        }
        if (uri.userInfo != null) {
            return ServerUrlResult.Invalid("URL must not contain embedded credentials.")
        }
        val host = uri.host
        if (host.isNullOrBlank()) {
            return ServerUrlResult.Invalid("Server URL must include a hostname.")
        }
        if (!uri.query.isNullOrEmpty() || !uri.fragment.isNullOrEmpty()) {
            return ServerUrlResult.Invalid("Remove query parameters or fragments from the server URL.")
        }
        return ServerUrlResult.Valid(trimmed)
    }

    /** Retrofit baseUrl requires a trailing slash. */
    fun toRetrofitBaseUrl(normalizedUrl: String): String =
        if (normalizedUrl.endsWith('/')) normalizedUrl else "$normalizedUrl/"
}
