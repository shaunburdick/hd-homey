package com.hdhomey.app.ui.auth

import com.hdhomey.app.data.model.Server
import com.hdhomey.app.data.provider.CurrentServerProvider
import com.hdhomey.app.data.repository.ServerRepository
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.Instant

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class AuthenticationViewModelTest {

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val serverRepository: ServerRepository = mockk(relaxed = true)
    private val currentServerProvider: CurrentServerProvider = mockk(relaxed = true)
    private val responses = ArrayDeque<Response>()
    private lateinit var okHttpClient: OkHttpClient

    @Before
    fun setUp() {
        Dispatchers.setMain(Dispatchers.Unconfined)
        every { serverRepository.getServerById("srv-1") } returns Server(
            id = "srv-1",
            name = "Home",
            url = "http://test.example.com"
        )
        coEvery { currentServerProvider.switchToServer(any()) } returns true
        okHttpClient = mockk()
        every { okHttpClient.newCall(any()) } answers {
            val nextResponse = responses.removeFirst()
            mockk<okhttp3.Call>().also { every { it.execute() } returns nextResponse }
        }
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun signInSuccessStoresSessionAndMarksSignedInWithoutStoringPassword() = runBlocking {
        responses.add(
            mockResponse(
                200,
                """{"token":"raw-token","user":{"username":"alice","role":"admin"}}""",
                setCookie = "better-auth.session_token=signed.sig; Path=/; HttpOnly"
            )
        )
        responses.add(
            mockResponse(
                200,
                """{"session":{"expiresAt":"2030-01-01T00:00:00.000Z"},"user":{"username":"alice","role":"admin"}}"""
            )
        )

        val viewModel = AuthenticationViewModel(serverRepository, currentServerProvider, okHttpClient)
        viewModel.onSignInUsernameChange("alice")
        viewModel.signIn("srv-1", "secret-pw-123")

        withTimeout(10_000) { viewModel.uiState.first { it.isSignedIn } }

        val state = viewModel.uiState.value
        assertEquals("alice", state.signInUsername)
        assertNull(state.signInError)
        assertFalse(state.toString().contains("secret-pw-123"))
        verify {
            serverRepository.updateServerAuthentication(
                serverId = "srv-1",
                jwt = "signed.sig",
                expiresAt = Instant.parse("2030-01-01T00:00:00.000Z").toEpochMilli(),
                username = "alice",
                userRole = "admin"
            )
        }
        coVerify { currentServerProvider.switchToServer("srv-1") }
    }

    @Test
    fun signInFailureKeepsUsernameStoresNothingAndSurfacesError() = runBlocking {
        responses.add(mockResponse(401, """{"message":"Invalid username or password"}"""))

        val viewModel = AuthenticationViewModel(serverRepository, currentServerProvider, okHttpClient)
        viewModel.onSignInUsernameChange("alice")
        viewModel.signIn("srv-1", "wrong-password")

        withTimeout(10_000) { viewModel.uiState.first { !it.isSigningIn && it.signInError != null } }

        val state = viewModel.uiState.value
        assertEquals("alice", state.signInUsername)
        assertEquals("Invalid username or password", state.signInError)
        assertFalse(state.isSignedIn)
        verify(exactly = 0) {
            serverRepository.updateServerAuthentication(any(), any(), any(), any(), any())
        }
    }

    @Test
    fun tvPairingStillCompletesViaDeviceCodePoll() = runBlocking {
        responses.add(
            mockResponse(
                201,
                """{"code":"ABC123","expiresAt":"2030-01-01T00:00:00.000Z","pairingUrl":"http://test.example.com/pair?code=ABC123"}"""
            )
        )
        responses.add(
            mockResponse(
                200,
                """{"status":"authorized","token":"tv.sig","expiresAt":1893456000000,"user":{"username":"alice","role":"admin"}}"""
            )
        )

        val viewModel = AuthenticationViewModel(serverRepository, currentServerProvider, okHttpClient)
        viewModel.startPairing("srv-1")

        withTimeout(15_000) { viewModel.uiState.first { it.isAuthorized } }

        assertEquals("ABC123", viewModel.uiState.value.deviceCode)
        verify {
            serverRepository.updateServerAuthentication(
                serverId = "srv-1",
                jwt = "tv.sig",
                expiresAt = 1893456000000L,
                username = "alice",
                userRole = "admin"
            )
        }
    }

    private fun mockResponse(code: Int, body: String, setCookie: String? = null): Response {
        val builder = Response.Builder()
            .request(Request.Builder().url("http://test.example.com/").build())
            .protocol(Protocol.HTTP_1_1)
            .code(code)
            .message(if (code in 200..299) "OK" else "Error")
            .body(body.toResponseBody(jsonMediaType))
        if (setCookie != null) {
            builder.header("Set-Cookie", setCookie)
        }
        return builder.build()
    }
}
