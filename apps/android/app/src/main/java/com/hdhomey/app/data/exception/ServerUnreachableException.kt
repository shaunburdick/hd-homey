package com.hdhomey.app.data.exception

class ServerUnreachableException(
    message: String = "Server unreachable",
    cause: Throwable? = null
) : Exception(message, cause)
