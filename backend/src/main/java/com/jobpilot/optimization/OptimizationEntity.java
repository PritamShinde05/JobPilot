package com.jobpilot.optimization;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "optimizations")
public class OptimizationEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "user_id", nullable = false, length = 36)
    private String userId;

    @Column(name = "job_id", nullable = false, length = 36)
    private String jobId;

    @Column(name = "resume_id", nullable = false, length = 36)
    private String resumeId;

    @Column(nullable = false)
    private String status = "pending";

    @Column(name = "score_before", nullable = false)
    private int scoreBefore = 0;

    @Column(name = "score_after", nullable = false)
    private int scoreAfter = 0;

    @Column(name = "breakdown_json", columnDefinition = "json", nullable = false)
    private String breakdownJson = "{}";

    @Column(name = "keyword_analysis_json", columnDefinition = "json", nullable = false)
    private String keywordAnalysisJson = "{}";

    @Column(name = "draft_json", columnDefinition = "json", nullable = false)
    private String draftJson = "{}";

    @Column(name = "blocked_reasons_json", columnDefinition = "json", nullable = false)
    private String blockedReasonsJson = "[]";

    @Column(name = "removed_hallucinations_json", columnDefinition = "json", nullable = false)
    private String removedHallucinationsJson = "[]";

    @Column(nullable = false)
    private String model = "gemini-4-hydrogen";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getJobId() { return jobId; }
    public void setJobId(String jobId) { this.jobId = jobId; }
    public String getResumeId() { return resumeId; }
    public void setResumeId(String resumeId) { this.resumeId = resumeId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getScoreBefore() { return scoreBefore; }
    public void setScoreBefore(int scoreBefore) { this.scoreBefore = scoreBefore; }
    public int getScoreAfter() { return scoreAfter; }
    public void setScoreAfter(int scoreAfter) { this.scoreAfter = scoreAfter; }
    public String getBreakdownJson() { return breakdownJson; }
    public void setBreakdownJson(String breakdownJson) { this.breakdownJson = breakdownJson; }
    public String getKeywordAnalysisJson() { return keywordAnalysisJson; }
    public void setKeywordAnalysisJson(String keywordAnalysisJson) { this.keywordAnalysisJson = keywordAnalysisJson; }
    public String getDraftJson() { return draftJson; }
    public void setDraftJson(String draftJson) { this.draftJson = draftJson; }
    public String getBlockedReasonsJson() { return blockedReasonsJson; }
    public void setBlockedReasonsJson(String blockedReasonsJson) { this.blockedReasonsJson = blockedReasonsJson; }
    public String getRemovedHallucinationsJson() { return removedHallucinationsJson; }
    public void setRemovedHallucinationsJson(String removedHallucinationsJson) { this.removedHallucinationsJson = removedHallucinationsJson; }
    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
