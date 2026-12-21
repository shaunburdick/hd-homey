package com.hdhomey.app.ui.account

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.hdhomey.app.api.HdHomeyApiServiceProvider
import com.hdhomey.app.data.provider.CurrentServerProvider
import com.hdhomey.app.data.repository.ChannelCacheRepository
import com.hdhomey.app.data.repository.PreferencesRepository
import com.hdhomey.app.data.repository.ServerRepository
import com.hdhomey.app.data.repository.TokenRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

data class AccountUiState(
    val serverName: String? = null,
    val serverUrl: String? = null,
    val username: String? = null,
    val userRole: String? = null
)

@HiltViewModel
class AccountViewModel @Inject constructor(
    private val serverRepository: ServerRepository,
    private val currentServerProvider: CurrentServerProvider,
    private val tokenRepository: TokenRepository,
    private val channelCacheRepository: ChannelCacheRepository,
    private val preferencesRepository: PreferencesRepository,
    private val apiServiceProvider: HdHomeyApiServiceProvider
) : ViewModel() {

    private val _uiState = MutableStateFlow(AccountUiState())
    val uiState: StateFlow<AccountUiState> = _uiState.asStateFlow()

    private val _signedOutEvents = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    val signedOutEvents: SharedFlow<Unit> = _signedOutEvents.asSharedFlow()

    private var signOutStarted = false

    init {
        viewModelScope.launch {
            currentServerProvider.activeServerFlow.collect { server ->
                _uiState.value = AccountUiState(
                    serverName = server?.name,
                    serverUrl = server?.url,
                    username = server?.username,
                    userRole = server?.userRole
                )
            }
        }
    }

    fun signOut() {
        if (signOutStarted) return
        signOutStarted = true

        viewModelScope.launch {
            val activeServer = currentServerProvider.getActiveServer()
            withContext(Dispatchers.IO) {
                if (activeServer != null) {
                    serverRepository.clearServerAuthentication(activeServer.id)
                }
                serverRepository.clearActiveServer()
            }
            currentServerProvider.invalidate()
            tokenRepository.clearToken()
            channelCacheRepository.clearAll()
            preferencesRepository.invalidateCache()
            apiServiceProvider.invalidateAll()
            _signedOutEvents.emit(Unit)
        }
    }
}
