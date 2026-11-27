package com.jobpilot.optimization;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class AtsScoringServiceTest {

    private final AtsScoringService service = new AtsScoringService();

    @Test
    void computesWeightedScore40_25_20_15() {
        String resume = "Senior Java Engineer with Kubernetes, PostgreSQL, Spring Boot, and REST API experience. Contact: jane@example.com 2020 - 2025.";
        AtsScoringService.AtsScoreResult result = service.evaluate(
            resume,
            "Senior Java Engineer",
            "We need a Senior Java Engineer skilled in Java, Spring Boot, Kubernetes, and PostgreSQL.",
            List.of("Java", "Spring Boot", "Kubernetes", "PostgreSQL"),
            List.of("Java", "Spring Boot", "Kubernetes"),
            true
        );

        assertEquals(100, result.keywordCoverage());
        assertEquals(100, result.requiredSkills());
        assertEquals(100, result.titleAndSeniorityFit());
        assertEquals(95, result.resumeStructure());
        int expected = (int) Math.round(0.40 * 100 + 0.25 * 100 + 0.20 * 100 + 0.15 * 95);
        assertEquals(expected, result.totalScore());
        assertTrue(result.missingKeywords().isEmpty());
    }

    @Test
    void matchesSynonymsLikeK8sForKubernetes() {
        String resume = "Built microservices with k8s, postgres, and spring framework.";
        AtsScoringService.AtsScoreResult result = service.evaluate(
            resume,
            "Backend Engineer",
            "Looking for Kubernetes, PostgreSQL, and Spring Boot.",
            List.of("Kubernetes", "PostgreSQL", "Spring Boot"),
            List.of("Kubernetes"),
            false
        );

        assertEquals(100, result.keywordCoverage());
        assertEquals(100, result.requiredSkills());
        assertEquals(70, result.resumeStructure());
    }

    @Test
    void weightsRepeatedRequiredSkillsDouble() {
        // Java appears twice in JD (weight 2), GraphQL appears once (weight 1)
        String resume = "Java developer building backend services.";
        AtsScoringService.AtsScoreResult result = service.evaluate(
            resume,
            "Developer",
            "Java is mandatory. Strong Java fundamentals required plus GraphQL.",
            List.of("Java", "GraphQL"),
            List.of("Java", "GraphQL"),
            true
        );

        // Matched weight 2 out of 3 => 67%
        assertEquals(67, result.requiredSkills());
        assertEquals(List.of("Java"), result.matchedKeywords());
        assertEquals(List.of("GraphQL"), result.missingKeywords());
    }
}
