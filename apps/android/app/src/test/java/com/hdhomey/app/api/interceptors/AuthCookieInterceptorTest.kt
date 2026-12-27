package com.hdhomey.app.api.interceptors

import android.util.Log
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.slot
import io.mockk.unmockkAll
import io.mockk.verify
import okhttp3.Interceptor
import okhttp3.Request
import okhttp3.Response
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

class AuthCookieInterceptorTest {

    @Before
    fun setUp() {
        mockkStatic(Log::class)
        every { Log.d(any(), any()) } returns 0
    }

    @After
    fun tearDown() {
        unmockkAll()
    }

    @Test
    fun `attaches secure and non-secure Better Auth session cookie names`() {
        val chain = mockk<Interceptor.Chain>()
        val response = mockk<Response>()
        val request = Request.Builder()
            .url("https://server.example/api/tuners/1/channels")
            .build()
        every { chain.request() } returns request
        every { chain.proceed(any()) } returns response

        AuthCookieInterceptor("session.jwt").intercept(chain)

        val authenticatedRequest = slot<Request>()
        verify { chain.proceed(capture(authenticatedRequest)) }
        assertEquals(
            "better-auth.session_token=session.jwt; __Secure-better-auth.session_token=session.jwt",
            authenticatedRequest.captured.header("Cookie"),
        )
    }
}
