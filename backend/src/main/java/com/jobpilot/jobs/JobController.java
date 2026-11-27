package com.jobpilot.jobs;

import com.jobpilot.exception.ApiException;
import com.jobpilot.saved.JobUserStateEntity;
import com.jobpilot.saved.JobUserStateRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/v1/jobs")
public class JobController {

    private final JobRepository jobRepo;
    private final JobUserStateRepository stateRepo;

    public JobController(JobRepository jobRepo, JobUserStateRepository stateRepo) {
        this.jobRepo = jobRepo;
        this.stateRepo = stateRepo;
    }

    @GetMapping
    public Map<String, Object> listJobs(
        Authentication auth,
        @RequestParam(defaultValue = "") String q,
        @RequestParam(defaultValue = "") String workMode,
        @RequestParam(defaultValue = "0") int minScore,
        @RequestParam(defaultValue = "best") String sort,
        @RequestParam(defaultValue = "0") int cursor,
        @RequestParam(defaultValue = "25") int limit
    ) {
        String userId = auth.getName();
        Set<String> hiddenIds = new HashSet<>();
        for (JobUserStateEntity st : stateRepo.findByUserIdAndStateOrderByUpdatedAtDesc(userId, "hidden")) {
            hiddenIds.add(st.getJobId());
        }

        String query = q.trim().toLowerCase();
        String wm = workMode.trim().toLowerCase();
        List<JobEntity> all = new ArrayList<>(jobRepo.findByUserIdOrderByMatchScoreDescPostedAtDesc(userId).stream()
            .filter(j -> !hiddenIds.contains(j.getId()))
            .filter(j -> query.isEmpty() ||
                j.getTitle().toLowerCase().contains(query) ||
                j.getCompanyName().toLowerCase().contains(query) ||
                j.getDescriptionText().toLowerCase().contains(query))
            .filter(j -> wm.isEmpty() || "any".equals(wm) || wm.equalsIgnoreCase(j.getWorkMode()))
            .filter(j -> j.getMatchScore() >= minScore)
            .toList());

        if ("newest".equalsIgnoreCase(sort)) {
            all.sort(Comparator.comparing(JobEntity::getPostedAt).reversed());
        } else if ("salary".equalsIgnoreCase(sort)) {
            all.sort(Comparator.comparing((JobEntity j) -> j.getSalaryMax() != null ? j.getSalaryMax() : 0).reversed());
        }

        int safeLimit = Math.min(50, Math.max(1, limit));
        int from = Math.min(Math.max(0, cursor), all.size());
        int to = Math.min(from + safeLimit, all.size());
        List<JobEntity> page = all.subList(from, to);
        Integer nextCursor = to < all.size() ? to : null;

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", all.size());
        out.put("nextCursor", nextCursor);
        out.put("items", page);
        return out;
    }

    @GetMapping("/{id}")
    public JobEntity getJob(Authentication auth, @PathVariable String id) {
        return jobRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Job listing not found."));
    }

    @PostMapping("/{id}/hide")
    @Transactional
    public Map<String, Object> hideJob(Authentication auth, @PathVariable String id) {
        String userId = auth.getName();
        jobRepo.findByIdAndUserId(id, userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Job listing not found."));
        JobUserStateEntity state = stateRepo.findById(new JobUserStateEntity.Pk(userId, id))
            .orElseGet(() -> {
                JobUserStateEntity created = new JobUserStateEntity();
                created.setUserId(userId);
                created.setJobId(id);
                return created;
            });
        state.setState("hidden");
        state.setUpdatedAt(Instant.now());
        stateRepo.save(state);
        return Map.of("ok", true);
    }

    @PostMapping("/import")
    @Transactional
    public Map<String, Object> importManualJob(Authentication auth, @RequestBody Map<String, Object> body) throws Exception {
        String title = String.valueOf(body.getOrDefault("title", "Imported Role")).trim();
        String company = String.valueOf(body.getOrDefault("companyName", "Unknown Company")).trim();
        String location = String.valueOf(body.getOrDefault("location", "Remote")).trim();
        String text = String.valueOf(body.getOrDefault("text", "")).trim();
        if (text.length() < 20) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "IMPORT_FAILED", "Provide at least 20 characters of job description text.");
        }

        String hash = sha256((company + "|" + title + "|" + location).toLowerCase());
        Optional<JobEntity> existing = jobRepo.findByUserIdAndDedupeHash(auth.getName(), hash);
        if (existing.isPresent()) {
            return Map.of("job", existing.get(), "inserted", false);
        }

        JobEntity job = new JobEntity();
        job.setId(UUID.randomUUID().toString());
        job.setUserId(auth.getName());
        job.setCompanyName(company);
        job.setTitle(title);
        job.setLocation(location);
        job.setWorkMode(location.toLowerCase().contains("remote") ? "remote" : "onsite");
        job.setDescriptionText(text);
        job.setMatchScore(75);
        job.setDedupeHash(hash);
        job.setPostedAt(Instant.now());
        jobRepo.save(job);
        return Map.of("job", job, "inserted", true);
    }

    private String sha256(String input) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (byte b : digest) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}
