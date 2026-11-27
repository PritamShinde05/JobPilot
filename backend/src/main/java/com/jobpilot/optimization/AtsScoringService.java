package com.jobpilot.optimization;

import org.springframework.stereotype.Service;

import java.util.*;
import java.util.regex.Pattern;

@Service
public class AtsScoringService {

    private static final Map<String, List<String>> SYNONYMS = Map.ofEntries(
        Map.entry("kubernetes", List.of("k8s", "kube")),
        Map.entry("javascript", List.of("js", "es6")),
        Map.entry("typescript", List.of("ts")),
        Map.entry("postgresql", List.of("postgres", "psql")),
        Map.entry("spring boot", List.of("spring", "springboot"))
    );

    public record AtsScoreResult(
        int totalScore,
        int keywordCoverage,
        int requiredSkills,
        int titleAndSeniorityFit,
        int resumeStructure,
        List<String> matchedKeywords,
        List<String> missingKeywords
    ) {}

    /**
     * Deterministic ATS Scoring Methodology defined in JobPilot PRD:
     * - Keyword coverage: 40%
     * - Required skills: 25% (repeated JD skills weighted double)
     * - Title and seniority fit: 20%
     * - Resume structure: 15%
     */
    public AtsScoreResult evaluate(
        String resumeText,
        String jobTitle,
        String jdText,
        List<String> importantTerms,
        List<String> requiredSkillsList,
        boolean hasContactAndDates
    ) {
        String normResume = " " + resumeText.toLowerCase() + " ";
        String normJd = jdText.toLowerCase();

        List<String> matched = new ArrayList<>();
        List<String> missing = new ArrayList<>();

        for (String term : importantTerms) {
            if (containsWithSynonyms(normResume, term)) {
                matched.add(term);
            } else {
                missing.add(term);
            }
        }

        int keywordCov = importantTerms.isEmpty() ? 75 : (int) Math.round((matched.size() * 100.0) / importantTerms.size());

        int reqWeightTotal = 0;
        int reqWeightMatched = 0;
        for (String req : requiredSkillsList) {
            int occurrences = countOccurrences(normJd, req.toLowerCase());
            int weight = occurrences >= 2 ? 2 : 1;
            reqWeightTotal += weight;
            if (containsWithSynonyms(normResume, req)) {
                reqWeightMatched += weight;
            }
        }
        int reqScore = reqWeightTotal == 0 ? 80 : (int) Math.round((reqWeightMatched * 100.0) / reqWeightTotal);

        String[] titleTokens = jobTitle.toLowerCase().split("\\s+");
        int titleHits = 0;
        for (String tok : titleTokens) {
            if (tok.length() > 2 && normResume.contains(tok)) {
                titleHits++;
            }
        }
        int titleFit = titleTokens.length == 0 ? 75 : Math.min(100, (int) Math.round((titleHits * 100.0) / titleTokens.length));
        int structureScore = hasContactAndDates ? 95 : 70;

        int total = (int) Math.round(0.40 * keywordCov + 0.25 * reqScore + 0.20 * titleFit + 0.15 * structureScore);

        return new AtsScoreResult(total, keywordCov, reqScore, titleFit, structureScore, matched, missing);
    }

    private boolean containsWithSynonyms(String normResume, String term) {
        String lower = term.toLowerCase().trim();
        if (Pattern.compile("(^|[^a-z0-9])" + Pattern.quote(lower) + "([^a-z0-9]|$)").matcher(normResume).find()) {
            return true;
        }
        for (String syn : SYNONYMS.getOrDefault(lower, List.of())) {
            if (Pattern.compile("(^|[^a-z0-9])" + Pattern.quote(syn) + "([^a-z0-9]|$)").matcher(normResume).find()) {
                return true;
            }
        }
        return false;
    }

    private int countOccurrences(String haystack, String needle) {
        int count = 0;
        int idx = 0;
        while ((idx = haystack.indexOf(needle, idx)) != -1) {
            count++;
            idx += needle.length();
        }
        return count;
    }
}
