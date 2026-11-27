package com.jobpilot.auth;

import com.jobpilot.exception.ApiException;
import com.jobpilot.security.JwtService;
import com.jobpilot.user.UserEntity;
import com.jobpilot.user.UserRepository;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private static final String REFRESH_COOKIE_NAME = "jobpilot_refresh_token";

    private final UserRepository userRepo;
    private final RefreshTokenRepository refreshRepo;
    private final PasswordResetTokenRepository resetRepo;
    private final UserBootstrapService bootstrapService;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthController(
        UserRepository userRepo,
        RefreshTokenRepository refreshRepo,
        PasswordResetTokenRepository resetRepo,
        UserBootstrapService bootstrapService,
        PasswordEncoder passwordEncoder,
        JwtService jwtService
    ) {
        this.userRepo = userRepo;
        this.refreshRepo = refreshRepo;
        this.resetRepo = resetRepo;
        this.bootstrapService = bootstrapService;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    public record RegisterRequest(
        @NotBlank @Size(min = 2, max = 150) String name,
        @NotBlank @Email String email,
        @NotBlank @Size(min = 8, max = 128) String password
    ) {}

    public record LoginRequest(
        @NotBlank @Email String email,
        @NotBlank String password
    ) {}

    public record ForgotRequest(@NotBlank @Email String email) {}

    public record ResetPasswordRequest(
        @NotBlank @Size(min = 20) String token,
        @NotBlank @Size(min = 8, max = 128) String newPassword
    ) {}

    public record ChangePasswordRequest(
        @NotBlank String currentPassword,
        @NotBlank @Size(min = 8, max = 128) String newPassword
    ) {}

    @PostMapping("/register")
    @Transactional
    public ResponseEntity<Map<String, Object>> register(
        @Valid @RequestBody RegisterRequest req,
        HttpServletRequest request,
        HttpServletResponse res
    ) {
        if (userRepo.findByEmailIgnoreCase(req.email().trim()).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_EXISTS", "An account with this email already exists.", "email");
        }
        UserEntity user = new UserEntity();
        user.setId(UUID.randomUUID().toString());
        user.setEmail(req.email().trim().toLowerCase());
        user.setName(req.name().trim());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        userRepo.save(user);

        bootstrapService.seedDefaults(user.getId());

        String accessToken = jwtService.generateAccessToken(user.getId(), user.getEmail(), user.getName(), user.isOnboardingDone());
        issueRefreshToken(user.getId(), request, res);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
            "accessToken", accessToken,
            "user", Map.of("id", user.getId(), "email", user.getEmail(), "name", user.getName(), "onboardingDone", user.isOnboardingDone())
        ));
    }

    @PostMapping("/login")
    @Transactional(noRollbackFor = ApiException.class)
    public ResponseEntity<Map<String, Object>> login(
        @Valid @RequestBody LoginRequest req,
        HttpServletRequest request,
        HttpServletResponse res
    ) {
        UserEntity user = userRepo.findByEmailIgnoreCase(req.email().trim())
            .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Incorrect email or password.", "password"));

        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(Instant.now())) {
            throw new ApiException(HttpStatus.LOCKED, "ACCOUNT_LOCKED", "Account locked after 5 failed attempts. Try again later.", "password");
        }

        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            int nextAttempts = user.getFailedLoginAttempts() + 1;
            user.setFailedLoginAttempts(nextAttempts);
            if (nextAttempts >= 5) {
                user.setLockedUntil(Instant.now().plus(Duration.ofMinutes(15)));
                userRepo.save(user);
                throw new ApiException(HttpStatus.LOCKED, "ACCOUNT_LOCKED", "Account locked for 15 minutes after 5 failed login attempts.", "password");
            }
            userRepo.save(user);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Incorrect email or password.", "password");
        }

        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepo.save(user);

        String accessToken = jwtService.generateAccessToken(user.getId(), user.getEmail(), user.getName(), user.isOnboardingDone());
        issueRefreshToken(user.getId(), request, res);

        return ResponseEntity.ok(Map.of(
            "accessToken", accessToken,
            "user", Map.of("id", user.getId(), "email", user.getEmail(), "name", user.getName(), "onboardingDone", user.isOnboardingDone())
        ));
    }

    @PostMapping("/refresh")
    @Transactional(noRollbackFor = ApiException.class)
    public ResponseEntity<Map<String, Object>> refresh(HttpServletRequest request, HttpServletResponse res) {
        if (!verifyCsrfForCookieRoute(request)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "CSRF_BLOCKED", "Cross-site refresh request blocked.", null);
        }
        String rawToken = extractCookie(request, REFRESH_COOKIE_NAME);
        if (rawToken == null || rawToken.isBlank()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "NO_REFRESH_TOKEN", "No active session found.", null);
        }

        String tokenHash = sha256(rawToken);
        RefreshTokenEntity existing = refreshRepo.findByTokenHash(tokenHash).orElse(null);
        if (existing == null) {
            clearRefreshCookie(request, res);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_REFRESH_TOKEN", "Session expired. Please sign in again.", null);
        }
        if (existing.isRevoked()) {
            // Replay detected: revoke full user token family
            refreshRepo.revokeAllForUser(existing.getUserId());
            clearRefreshCookie(request, res);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "REFRESH_TOKEN_REUSED", "Session expired. Please sign in again.", null);
        }
        if (!existing.getExpiresAt().isAfter(Instant.now())) {
            existing.setRevoked(true);
            refreshRepo.save(existing);
            clearRefreshCookie(request, res);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_REFRESH_TOKEN", "Session expired. Please sign in again.", null);
        }

        UserEntity user = userRepo.findById(existing.getUserId()).orElse(null);
        if (user == null) {
            clearRefreshCookie(request, res);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "USER_NOT_FOUND", "Account not found.", null);
        }

        // Rotate refresh token
        existing.setRevoked(true);
        refreshRepo.save(existing);
        issueRefreshToken(user.getId(), request, res);

        String accessToken = jwtService.generateAccessToken(user.getId(), user.getEmail(), user.getName(), user.isOnboardingDone());
        return ResponseEntity.ok(Map.of(
            "accessToken", accessToken,
            "user", Map.of("id", user.getId(), "email", user.getEmail(), "name", user.getName(), "onboardingDone", user.isOnboardingDone())
        ));
    }

    @PostMapping("/logout")
    @Transactional
    public Map<String, Object> logout(HttpServletRequest request, HttpServletResponse res) {
        String rawToken = extractCookie(request, REFRESH_COOKIE_NAME);
        if (rawToken != null && !rawToken.isBlank()) {
            refreshRepo.findByTokenHash(sha256(rawToken)).ifPresent(rt -> {
                rt.setRevoked(true);
                refreshRepo.save(rt);
            });
        }
        clearRefreshCookie(request, res);
        return Map.of("ok", true);
    }

    @PostMapping("/forgot")
    @Transactional
    public Map<String, Object> forgot(@Valid @RequestBody ForgotRequest req) {
        String smtpHost = System.getenv("SMTP_HOST");
        boolean smtpReady = smtpHost != null && !smtpHost.isBlank();
        if (smtpReady) {
            userRepo.findByEmailIgnoreCase(req.email().trim()).ifPresent(user -> {
                resetRepo.invalidateUnusedForUser(user.getId(), Instant.now());
                String rawToken = jwtService.generateOpaqueRefreshToken();
                PasswordResetTokenEntity prt = new PasswordResetTokenEntity();
                prt.setId(UUID.randomUUID().toString());
                prt.setUserId(user.getId());
                prt.setTokenHash(sha256(rawToken));
                prt.setExpiresAt(Instant.now().plus(Duration.ofMinutes(30)));
                prt.setCreatedAt(Instant.now());
                resetRepo.save(prt);
            });
        }
        return Map.of(
            "message", smtpReady
                ? "If an account matches that email, password reset instructions have been sent."
                : "Email delivery (SMTP) is not configured on this server. Configure SMTP_HOST to send reset links, or sign in to change your password in Settings.",
            "smtpConfigured", smtpReady
        );
    }

    @PostMapping("/reset-password")
    @Transactional
    public Map<String, Object> resetPassword(
        @Valid @RequestBody ResetPasswordRequest req,
        HttpServletRequest request,
        HttpServletResponse res
    ) {
        PasswordResetTokenEntity token = resetRepo.findByTokenHash(sha256(req.token().trim()))
            .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RESET_TOKEN", "Reset token is invalid or expired.", "token"));

        if (token.getUsedAt() != null || !token.getExpiresAt().isAfter(Instant.now())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RESET_TOKEN", "Reset token is invalid, expired, or has already been used.", "token");
        }

        UserEntity user = userRepo.findById(token.getUserId())
            .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RESET_TOKEN", "Account no longer exists.", "token"));

        token.setUsedAt(Instant.now());
        resetRepo.save(token);

        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepo.save(user);

        refreshRepo.revokeAllForUser(user.getId());
        clearRefreshCookie(request, res);
        return Map.of("ok", true, "message", "Password updated successfully. You can sign in now.");
    }

    @PostMapping("/change-password")
    @Transactional
    public Map<String, Object> changePassword(
        Authentication auth,
        @Valid @RequestBody ChangePasswordRequest req,
        HttpServletRequest request,
        HttpServletResponse res
    ) {
        UserEntity user = userRepo.findById(auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found."));

        if (!passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Current password is incorrect.", "currentPassword");
        }

        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepo.save(user);

        refreshRepo.revokeAllForUser(user.getId());
        issueRefreshToken(user.getId(), request, res);
        String accessToken = jwtService.generateAccessToken(user.getId(), user.getEmail(), user.getName(), user.isOnboardingDone());

        return Map.of(
            "ok", true,
            "accessToken", accessToken,
            "user", Map.of("id", user.getId(), "email", user.getEmail(), "name", user.getName(), "onboardingDone", user.isOnboardingDone()),
            "message", "Password updated successfully."
        );
    }

    private void issueRefreshToken(String userId, HttpServletRequest request, HttpServletResponse res) {
        String rawToken = jwtService.generateOpaqueRefreshToken();
        RefreshTokenEntity rt = new RefreshTokenEntity();
        rt.setId(UUID.randomUUID().toString());
        rt.setUserId(userId);
        rt.setTokenHash(sha256(rawToken));
        rt.setExpiresAt(Instant.now().plus(Duration.ofDays(30)));
        rt.setRevoked(false);
        rt.setCreatedAt(Instant.now());
        refreshRepo.save(rt);
        setRefreshCookie(request, res, rawToken, Duration.ofDays(30));
    }

    private void clearRefreshCookie(HttpServletRequest request, HttpServletResponse res) {
        setRefreshCookie(request, res, "", Duration.ZERO);
    }

    private void setRefreshCookie(HttpServletRequest request, HttpServletResponse res, String rawToken, Duration maxAge) {
        boolean https = request != null && (request.isSecure() || "https".equalsIgnoreCase(request.getHeader("X-Forwarded-Proto")));
        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, rawToken)
            .httpOnly(true)
            .secure(https)
            .sameSite(https ? "None" : "Lax")
            .path("/api/v1/auth")
            .maxAge(maxAge)
            .build();
        res.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private boolean verifyCsrfForCookieRoute(HttpServletRequest req) {
        String xReq = req.getHeader("X-Requested-With");
        if ("JobPilotSPA".equals(xReq) || "XMLHttpRequest".equals(xReq)) return true;
        String origin = req.getHeader("Origin");
        String host = req.getHeader("X-Forwarded-Host") != null ? req.getHeader("X-Forwarded-Host") : req.getHeader("Host");
        if (origin != null && host != null) {
            try {
                URI uri = URI.create(origin);
                String originHost = uri.getPort() > 0 ? uri.getHost() + ":" + uri.getPort() : uri.getHost();
                return host.equalsIgnoreCase(originHost);
            } catch (Exception ignored) {
                return false;
            }
        }
        return false;
    }

    private String extractCookie(HttpServletRequest req, String name) {
        Cookie[] cookies = req.getCookies();
        if (cookies == null) return null;
        for (Cookie c : cookies) {
            if (name.equals(c.getName())) return c.getValue();
        }
        return null;
    }

    private String sha256(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }
}
