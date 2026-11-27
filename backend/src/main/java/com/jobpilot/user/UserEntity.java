package com.jobpilot.user;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "users")
public class UserEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Column(nullable = false)
    private String name;

    @Column(name = "onboarding_done", nullable = false)
    private boolean onboardingDone = false;

    @Column(name = "failed_login_attempts", nullable = false)
    private int failedLoginAttempts = 0;

    @Column(name = "locked_until")
    private Instant lockedUntil;

    @Column(name = "ai_settings_json", columnDefinition = "json", nullable = false)
    private String aiSettingsJson = "{\"tone\":\"standard\",\"resumeLength\":\"1_page\",\"atsTarget\":80,\"neverAddMissingSkill\":true}";

    @Column(name = "notification_settings_json", columnDefinition = "json", nullable = false)
    private String notificationSettingsJson = "{\"inApp\":true,\"email\":false,\"dailyDigestHour\":9}";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public boolean isOnboardingDone() { return onboardingDone; }
    public void setOnboardingDone(boolean onboardingDone) { this.onboardingDone = onboardingDone; }
    public int getFailedLoginAttempts() { return failedLoginAttempts; }
    public void setFailedLoginAttempts(int failedLoginAttempts) { this.failedLoginAttempts = failedLoginAttempts; }
    public Instant getLockedUntil() { return lockedUntil; }
    public void setLockedUntil(Instant lockedUntil) { this.lockedUntil = lockedUntil; }
    public String getAiSettingsJson() { return aiSettingsJson; }
    public void setAiSettingsJson(String aiSettingsJson) { this.aiSettingsJson = aiSettingsJson; }
    public String getNotificationSettingsJson() { return notificationSettingsJson; }
    public void setNotificationSettingsJson(String notificationSettingsJson) { this.notificationSettingsJson = notificationSettingsJson; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
