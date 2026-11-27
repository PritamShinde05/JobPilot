package com.jobpilot.ingestion;

import java.time.Instant;

public record RawJob(
    String sourceName,
    String sourceJobId,
    String url,
    String companyName,
    String companyType,
    String title,
    String location,
    String descriptionText,
    Instant postedAt
) {}
