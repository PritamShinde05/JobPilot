package com.jobpilot.ingestion;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
public class SmartRecruitersConnector implements JobConnector {

    private final RestClient restClient;

    public SmartRecruitersConnector() {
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
        return "smartrecruiters";
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<RawJob> fetchJobs(String companyName, String companyType, String slug, String careersUrl) {
        if (slug == null || !slug.matches("^[a-zA-Z0-9._-]{1,120}$")) {
            return List.of();
        }
        Map<String, Object> body = restClient.get()
            .uri("https://api.smartrecruiters.com/v1/companies/{slug}/postings?limit=50", slug)
            .retrieve()
            .body(Map.class);
        List<RawJob> results = new ArrayList<>();
        if (body == null || !(body.get("content") instanceof List<?> postings)) return results;

        for (Object item : postings) {
            if (item instanceof Map<?, ?> p) {
                String id = String.valueOf(p.get("id"));
                String title = String.valueOf(p.get("name"));
                String ref = p.get("ref") != null ? String.valueOf(p.get("ref")) : careersUrl;
                String loc = "Remote";
                if (p.get("location") instanceof Map<?, ?> l && l.get("city") != null) {
                    loc = String.valueOf(l.get("city"));
                }
                results.add(new RawJob("SmartRecruiters", id, ref, companyName, companyType, title, loc, title, Instant.now()));
            }
        }
        return results;
    }
}
