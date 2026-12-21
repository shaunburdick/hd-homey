package com.hdhomey.app.storage

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.first
import javax.inject.Inject
import javax.inject.Singleton

private val Context.channelCacheStore: DataStore<Preferences> by preferencesDataStore(
    name = ChannelCacheDataStore.STORE_NAME
)

@Singleton
class ChannelCacheDataStore @Inject constructor(
    @ApplicationContext private val context: Context
) {
    suspend fun readScope(key: Preferences.Key<String>): String? =
        context.channelCacheStore.data.first()[key]

    suspend fun editScope(key: Preferences.Key<String>, transform: (String?) -> String) {
        context.channelCacheStore.edit { prefs ->
            prefs[key] = transform(prefs[key])
        }
    }

    suspend fun clearAll() {
        context.channelCacheStore.edit { prefs -> prefs.clear() }
    }

    companion object {
        const val STORE_NAME = "hd_homey_channel_cache"

        // Length-prefixed serverId keeps the key unambiguous when IDs contain separators.
        fun scopeKey(serverId: String, username: String): Preferences.Key<String> =
            stringPreferencesKey("scope:${serverId.length}:$serverId:$username")
    }
}
