package com.jobpilot.security;

import com.jobpilot.exception.ApiException;
import org.springframework.http.HttpStatus;

import java.net.InetAddress;
import java.net.URI;

public final class OutboundUrlValidator {

    private OutboundUrlValidator() {}

    public static URI validateSafeOutboundUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_URL", "URL is required.", "url");
        }
        URI parsed;
        try {
            parsed = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_URL", "Invalid URL format.", "url");
        }

        String scheme = parsed.getScheme() == null ? "" : parsed.getScheme().toLowerCase();
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_URL", "Only HTTP and HTTPS URLs are permitted.", "url");
        }

        String host = parsed.getHost() == null ? "" : parsed.getHost().toLowerCase();
        if (host.isEmpty()
            || "localhost".equals(host)
            || "127.0.0.1".equals(host)
            || "0.0.0.0".equals(host)
            || "::1".equals(host)
            || "[::1]".equals(host)
            || host.endsWith(".local")
            || host.endsWith(".internal")
            || "169.254.169.254".equals(host)
            || host.startsWith("10.")
            || host.startsWith("192.168.")
            || host.matches("^172\\.(1[6-9]|2\\d|3[0-1])\\..*")
            || host.startsWith("169.254.")
        ) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_URL", "Private, loopback, or metadata network addresses are blocked.", "url");
        }

        try {
            InetAddress addr = InetAddress.getByName(host);
            if (addr.isLoopbackAddress() || addr.isSiteLocalAddress() || addr.isLinkLocalAddress() || addr.isAnyLocalAddress()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_URL", "Private or loopback IP destinations are blocked.", "url");
            }
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ignored) {
            // Host may not resolve in offline environments; string checks above still protect literal private hosts
        }

        return parsed;
    }
}
