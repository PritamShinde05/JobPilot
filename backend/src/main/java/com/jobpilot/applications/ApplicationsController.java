package com.jobpilot.applications;

import com.jobpilot.exception.ApiException;
import com.jobpilot.jobs.JobRepository;
import com.jobpilot.resumes.ResumeRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

@RestController
@RequestMapping("/api/v1/applications")
public class ApplicationsController {

    private final ApplicationRepository appRepo;
    private final ApplicationEventRepository eventRepo;
    private final JobRepository jobRepo;
    private final ResumeRepository resumeRepo;

    public ApplicationsController(
        ApplicationRepository appRepo,
        ApplicationEventRepository eventRepo,
        JobRepository jobRepo,
        ResumeRepository resumeRepo
    ) {
        this.appRepo = appRepo;
        this.eventRepo = eventRepo;
        this.jobRepo = jobRepo;
        this.resumeRepo = resumeRepo;
    }

    @GetMapping
    public List<Map<String, Object>> list(Authentication auth) {
        String userId = auth.getName();
        return appRepo.findByUserIdOrderByAppliedAtDesc(userId).stream()
            .map(a -> {
                var job = jobRepo.findByIdAndUserId(a.getJobId(), userId).orElse(null);
                var resume = a.getResumeId() != null ? resumeRepo.findByIdAndUserId(a.getResumeId(), userId).orElse(null) : null;
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", a.getId());
                m.put("jobId", a.getJobId());
                m.put("jobTitle", job != null ? job.getTitle() : "");
                m.put("companyName", job != null ? job.getCompanyName() : "");
                m.put("location", job != null ? job.getLocation() : "");
                m.put("resumeId", a.getResumeId());
                m.put("resumeName", resume != null ? resume.getName() : null);
                m.put("resumeAtsScore", resume != null ? resume.getAtsScore() : null);
                m.put("status", a.getStatus());
                m.put("appliedAt", a.getAppliedAt());
                m.put("notes", a.getNotes());
                m.put("contacts", a.getContacts());
                m.put("interviewDate", a.getInterviewDate());
                m.put("reminderAt", a.getReminderAt());
                m.put("events", eventRepo.findByApplicationIdOrderByAtDesc(a.getId()));
                return m;
            })
            .toList();
    }

    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> create(Authentication auth, @RequestBody Map<String, Object> body) {
        String userId = auth.getName();
        String jobId = String.valueOf(body.getOrDefault("jobId", "")).trim();
        jobRepo.findByIdAndUserId(jobId, userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Job not found.", "jobId"));

        String resumeId = body.get("resumeId") != null ? String.valueOf(body.get("resumeId")).trim() : null;
        if (resumeId != null && !resumeId.isEmpty()) {
            resumeRepo.findByIdAndUserId(resumeId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Resume not found.", "resumeId"));
        } else {
            resumeId = null;
        }

        Optional<ApplicationEntity> existing = appRepo.findByUserIdAndJobId(userId, jobId);
        if (existing.isPresent()) {
            return ResponseEntity.ok(Map.of("id", existing.get().getId(), "alreadyTracked", true));
        }

        ApplicationEntity app = new ApplicationEntity();
        app.setId(UUID.randomUUID().toString());
        app.setUserId(userId);
        app.setJobId(jobId);
        app.setResumeId(resumeId);
        app.setStatus(String.valueOf(body.getOrDefault("status", "Applied")));
        app.setNotes(String.valueOf(body.getOrDefault("notes", "")));
        app.setAppliedAt(Instant.now());
        appRepo.save(app);

        ApplicationEventEntity ev = new ApplicationEventEntity();
        ev.setId(UUID.randomUUID().toString());
        ev.setApplicationId(app.getId());
        ev.setFromStatus(null);
        ev.setToStatus(app.getStatus());
        ev.setNote("Application recorded");
        ev.setAt(app.getAppliedAt());
        eventRepo.save(ev);

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", app.getId(), "status", app.getStatus()));
    }

    @PatchMapping("/{id}")
    @Transactional
    public Map<String, Object> update(Authentication auth, @PathVariable String id, @RequestBody Map<String, Object> body) {
        ApplicationEntity app = appRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Application not found."));

        if (body.get("status") != null) {
            String nextStatus = String.valueOf(body.get("status"));
            if (!nextStatus.equals(app.getStatus())) {
                ApplicationEventEntity ev = new ApplicationEventEntity();
                ev.setId(UUID.randomUUID().toString());
                ev.setApplicationId(app.getId());
                ev.setFromStatus(app.getStatus());
                ev.setToStatus(nextStatus);
                ev.setNote("Moved from " + app.getStatus() + " to " + nextStatus);
                ev.setAt(Instant.now());
                eventRepo.save(ev);
                app.setStatus(nextStatus);
            }
        }
        if (body.get("notes") != null) app.setNotes(String.valueOf(body.get("notes")));
        if (body.get("contacts") != null) app.setContacts(String.valueOf(body.get("contacts")));
        if (body.get("interviewDate") != null) {
            String rawDate = String.valueOf(body.get("interviewDate")).trim();
            app.setInterviewDate(rawDate.isEmpty() ? null : LocalDate.parse(rawDate));
        }
        appRepo.save(app);
        return Map.of("ok", true);
    }
}
