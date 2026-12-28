package com.hdhomey.app.api

import android.util.Log
import com.hdhomey.app.api.models.GetSessionResponse
import com.hdhomey.app.api.models.UsernameSession
import com.hdhomey.app.api.models.UsernameSignInRequest
import com.hdhomey.app.api.models.UsernameSignInResponse
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.net.URLDecoder
import java.time.Instant

/**
 * Username/password sign-in against the existing Better-Auth endpoint, used
 * for non-TV onboarding.
 *
 * The sign-in body returns the raw session token and the user (including
 * role) but no expiry, and the value the server expects in the session
 * cookie is the signed one sent back in Set-Cookie. So this service:
 * 1. POSTs the credentials and captures the signed session cookie value
 *    (either the plain or the `__Secure-` cookie name),
 * 2. follows up with GET /api/auth/get-session presenting that cookie to
 *    resolve the session expiry, username, and role that [com.hdhomey.app.data.model.Server]
 *    authentication requires.
 *
 * The password is only ever placed in the request body — never logged,
 * never stored.
 */
class UsernameSignInService(
    private val serverUrl: String,
    private val httpClient: OkHttpClient
) {
    class InvalidCredentialsException(message: String = "Invalid username or password") :
        Exception(message)

    class SignInFailedException(message: String) : Exception(message)

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    suspend fun signIn(username: String, password: String): UsernameSession =
        withContext(Dispatchers.IO) {
            val base = serverUrl.trimEnd('/')
            val origin = originOf(base)

            val requestJson =
                json.encodeToString(UsernameSignInRequest.serializer(), UsernameSignInRequest(username, password))
            val signInRequest = Request.Builder()
                .url("$base$ENDPOINT_SIGN_IN")
                .post(requestJson.toRequestBody(JSON_MEDIA_TYPE))
                .header("Origin", origin)
                .build()

            val signInResponse = httpClient.newCall(signInRequest).execute()
            val signInBody = signInResponse.body?.string().orEmpty()

            if (signInResponse.code == 401 || signInResponse.code == 403 || signInResponse.code == 422) {
                throw InvalidCredentialsException(parseErrorMessage(signInBody))
            }
            if (!signInResponse.isSuccessful) {
                throw SignInFailedException("Sign in failed (HTTP ${signInResponse.code})")
            }

            val parsed = try {
                json.decodeFromString(UsernameSignInResponse.serializer(), signInBody)
            } catch (e: Exception) {
                throw SignInFailedException("Unexpected sign-in response from server")
            }

            // The Set-Cookie value is signed; the body token is not. Prefer the cookie.
            val signedJwt = extractSessionCookie(signInResponse.headers.values("Set-Cookie"))
                ?: parsed.token?.takeIf { it.isNotBlank() }
                ?: throw SignInFailedException("Server did not return a session")

            fetchSession(base, origin, signedJwt, fallbackUsername = username, parsed)
        }

    private fun fetchSession(
        base: String,
        origin: String,
        signedJwt: String,
        fallbackUsername: String,
        signInResponse: UsernameSignInResponse
    ): UsernameSession {
        val cookie = "$SESSION_COOKIE_NAME=$signedJwt; $SECURE_SESSION_COOKIE_NAME=$signedJwt"
        val request = Request.Builder()
            .url("$base$ENDPOINT_GET_SESSION")
            .get()
            .header("Cookie", cookie)
            .header("Origin", origin)
            .build()

        val response = httpClient.newCall(request).execute()
        val body = response.body?.string().orEmpty()

        if (!response.isSuccessful || body.isBlank() || body.trim() == "null") {
            throw SignInFailedException("Could not verify the signed-in session")
        }

        val sessionResponse = try {
            json.decodeFromString(GetSessionResponse.serializer(), body)
        } catch (e: Exception) {
            throw SignInFailedException("Unexpected session response from server")
        }

        val expiresAtMillis = parseExpiry(sessionResponse.session?.expiresAt)
            ?: throw SignInFailedException("Server session has no expiry")
        val user = sessionResponse.user ?: signInResponse.user
        val resolvedUsername = user?.username?.takeIf { it.isNotBlank() } ?: fallbackUsername
        val role = user?.role?.takeIf { it.isNotBlank() } ?: ROLE_VIEWER

        Log.d(TAG, "Username sign-in established a session for $resolvedUsername")
        return UsernameSession(
            jwt = signedJwt,
            expiresAtMillis = expiresAtMillis,
            username = resolvedUsername,
            role = role
        )
    }

    private fun parseErrorMessage(body: String): String {
        return try {
            val message = json.parseToJsonElement(body).let { element ->
                (element as? kotlinx.serialization.json.JsonObject)
                    ?.get("message")
                    ?.let { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }
            }
            message?.takeIf { it.isNotBlank() } ?: "Invalid username or password"
        } catch (e: Exception) {
            "Invalid username or password"
        }
    }

    private fun parseExpiry(expiresAt: String?): Long? {
        if (expiresAt.isNullOrBlank()) return null
        return try {
            Instant.parse(expiresAt).toEpochMilli()
        } catch (e: Exception) {
            expiresAt.toLongOrNull()
        }
    }

    companion object {
        private const val TAG = "UsernameSignInService"
        private const val ENDPOINT_SIGN_IN = "/api/auth/sign-in/username"
        private const val ENDPOINT_GET_SESSION = "/api/auth/get-session"
        private const val SESSION_COOKIE_NAME = "better-auth.session_token"
        private const val SECURE_SESSION_COOKIE_NAME = "__Secure-better-auth.session_token"
        private const val ROLE_VIEWER = "viewer"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        /** Origin (scheme + host + port) of [baseUrl]; any sub-path is excluded. */
        fun originOf(baseUrl: String): String {
            val url = "$baseUrl/".toHttpUrlOrNull() ?: return baseUrl.trimEnd('/')
            val builder = StringBuilder()
            builder.append(url.scheme).append("://").append(url.host)
            if (url.port != url.scheme.let { if (it == "https") 443 else 80 }) {
                builder.append(":").append(url.port)
            }
            return builder.toString()
        }

        /**
         * Extracts the signed session token from Set-Cookie headers, accepting
         * both the plain and the `__Secure-` cookie names. Returns null when
         * neither is present.
         */
        fun extractSessionCookie(setCookies: List<String>): String? {
            for (header in setCookies) {
                val pair = header.substringBefore(';').trim()
                val separator = pair.indexOf('=')
                if (separator <= 0) continue
                val name = pair.substring(0, separator).trim()
                if (name == SESSION_COOKIE_NAME || name == SECURE_SESSION_COOKIE_NAME) {
                    val value = pair.substring(separator + 1).trim()
                    if (value.isNotEmpty()) {
                        // Only percent-decode when actually encoded; a raw signed
                        // value may contain '+' which URLDecoder would corrupt.
                        return if (value.contains('%')) {
                            try {
                                URLDecoder.decode(value, "UTF-8")
                            } catch (e: Exception) {
                                value
                            }
                        } else {
                            value
                        }
                    }
                }
            }
            return null
        }
    }
}
