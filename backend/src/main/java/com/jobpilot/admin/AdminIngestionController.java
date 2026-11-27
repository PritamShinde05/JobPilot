package com.jobpilot.admin;

import com.jobpilot.ingestion.IngestionRunRepository;
import com.jobpilot.ingestion.IngestionService;
import com.jobpilot.sources.SourceEntity;
import com.jobpilot.sources.SourceRepository;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminIngestionController {

    private final SourceRepository sourceRepo;
    private final IngestionRunRepository runRepo;
    private final IngestionService ingestionService;

    public AdminIngestionController(
        SourceRepository sourceRepo,
        IngestionRunRepository runRepo,
        IngestionService ingestionService
    ) {
        this.sourceRepo = sourceRepo;
        this.runRepo = runRepo;
        this.ingestionService = ingestionService;
    }

    @GetMapping("/ingestion-runs")
    public Map<String, Object> getHealth(Authentication auth) {
        String userId = auth.getName();
        return Map.of(
            "sources", sourceRepo.findByUserIdOrderByNameAsc(userId),
            "runs", runRepo.findTop30ByUserIdOrderByStartedAtDesc(userId)
        );
    }

    @PostMapping("/ingestion/retry")
    public Map<String, Object> retry(Authentication auth, @RequestBody(required = false) Map<String, Object> body) {
        String userId = auth.getName();
        String sourceId = body != null && body.get("sourceId") != null ? String.valueOf(body.get("sourceId")).trim() : null;
        if (sourceId != null && !sourceId.isEmpty()) {
            return ingestionService.syncSource(userId, sourceId);
        }
        List<SourceEntity> sources = sourceRepo.findByUserIdOrderByNameAsc(userId);
        int count = 0;
        for (SourceEntity s : sources) {
            if ("ats".equals(s.getRoute())) {
                ingestionService.syncSource(userId, s.getId());
                count++;
            }
        }
        return Map.of("ok", true, "syncedSources", count);
    }
}
