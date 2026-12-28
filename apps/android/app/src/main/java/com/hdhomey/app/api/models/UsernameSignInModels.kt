package com.hdhomey.app.api.models

import kotlinx.serialization.Serializable

/** Request body for POST /api/auth/sign-in/username. */
@Serializable
data class UsernameSignInRequest(
    val username: String,
    val password: String
)

/**
 * Body of the sign-in response. [token] is the raw (unsigned) session token;
 * the signed value the server expects in the session cookie arrives in the
 * Set-Cookie header, so callers must prefer the cookie value.
 */
@Serializable
data class UsernameSignInResponse(
    val token: String? = null,
    val user: SignInUserInfo? = null
)

/** User fields present on sign-in and session responses. */
@Serializable
data class SignInUserInfo(
    val id: String? = null,
    val username: String? = null,
    val role: String? = null
)

/** Response from GET /api/auth/get-session. */
@Serializable
data class GetSessionResponse(
    val session: SessionInfo? = null,
    val user: SignInUserInfo? = null
)

@Serializable
data class SessionInfo(
    val token: String? = null,
    val expiresAt: String? = null
)

/** Session details resolved from the sign-in and follow-up session calls. */
data class UsernameSession(
    val jwt: String,
    val expiresAtMillis: Long,
    val username: String,
    val role: String
)
