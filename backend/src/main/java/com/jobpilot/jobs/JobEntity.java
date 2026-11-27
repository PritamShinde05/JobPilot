package com.jobpilot.jobs;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "jobs")
public class JobEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "user_id", nullable = false, length = 36)
    private String userId;

    @Column(name = "company_id", length = 36)
    private String companyId;

    @Column(name = "company_name", nullable = false)
    private String companyName;

    @Column(name = "company_type", nullable = false)
    private String companyType = "product";

    @Column(nullable = false)
    private String title;

    @Column(nullable = false)
    private String location = "Remote";

    @Column(name = "work_mode", nullable = false)
    private String workMode = "remote";

    @Column(name = "salary_min")
    private Integer salaryMin;

    @Column(name = "salary_max")
    private Integer salaryMax;

    @Column(name = "exp_min")
    private Integer expMin;

    @Column(name = "exp_max")
    private Integer expMax;

    private String education;

    @Column(name = "description_text", columnDefinition = "MEDIUMTEXT", nullable = false)
    private String descriptionText;

    @Column(name = "ai_summary", columnDefinition = "TEXT")
    private String aiSummary;

    @Column(name = "skills_json", columnDefinition = "json", nullable = false)
    private String skillsJson = "[]";

    @Column(name = "required_skills_json", columnDefinition = "json", nullable = false)
    private String requiredSkillsJson = "[]";

    @Column(name = "preferred_skills_json", columnDefinition = "json", nullable = false)
    private String preferredSkillsJson = "[]";

    @Column(name = "responsibilities_json", columnDefinition = "json", nullable = false)
    private String responsibilitiesJson = "[]";

    @Column(name = "posted_at", nullable = false)
    private Instant postedAt = Instant.now();

    @Column(name = "first_seen_at", nullable = false)
    private Instant firstSeenAt = Instant.now();

    @Column(name = "last_seen_at", nullable = false)
    private Instant lastSeenAt = Instant.now();

    @Column(name = "missed_runs", nullable = false)
    private int missedRuns = 0;

    @Column(nullable = false)
    private String status = "active";

    @Column(name = "dedupe_hash", nullable = false, length = 64)
    private String dedupeHash;

    @Column(name = "match_score", nullable = false)
    private int matchScore = 0;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getCompanyId() { return companyId; }
    public void setCompanyId(String companyId) { this.companyId = companyId; }
    public String getCompanyName() { return companyName; }
    public void setCompanyName(String companyName) { this.companyName = companyName; }
    public String getCompanyType() { return companyType; }
    public void setCompanyType(String companyType) { this.companyType = companyType; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getLocation() { return location; }
    public void setLocation(String location) { this.location = location; }
    public String getWorkMode() { return workMode; }
    public void setWorkMode(String workMode) { this.workMode = workMode; }
    public Integer getSalaryMin() { return salaryMin; }
    public void setSalaryMin(Integer salaryMin) { this.salaryMin = salaryMin; }
    public Integer getSalaryMax() { return salaryMax; }
    public void setSalaryMax(Integer salaryMax) { this.salaryMax = salaryMax; }
    public Integer getExpMin() { return expMin; }
    public void setExpMin(Integer expMin) { this.expMin = expMin; }
    public Integer getExpMax() { return expMax; }
    public void setExpMax(Integer expMax) { this.expMax = expMax; }
    public String getEducation() { return education; }
    public void setEducation(String education) { this.education = education; }
    public String getDescriptionText() { return descriptionText; }
    public void setDescriptionText(String descriptionText) { this.descriptionText = descriptionText; }
    public String getAiSummary() { return aiSummary; }
    public void setAiSummary(String aiSummary) { this.aiSummary = aiSummary; }
    public String getSkillsJson() { return skillsJson; }
    public void setSkillsJson(String skillsJson) { this.skillsJson = skillsJson; }
    public String getRequiredSkillsJson() { return requiredSkillsJson; }
    public void setRequiredSkillsJson(String requiredSkillsJson) { this.requiredSkillsJson = requiredSkillsJson; }
    public String getPreferredSkillsJson() { return preferredSkillsJson; }
    public void setPreferredSkillsJson(String preferredSkillsJson) { this.preferredSkillsJson = preferredSkillsJson; }
    public String getResponsibilitiesJson() { return responsibilitiesJson; }
    public void setResponsibilitiesJson(String responsibilitiesJson) { this.responsibilitiesJson = responsibilitiesJson; }
    public Instant getPostedAt() { return postedAt; }
    public void setPostedAt(Instant postedAt) { this.postedAt = postedAt; }
    public Instant getFirstSeenAt() { return firstSeenAt; }
    public void setFirstSeenAt(Instant firstSeenAt) { this.firstSeenAt = firstSeenAt; }
    public Instant getLastSeenAt() { return lastSeenAt; }
    public void setLastSeenAt(Instant lastSeenAt) { this.lastSeenAt = lastSeenAt; }
    public int getMissedRuns() { return missedRuns; }
    public void setMissedRuns(int missedRuns) { this.missedRuns = missedRuns; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getDedupeHash() { return dedupeHash; }
    public void setDedupeHash(String dedupeHash) { this.dedupeHash = dedupeHash; }
    public int getMatchScore() { return matchScore; }
    public void setMatchScore(int matchScore) { this.matchScore = matchScore; }
}
