package com.jobpilot.ingestion;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Component
public class LeverConnector implements JobConnector {

    private final RestClient restClient;

    public LeverConnector() {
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
        return "lever";
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<RawJob> fetchJobs(String companyName, String companyType, String slug, String careersUrl) {
        if (slug == null || !slug.matches("^[a-zA-Z0-9._-]{1,120}$")) {
            return List.of();
        }
        List<?> postings = restClient.get()
            .uri("https://api.lever.co/v0/postings/{slug}?mode=json", slug)
            .retrieve()
            .body(List.class);
        List<RawJob> results = new ArrayList<>();
        if (postings == null) return results;

        for (Object item : postings) {
            if (item instanceof Map<?, ?> p) {
                String id = String.valueOf(p.get("id"));
                String title = String.valueOf(p.get("text"));
                String hostedUrl = p.get("hostedUrl") != null ? String.valueOf(p.get("hostedUrl")) : careersUrl;
                String desc = p.get("descriptionPlain") != null ? String.valueOf(p.get("descriptionPlain")) : title;
                String loc = "Remote";
                if (p.get("categories") instanceof Map<?, ?> cats && cats.get("location") != null) {
                    loc = String.valueOf(cats.get("location"));
                }
                Instant postedAt = p.get("createdAt") instanceof Number num
                    ? Instant.ofEpochMilli(num.longValue())
                    : Instant.now();
                results.add(new RawJob("Lever", id, hostedUrl, companyName, companyType, title, loc, desc, postedAt));
            }
        }
        return results;
    }
}
