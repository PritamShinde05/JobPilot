package com.jobpilot.saved;

import com.jobpilot.exception.ApiException;
import com.jobpilot.jobs.JobRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class SavedController {

    private final JobUserStateRepository stateRepo;
    private final JobRepository jobRepo;
    private final CollectionRepository collectionRepo;

    public SavedController(
        JobUserStateRepository stateRepo,
        JobRepository jobRepo,
        CollectionRepository collectionRepo
    ) {
        this.stateRepo = stateRepo;
        this.jobRepo = jobRepo;
        this.collectionRepo = collectionRepo;
    }

    @GetMapping("/saved")
    public Map<String, Object> listSaved(Authentication auth) {
        String userId = auth.getName();
        return Map.of(
            "collections", collectionRepo.findByUserIdOrderByCreatedAtAsc(userId),
            "items", stateRepo.findByUserIdAndStateOrderByUpdatedAtDesc(userId, "saved")
        );
    }

    @PostMapping("/saved")
    @Transactional
    public Map<String, Object> saveJob(Authentication auth, @RequestBody Map<String, Object> body) {
        String userId = auth.getName();
        String jobId = String.valueOf(body.getOrDefault("jobId", "")).trim();
        jobRepo.findByIdAndUserId(jobId, userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Job not found.", "jobId"));

        String collectionId = body.get("collectionId") != null ? String.valueOf(body.get("collectionId")).trim() : null;
        if (collectionId != null && !collectionId.isEmpty()) {
            collectionRepo.findByIdAndUserId(collectionId, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Collection not found.", "collectionId"));
        } else {
            collectionId = null;
        }

        JobUserStateEntity entity = stateRepo.findById(new JobUserStateEntity.Pk(userId, jobId))
            .orElseGet(() -> {
                JobUserStateEntity created = new JobUserStateEntity();
                created.setUserId(userId);
                created.setJobId(jobId);
                return created;
            });

        entity.setState("saved");
        if (body.containsKey("collectionId")) entity.setCollectionId(collectionId);
        if (body.get("note") != null) entity.setNote(String.valueOf(body.get("note")));
        entity.setUpdatedAt(Instant.now());
        stateRepo.save(entity);
        return Map.of("ok", true);
    }

    @DeleteMapping("/saved/{jobId}")
    @Transactional
    public Map<String, Object> removeSaved(Authentication auth, @PathVariable String jobId) {
        stateRepo.findById(new JobUserStateEntity.Pk(auth.getName(), jobId))
            .filter(s -> "saved".equals(s.getState()))
            .ifPresent(stateRepo::delete);
        return Map.of("ok", true);
    }

    @PutMapping("/collections")
    @Transactional
    public ResponseEntity<Map<String, Object>> upsertCollection(Authentication auth, @RequestBody Map<String, Object> body) {
        String userId = auth.getName();
        String action = body.get("action") != null ? String.valueOf(body.get("action")) : null;
        String id = body.get("id") != null ? String.valueOf(body.get("id")) : null;

        if ("delete".equals(action) && id != null) {
            collectionRepo.findByIdAndUserId(id, userId).ifPresent(collectionRepo::delete);
            return ResponseEntity.ok(Map.of("ok", true));
        }

        String name = body.get("name") != null ? String.valueOf(body.get("name")).trim() : "";
        if (name.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Collection name is required.", "name");
        }

        if (id != null && !id.isBlank()) {
            CollectionEntity col = collectionRepo.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Collection not found."));
            col.setName(name);
            collectionRepo.save(col);
            return ResponseEntity.ok(Map.of("id", col.getId(), "name", col.getName()));
        }

        CollectionEntity col = new CollectionEntity();
        col.setId(UUID.randomUUID().toString());
        col.setUserId(userId);
        col.setName(name);
        col.setCreatedAt(Instant.now());
        collectionRepo.save(col);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", col.getId(), "name", col.getName()));
    }
}
