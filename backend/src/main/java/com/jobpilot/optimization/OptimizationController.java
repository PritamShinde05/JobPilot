package com.jobpilot.optimization;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jobpilot.exception.ApiException;
import com.jobpilot.jobs.JobEntity;
import com.jobpilot.jobs.JobRepository;
import com.jobpilot.resumes.ResumeEntity;
import com.jobpilot.resumes.ResumeRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/v1/optimizations")
public class OptimizationController {

    private final OptimizationRepository optRepo;
    private final JobRepository jobRepo;
    private final ResumeRepository resumeRepo;
    private final AtsScoringService atsScoring;
    private final ObjectMapper mapper;

    public OptimizationController(
        OptimizationRepository optRepo,
        JobRepository jobRepo,
        ResumeRepository resumeRepo,
        AtsScoringService atsScoring,
        ObjectMapper mapper
    ) {
        this.optRepo = optRepo;
        this.jobRepo = jobRepo;
        this.resumeRepo = resumeRepo;
        this.atsScoring = atsScoring;
        this.mapper = mapper;
    }

    @PostMapping("/preview-ats")
    @SuppressWarnings("unchecked")
    public Map<String, Object> previewAts(Authentication auth, @RequestBody Map<String, Object> body) throws Exception {
        String jobId = String.valueOf(body.getOrDefault("jobId", ""));
        JobEntity job = jobRepo.findByIdAndUserId(jobId, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "JOB_NOT_FOUND", "Job not found."));
        ResumeEntity resume = resumeRepo.findFirstByUserIdAndKindOrderByCreatedAtDesc(auth.getName(), "master")
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "RESUME_NOT_FOUND", "Master resume not found."));

        List<String> reqSkills = mapper.readValue(job.getRequiredSkillsJson(), List.class);
        List<String> allSkills = mapper.readValue(job.getSkillsJson(), List.class);
        AtsScoringService.AtsScoreResult result = atsScoring.evaluate(
            resume.getContentJson(),
            job.getTitle(),
            job.getDescriptionText(),
            allSkills,
            reqSkills,
            true
        );
        return Map.of("resumeId", resume.getId(), "jobId", job.getId(), "evaluation", result);
    }

    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> startOptimization(Authentication auth, @RequestBody Map<String, Object> body) throws Exception {
        String jobId = String.valueOf(body.getOrDefault("jobId", ""));
        JobEntity job = jobRepo.findByIdAndUserId(jobId, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "JOB_NOT_FOUND", "Job not found."));
        ResumeEntity resume = resumeRepo.findFirstByUserIdAndKindOrderByCreatedAtDesc(auth.getName(), "master")
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "RESUME_NOT_FOUND", "Master resume not found."));

        OptimizationEntity opt = new OptimizationEntity();
        opt.setId(UUID.randomUUID().toString());
        opt.setUserId(auth.getName());
        opt.setJobId(job.getId());
        opt.setResumeId(resume.getId());
        opt.setStatus("reading_jd");
        opt.setDraftJson(resume.getContentJson());
        opt.setCreatedAt(Instant.now());
        optRepo.save(opt);

        return ResponseEntity.status(HttpStatus.ACCEPTED).body(Map.of("optimizationId", opt.getId(), "status", opt.getStatus()));
    }

    @GetMapping("/{id}")
    public OptimizationEntity getOptimization(Authentication auth, @PathVariable String id) {
        return optRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Optimization not found."));
    }
}
