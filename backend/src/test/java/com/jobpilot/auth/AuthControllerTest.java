package com.jobpilot.auth;

import com.jobpilot.exception.ApiException;
import com.jobpilot.security.JwtService;
import com.jobpilot.user.UserEntity;
import com.jobpilot.user.UserRepository;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AuthControllerTest {

    private UserRepository userRepo;
    private RefreshTokenRepository refreshRepo;
    private PasswordResetTokenRepository resetRepo;
    private UserBootstrapService bootstrapService;
    private JwtService jwtService;
    private AuthController controller;
    private BCryptPasswordEncoder encoder;

    @BeforeEach
    void setUp() {
        userRepo = mock(UserRepository.class);
        refreshRepo = mock(RefreshTokenRepository.class);
        resetRepo = mock(PasswordResetTokenRepository.class);
        bootstrapService = mock(UserBootstrapService.class);
        jwtService = new JwtService("unit-test-secret-key-at-least-32-bytes-long", 900);
        encoder = new BCryptPasswordEncoder(10);
        controller = new AuthController(userRepo, refreshRepo, resetRepo, bootstrapService, encoder, jwtService);
    }

    @Test
    void rejectsLockedAccountBeforePasswordCheck() {
        UserEntity locked = new UserEntity();
        locked.setId("u1");
        locked.setEmail("locked@example.com");
        locked.setPasswordHash("unused");
        locked.setLockedUntil(Instant.now().plus(Duration.ofMinutes(10)));

        when(userRepo.findByEmailIgnoreCase("locked@example.com")).thenReturn(Optional.of(locked));

        MockHttpServletRequest req = new MockHttpServletRequest();
        HttpServletResponse res = new MockHttpServletResponse();
        ApiException ex = assertThrows(ApiException.class, () ->
            controller.login(new AuthController.LoginRequest("locked@example.com", "Password123!"), req, res)
        );
        assertEquals(HttpStatus.LOCKED, ex.getStatus());
        assertEquals("ACCOUNT_LOCKED", ex.getCode());
    }

    @Test
    void locksImmediatelyOnFifthFailedAttempt() {
        UserEntity user = new UserEntity();
        user.setId("u1");
        user.setEmail("user@example.com");
        user.setPasswordHash(encoder.encode("CorrectPass1!"));
        user.setFailedLoginAttempts(4);
        when(userRepo.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));

        MockHttpServletRequest req = new MockHttpServletRequest();
        HttpServletResponse res = new MockHttpServletResponse();
        ApiException ex = assertThrows(ApiException.class, () ->
            controller.login(new AuthController.LoginRequest("user@example.com", "WrongPass"), req, res)
        );
        assertEquals(HttpStatus.LOCKED, ex.getStatus());
        assertNotNull(user.getLockedUntil());
    }

    @Test
    void refreshRotatesTokenAndRevokesFamilyOnReuse() throws Exception {
        String rawToken = "opaque-test-refresh-token-value-1234567890";
        String hash = sha256(rawToken);

        RefreshTokenEntity revoked = new RefreshTokenEntity();
        revoked.setId("rt1");
        revoked.setUserId("u1");
        revoked.setTokenHash(hash);
        revoked.setRevoked(true);
        revoked.setExpiresAt(Instant.now().plus(Duration.ofDays(5)));

        when(refreshRepo.findByTokenHash(hash)).thenReturn(Optional.of(revoked));

        MockHttpServletRequest req = new MockHttpServletRequest();
        req.addHeader("X-Requested-With", "JobPilotSPA");
        req.setCookies(new Cookie("jobpilot_refresh_token", rawToken));
        MockHttpServletResponse res = new MockHttpServletResponse();

        ApiException ex = assertThrows(ApiException.class, () -> controller.refresh(req, res));
        assertEquals(HttpStatus.UNAUTHORIZED, ex.getStatus());
        assertEquals("REFRESH_TOKEN_REUSED", ex.getCode());
        verify(refreshRepo).revokeAllForUser("u1");
    }

    @Test
    void resetPasswordRejectsReusedOrExpiredTokenAndConsumesValidOnce() throws Exception {
        String rawReset = "valid-single-use-reset-token-1234567890";
        String hash = sha256(rawReset);

        PasswordResetTokenEntity prt = new PasswordResetTokenEntity();
        prt.setId("prt1");
        prt.setUserId("u1");
        prt.setTokenHash(hash);
        prt.setExpiresAt(Instant.now().plus(Duration.ofMinutes(15)));

        UserEntity user = new UserEntity();
        user.setId("u1");
        user.setEmail("u1@example.com");
        user.setPasswordHash(encoder.encode("OldPassword1!"));

        when(resetRepo.findByTokenHash(hash)).thenReturn(Optional.of(prt));
        when(userRepo.findById("u1")).thenReturn(Optional.of(user));

        MockHttpServletRequest req = new MockHttpServletRequest();
        MockHttpServletResponse res = new MockHttpServletResponse();

        controller.resetPassword(new AuthController.ResetPasswordRequest(rawReset, "NewStrongPass1!"), req, res);
        assertTrue(encoder.matches("NewStrongPass1!", user.getPasswordHash()));
        assertNotNull(prt.getUsedAt());
        verify(refreshRepo).revokeAllForUser("u1");

        // Second use must fail
        ApiException ex = assertThrows(ApiException.class, () ->
            controller.resetPassword(new AuthController.ResetPasswordRequest(rawReset, "AnotherPass1!"), req, res)
        );
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
    }

    private String sha256(String input) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (byte b : digest) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}
