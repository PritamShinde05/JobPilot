package com.jobpilot.ingestion;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
public class AshbyConnector implements JobConnector {

    private final RestClient restClient;

    public AshbyConnector() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(15_000);
        factory.setReadTimeout(15_000);
        this.restClient = RestClient.builder()
            .requestFactory(factory)
            .defaultHeader("User-Agent", "JobPilot/1.0 (+https://jobpilot.local)")
            .build();
    }

    @Override
    public String atsType() {
        return "ashby";
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<RawJob> fetchJobs(String companyName, String companyType, String slug, String careersUrl) {
        if (slug == null || !slug.matches("^[a-zA-Z0-9._-]{1,120}$")) {
            return List.of();
        }
        Map<String, Object> body = restClient.get()
            .uri("https://api.ashbyhq.com/posting-api/job-board/{slug}", slug)
            .retrieve()
            .body(Map.class);
        List<RawJob> results = new ArrayList<>();
        if (body == null || !(body.get("jobs") instanceof List<?> jobs)) return results;

        for (Object item : jobs) {
            if (item instanceof Map<?, ?> j) {
                String id = String.valueOf(j.get("id"));
                String title = String.valueOf(j.get("title"));
                String jobUrl = j.get("jobUrl") != null ? String.valueOf(j.get("jobUrl")) : careersUrl;
                String desc = j.get("descriptionPlain") != null ? String.valueOf(j.get("descriptionPlain")) : title;
                String loc = j.get("location") != null ? String.valueOf(j.get("location")) : "Remote";
                results.add(new RawJob("Ashby", id, jobUrl, companyName, companyType, title, loc, desc, Instant.now()));
            }
        }
        return results;
    }
}
