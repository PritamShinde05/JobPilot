package com.jobpilot.dashboard;

import com.jobpilot.applications.ApplicationRepository;
import com.jobpilot.jobs.JobRepository;
import com.jobpilot.resumes.ResumeRepository;
import com.jobpilot.saved.JobUserStateRepository;
import com.jobpilot.sources.SourceRepository;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/dashboard")
public class DashboardController {

    private final JobRepository jobRepo;
    private final ApplicationRepository appRepo;
    private final JobUserStateRepository stateRepo;
    private final SourceRepository sourceRepo;
    private final ResumeRepository resumeRepo;

    public DashboardController(
        JobRepository jobRepo,
        ApplicationRepository appRepo,
        JobUserStateRepository stateRepo,
        SourceRepository sourceRepo,
        ResumeRepository resumeRepo
    ) {
        this.jobRepo = jobRepo;
        this.appRepo = appRepo;
        this.stateRepo = stateRepo;
        this.sourceRepo = sourceRepo;
        this.resumeRepo = resumeRepo;
    }

    @GetMapping("/summary")
    public Map<String, Object> summary(Authentication auth) {
        String userId = auth.getName();
        var jobs = jobRepo.findByUserIdOrderByMatchScoreDescPostedAtDesc(userId);
        Instant dayAgo = Instant.now().minus(Duration.ofHours(24));
        long newToday = jobs.stream()
            .filter(j -> "active".equals(j.getStatus()) && j.getFirstSeenAt().isAfter(dayAgo))
            .count();
        long savedJobs = stateRepo.countByUserIdAndState(userId, "saved");
        long activeApps = appRepo.countByUserIdAndStatusIn(userId, List.of("Applied", "Screening", "Interview", "Offer"));
        long matching = jobs.stream().filter(j -> "active".equals(j.getStatus()) && j.getMatchScore() >= 65).count();
        boolean hasMaster = resumeRepo.findFirstByUserIdAndKindOrderByCreatedAtDesc(userId, "master").isPresent();

        return Map.of(
            "counters", Map.of(
                "newToday", newToday,
                "matchingPreferences", matching,
                "savedJobs", savedJobs,
                "applicationsInProgress", activeApps
            ),
            "bestMatches", jobs.stream().limit(6).toList(),
            "sources", sourceRepo.findByUserIdOrderByNameAsc(userId),
            "hasMasterResume", hasMaster
        );
    }
}
