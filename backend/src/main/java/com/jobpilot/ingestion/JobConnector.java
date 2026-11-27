package com.jobpilot.ingestion;

import java.util.List;

public interface JobConnector {
    String atsType();
    List<RawJob> fetchJobs(String companyName, String companyType, String slug, String careersUrl);
}
