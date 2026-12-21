package com.hdhomey.app.util

import android.content.Intent
import com.hdhomey.app.BuildConfig

enum class ServerListScenario {
    LOADING,
    ERROR,
}

object HarnessScenario {
    const val EXTRA_SCENARIO = "harnessScenario"

    var serverListScenario: ServerListScenario? = null
        private set

    fun configureFromIntent(intent: Intent?) {
        if (!BuildConfig.DEBUG) {
            serverListScenario = null
            return
        }
        serverListScenario = when (intent?.getStringExtra(EXTRA_SCENARIO)) {
            "server_list_loading" -> ServerListScenario.LOADING
            "server_list_error" -> ServerListScenario.ERROR
            else -> null
        }
    }

    fun consumeServerListError() {
        if (serverListScenario == ServerListScenario.ERROR) {
            serverListScenario = null
        }
    }
}
