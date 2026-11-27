package com.jobpilot.saved;

import jakarta.persistence.*;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;

@Entity
@Table(name = "job_user_state")
@IdClass(JobUserStateEntity.Pk.class)
public class JobUserStateEntity {
    @Id
    @Column(name = "user_id", length = 36)
    private String userId;

    @Id
    @Column(name = "job_id", length = 36)
    private String jobId;

    @Column(nullable = false)
    private String state = "saved";

    @Column(name = "collection_id", length = 36)
    private String collectionId;

    @Column(columnDefinition = "TEXT", nullable = false)
    private String note = "";

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public static class Pk implements Serializable {
        private String userId;
        private String jobId;
        public Pk() {}
        public Pk(String userId, String jobId) { this.userId = userId; this.jobId = jobId; }
        @Override public boolean equals(Object o) { return o instanceof Pk pk && Objects.equals(userId, pk.userId) && Objects.equals(jobId, pk.jobId); }
        @Override public int hashCode() { return Objects.hash(userId, jobId); }
    }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getJobId() { return jobId; }
    public void setJobId(String jobId) { this.jobId = jobId; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getCollectionId() { return collectionId; }
    public void setCollectionId(String collectionId) { this.collectionId = collectionId; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
