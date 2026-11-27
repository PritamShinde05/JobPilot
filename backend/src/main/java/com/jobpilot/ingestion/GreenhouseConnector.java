package com.jobpilot.ingestion;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
public class GreenhouseConnector implements JobConnector {

    private final RestClient restClient;

    public GreenhouseConnector() {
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
        return "greenhouse";
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<RawJob> fetchJobs(String companyName, String companyType, String slug, String careersUrl) {
        if (slug == null || !slug.matches("^[a-zA-Z0-9._-]{1,120}$")) {
            return List.of();
        }
        Map<String, Object> body = restClient.get()
            .uri("https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true", slug)
            .retrieve()
            .body(Map.class);
        List<RawJob> results = new ArrayList<>();
        if (body == null || !(body.get("jobs") instanceof List<?> jobs)) {
            return results;
        }
        for (Object item : jobs) {
            if (item instanceof Map<?, ?> j) {
                String id = String.valueOf(j.get("id"));
                String title = String.valueOf(j.get("title"));
                String absUrl = j.get("absolute_url") != null ? String.valueOf(j.get("absolute_url")) : careersUrl;
                String content = j.get("content") != null ? String.valueOf(j.get("content")).replaceAll("<[^>]+>", " ") : title;
                String loc = "Remote";
                if (j.get("location") instanceof Map<?, ?> locMap && locMap.get("name") != null) {
                    loc = String.valueOf(locMap.get("name"));
                }
                results.add(new RawJob("Greenhouse", id, absUrl, companyName, companyType, title, loc, content, Instant.now()));
            }
        }
        return results;
    }
}
