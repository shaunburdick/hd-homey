package com.hdhomey.app.api

import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.unmockkAll
import kotlinx.coroutines.test.runTest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.time.Instant

class UsernameSignInServiceTest {

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val capturedRequests = mutableListOf<Request>()
    private val responses = ArrayDeque<Response>()
    private lateinit var httpClient: OkHttpClient

    @Before
    fun setUp() {
        mockkStatic(android.util.Log::class)
        every { android.util.Log.d(any<String>(), any<String>()) } returns 0
        every { android.util.Log.e(any<String>(), any<String>()) } returns 0
        every { android.util.Log.e(any<String>(), any<String>(), any<Throwable>()) } returns 0

        httpClient = mockk()
        val call = mockk<okhttp3.Call>()
        every { httpClient.newCall(any()) } answers {
            capturedRequests.add(firstArg())
            val nextResponse = responses.removeFirst()
            mockk<okhttp3.Call>().also {
                every { it.execute() } returns nextResponse
            }
        }
        every { call.execute() } returns mockResponse(500, "unused")
    }

    @After
    fun tearDown() {
        unmockkAll()
    }

    @Test
    fun signInPostsCredentialsCapturesSignedCookieAndResolvesSession() = runTest {
        responses.add(
            mockResponse(
                200,
                """{"token":"raw-token","user":{"id":"1","username":"alice","role":"admin"}}""",
                setCookie = "better-auth.session_token=signed.sig; Path=/; HttpOnly; SameSite=Lax"
            )
        )
        responses.add(
            mockResponse(
                200,
                """{"session":{"token":"raw-token","expiresAt":"2030-01-01T00:00:00.000Z"},"user":{"username":"alice","role":"admin"}}"""
            )
        )

        val service = UsernameSignInService("http://test.example.com", httpClient)
        val session = service.signIn("alice", "secret-pw-123")

        assertEquals("signed.sig", session.jwt)
        assertEquals(Instant.parse("2030-01-01T00:00:00.000Z").toEpochMilli(), session.expiresAtMillis)
        assertEquals("alice", session.username)
        assertEquals("admin", session.role)

        assertEquals(2, capturedRequests.size)
        val signInRequest = capturedRequests[0]
        assertEquals("http://test.example.com/api/auth/sign-in/username", signInRequest.url.toString())
        assertEquals("POST", signInRequest.method)
        assertEquals("http://test.example.com", signInRequest.header("Origin"))
        val bodyBuffer = okio.Buffer()
        signInRequest.body?.writeTo(bodyBuffer)
        assertTrue(bodyBuffer.readUtf8().contains("\"password\":\"secret-pw-123\""))

        val sessionRequest = capturedRequests[1]
        assertEquals("http://test.example.com/api/auth/get-session", sessionRequest.url.toString())
        assertEquals("GET", sessionRequest.method)
        val cookie = sessionRequest.header("Cookie").orEmpty()
        assertTrue(cookie.contains("better-auth.session_token=signed.sig"))
        assertTrue(cookie.contains("__Secure-better-auth.session_token=signed.sig"))
    }

    @Test
    fun signInAcceptsSecureCookieAndHonoursSubPathServerUrl() = runTest {
        responses.add(
            mockResponse(
                200,
                """{"token":"raw-token","user":{"username":"bob","role":"viewer"}}""",
                setCookie = "__Secure-better-auth.session_token=secure.sig; Path=/; Secure; HttpOnly"
            )
        )
        responses.add(
            mockResponse(
                200,
                """{"session":{"expiresAt":"2031-06-15T12:00:00.000Z"},"user":{"username":"bob","role":"viewer"}}"""
            )
        )

        val service = UsernameSignInService("https://homey.example.com:8443/hd-homey", httpClient)
        val session = service.signIn("bob", "hunter2-hunter2")

        assertEquals("secure.sig", session.jwt)
        assertEquals("bob", session.username)
        assertEquals("viewer", session.role)

        assertEquals(
            "https://homey.example.com:8443/hd-homey/api/auth/sign-in/username",
            capturedRequests[0].url.toString()
        )
        assertEquals(
            "https://homey.example.com:8443/hd-homey/api/auth/get-session",
            capturedRequests[1].url.toString()
        )
        // Origin is scheme + host + port only; sub-path and default port handling excluded.
        assertEquals("https://homey.example.com:8443", capturedRequests[0].header("Origin"))
    }

    @Test
    fun signInThrowsInvalidCredentialsOn401AndMakesNoSessionCall() = runTest {
        responses.add(
            mockResponse(401, """{"code":"INVALID_USERNAME_OR_PASSWORD","message":"Invalid username or password"}""")
        )

        val service = UsernameSignInService("http://test.example.com", httpClient)
        try {
            service.signIn("alice", "wrong-password")
            fail("Expected InvalidCredentialsException")
        } catch (e: UsernameSignInService.InvalidCredentialsException) {
            assertEquals("Invalid username or password", e.message)
        }
        assertEquals(1, capturedRequests.size)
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
