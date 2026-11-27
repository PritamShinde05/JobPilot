package com.jobpilot.alerts;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/alerts")
public class AlertsController {

    private final AlertRepository alertRepo;
    private final ObjectMapper mapper;

    public AlertsController(AlertRepository alertRepo, ObjectMapper mapper) {
        this.alertRepo = alertRepo;
        this.mapper = mapper;
    }

    @GetMapping
    public List<AlertEntity> listAlerts(Authentication auth) {
        return alertRepo.findByUserIdOrderByCreatedAtDesc(auth.getName());
    }

    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> createAlert(Authentication auth, @RequestBody Map<String, Object> body) throws Exception {
        AlertEntity alert = new AlertEntity();
        alert.setId(UUID.randomUUID().toString());
        alert.setUserId(auth.getName());
        alert.setName(String.valueOf(body.getOrDefault("name", "Job Alert")));
        alert.setFiltersJson(mapper.writeValueAsString(body.getOrDefault("filters", Map.of())));
        alert.setFrequency(String.valueOf(body.getOrDefault("frequency", "daily")));
        alert.setChannel(String.valueOf(body.getOrDefault("channel", "in_app")));
        alert.setCreatedAt(Instant.now());
        alertRepo.save(alert);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", alert.getId()));
    }

    @PatchMapping("/{id}")
    @Transactional
    public Map<String, Object> updateAlert(Authentication auth, @PathVariable String id, @RequestBody Map<String, Object> body) throws Exception {
        AlertEntity alert = alertRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new com.jobpilot.exception.ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Alert not found."));
        if (body.containsKey("name")) {
            String nextName = String.valueOf(body.get("name")).trim();
            if (nextName.isEmpty()) {
                throw new com.jobpilot.exception.ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Alert name cannot be empty.", "name");
            }
            alert.setName(nextName);
        }
        if (body.containsKey("filters")) {
            alert.setFiltersJson(mapper.writeValueAsString(body.get("filters")));
        }
        if (body.containsKey("frequency")) {
            alert.setFrequency(String.valueOf(body.get("frequency")));
        }
        if (body.containsKey("channel")) {
            alert.setChannel(String.valueOf(body.get("channel")));
        }
        alertRepo.save(alert);
        return Map.of("id", alert.getId(), "name", alert.getName(), "frequency", alert.getFrequency(), "channel", alert.getChannel());
    }

    @DeleteMapping("/{id}")
    @Transactional
    public Map<String, Object> deleteAlert(Authentication auth, @PathVariable String id) {
        alertRepo.deleteByIdAndUserId(id, auth.getName());
        return Map.of("ok", true);
    }
}
