package com.jobpilot.sources;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "companies")
public class CompanyEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "user_id", nullable = false, length = 36)
    private String userId;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String type = "product";

    private String website;

    @Column(name = "careers_url", nullable = false)
    private String careersUrl;

    @Column(name = "ats_type", nullable = false)
    private String atsType = "custom";

    @Column(name = "ats_slug", nullable = false)
    private String atsSlug = "";

    @Column(nullable = false)
    private boolean watch = true;

    @Column(name = "last_checked_at")
    private Instant lastCheckedAt;

    @Column(name = "open_roles_found", nullable = false)
    private int openRolesFound = 0;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getType() { return type; }
    public void setType(String type) { this.type = type; }
    public String getWebsite() { return website; }
    public void setWebsite(String website) { this.website = website; }
    public String getCareersUrl() { return careersUrl; }
    public void setCareersUrl(String careersUrl) { this.careersUrl = careersUrl; }
    public String getAtsType() { return atsType; }
    public void setAtsType(String atsType) { this.atsType = atsType; }
    public String getAtsSlug() { return atsSlug; }
    public void setAtsSlug(String atsSlug) { this.atsSlug = atsSlug; }
    public boolean isWatch() { return watch; }
    public void setWatch(boolean watch) { this.watch = watch; }
    public Instant getLastCheckedAt() { return lastCheckedAt; }
    public void setLastCheckedAt(Instant lastCheckedAt) { this.lastCheckedAt = lastCheckedAt; }
    public int getOpenRolesFound() { return openRolesFound; }
    public void setOpenRolesFound(int openRolesFound) { this.openRolesFound = openRolesFound; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
