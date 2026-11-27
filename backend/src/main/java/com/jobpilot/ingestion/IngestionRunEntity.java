package com.jobpilot.ingestion;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "ingestion_runs")
public class IngestionRunEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "user_id", nullable = false, length = 36)
    private String userId;

    @Column(name = "source_id", nullable = false, length = 36)
    private String sourceId;

    @Column(name = "source_name", nullable = false)
    private String sourceName;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt = Instant.now();

    @Column(name = "ended_at")
    private Instant endedAt;

    @Column(nullable = false)
    private int fetched = 0;

    @Column(nullable = false)
    private int inserted = 0;

    @Column(nullable = false)
    private int updated = 0;

    @Column(nullable = false)
    private int errors = 0;

    @Column(columnDefinition = "TEXT", nullable = false)
    private String log = "";

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getSourceId() { return sourceId; }
    public void setSourceId(String sourceId) { this.sourceId = sourceId; }
    public String getSourceName() { return sourceName; }
    public void setSourceName(String sourceName) { this.sourceName = sourceName; }
    public Instant getStartedAt() { return startedAt; }
    public void setStartedAt(Instant startedAt) { this.startedAt = startedAt; }
    public Instant getEndedAt() { return endedAt; }
    public void setEndedAt(Instant endedAt) { this.endedAt = endedAt; }
    public int getFetched() { return fetched; }
    public void setFetched(int fetched) { this.fetched = fetched; }
    public int getInserted() { return inserted; }
    public void setInserted(int inserted) { this.inserted = inserted; }
    public int getUpdated() { return updated; }
    public void setUpdated(int updated) { this.updated = updated; }
    public int getErrors() { return errors; }
    public void setErrors(int errors) { this.errors = errors; }
    public String getLog() { return log; }
    public void setLog(String log) { this.log = log; }
}
