package com.hdhomey.app.ui.servers

import com.hdhomey.app.data.model.Server
import com.hdhomey.app.data.repository.ServerRepository
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

class AddServerViewModelTest {

    private val serverRepository: ServerRepository = mockk(relaxed = true)

    @Before
    fun setUp() {
        Dispatchers.setMain(Dispatchers.Unconfined)
        every { serverRepository.addServer(any(), any()) } returns Server(
            id = "saved-1",
            name = "Home",
            url = "http://192.168.1.100:3000"
        )
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun saveServerEmitsSavedServerId() = runBlocking {
        val viewModel = AddServerViewModel(serverRepository, mockk<OkHttpClient>(relaxed = true))

        val savedId = async(start = CoroutineStart.UNDISPATCHED) {
            viewModel.serverSavedEvents.first()
        }
        viewModel.saveServer("Home", "http://192.168.1.100:3000")

        assertEquals("saved-1", withTimeout(10_000) { savedId.await() })
    }
}
