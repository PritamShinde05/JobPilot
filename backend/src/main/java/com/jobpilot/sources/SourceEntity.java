package com.jobpilot.sources;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "sources")
public class SourceEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "user_id", nullable = false, length = 36)
    private String userId;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String route;

    @Column(name = "config_json_encrypted", columnDefinition = "TEXT")
    private String configJsonEncrypted;

    @Column(nullable = false)
    private String status = "unconfigured";

    @Column(name = "consecutive_failures", nullable = false)
    private int consecutiveFailures = 0;

    @Column(name = "last_sync_at")
    private Instant lastSyncAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getRoute() { return route; }
    public void setRoute(String route) { this.route = route; }
    public String getConfigJsonEncrypted() { return configJsonEncrypted; }
    public void setConfigJsonEncrypted(String configJsonEncrypted) { this.configJsonEncrypted = configJsonEncrypted; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getConsecutiveFailures() { return consecutiveFailures; }
    public void setConsecutiveFailures(int consecutiveFailures) { this.consecutiveFailures = consecutiveFailures; }
    public Instant getLastSyncAt() { return lastSyncAt; }
    public void setLastSyncAt(Instant lastSyncAt) { this.lastSyncAt = lastSyncAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
