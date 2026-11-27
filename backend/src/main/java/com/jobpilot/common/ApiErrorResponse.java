package com.jobpilot.common;

public record ApiErrorResponse(
    String code,
    String message,
    String field,
    String requestId
) {}
