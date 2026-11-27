package com.jobpilot.sources;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jobpilot.exception.ApiException;
import com.jobpilot.ingestion.IngestionService;
import com.jobpilot.security.EncryptionService;
import com.jobpilot.security.OutboundUrlValidator;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class SourcesController {

    private final CompanyRepository companyRepo;
    private final SourceRepository sourceRepo;
    private final EncryptionService encryption;
    private final IngestionService ingestionService;
    private final ObjectMapper mapper;

    public SourcesController(
        CompanyRepository companyRepo,
        SourceRepository sourceRepo,
        EncryptionService encryption,
        IngestionService ingestionService,
        ObjectMapper mapper
    ) {
        this.companyRepo = companyRepo;
        this.sourceRepo = sourceRepo;
        this.encryption = encryption;
        this.ingestionService = ingestionService;
        this.mapper = mapper;
    }

    @GetMapping("/companies")
    public List<CompanyEntity> listCompanies(Authentication auth) {
        return companyRepo.findByUserIdOrderByWatchDescNameAsc(auth.getName());
    }

    @PostMapping("/companies")
    @Transactional
    public ResponseEntity<Map<String, Object>> createCompany(Authentication auth, @RequestBody Map<String, Object> body) {
        String name = String.valueOf(body.getOrDefault("name", "")).trim();
        String careersUrl = String.valueOf(body.getOrDefault("careersUrl", "")).trim();
        if (name.isEmpty() || careersUrl.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Company name and careers URL are required.", "careersUrl");
        }
        URI uri = OutboundUrlValidator.validateSafeOutboundUrl(careersUrl);
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        String atsType = "custom";
        String atsSlug = "";
        String[] segments = uri.getPath() == null ? new String[0] : uri.getPath().replaceAll("^/|/$", "").split("/");
        if (host.contains("greenhouse.io") && segments.length > 0) { atsType = "greenhouse"; atsSlug = segments[0]; }
        else if (host.contains("lever.co") && segments.length > 0) { atsType = "lever"; atsSlug = segments[0]; }
        else if (host.contains("ashbyhq.com") && segments.length > 0) { atsType = "ashby"; atsSlug = segments[0]; }
        else if (host.contains("smartrecruiters.com") && segments.length > 0) { atsType = "smartrecruiters"; atsSlug = segments[0]; }
        if (!atsSlug.isEmpty() && !atsSlug.matches("^[a-zA-Z0-9._-]{1,120}$")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SLUG", "Company board slug contains invalid characters.", "careersUrl");
        }

        CompanyEntity c = new CompanyEntity();
        c.setId(UUID.randomUUID().toString());
        c.setUserId(auth.getName());
        c.setName(name);
        c.setType(String.valueOf(body.getOrDefault("type", "product")));
        c.setWebsite(uri.getScheme() + "://" + uri.getHost());
        c.setCareersUrl(uri.toString());
        c.setAtsType(atsType);
        c.setAtsSlug(atsSlug);
        c.setWatch(true);
        c.setCreatedAt(Instant.now());
        companyRepo.save(c);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", c.getId(), "atsType", atsType, "atsSlug", atsSlug));
    }

    @PatchMapping("/companies/{id}")
    @Transactional
    public Map<String, Object> toggleWatch(Authentication auth, @PathVariable String id, @RequestBody Map<String, Object> body) {
        CompanyEntity c = companyRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Company not found."));
        c.setWatch(Boolean.TRUE.equals(body.get("watch")));
        companyRepo.save(c);
        return Map.of("ok", true);
    }

    @DeleteMapping("/companies/{id}")
    @Transactional
    public Map<String, Object> deleteCompany(Authentication auth, @PathVariable String id) {
        companyRepo.findByIdAndUserId(id, auth.getName()).ifPresent(companyRepo::delete);
        return Map.of("ok", true);
    }

    @GetMapping("/sources")
    public List<Map<String, Object>> listSources(Authentication auth) {
        return sourceRepo.findByUserIdOrderByNameAsc(auth.getName()).stream()
            .map(s -> Map.<String, Object>of(
                "id", s.getId(),
                "name", s.getName(),
                "route", s.getRoute(),
                "status", s.getStatus(),
                "consecutiveFailures", s.getConsecutiveFailures(),
                "hasConfig", s.getConfigJsonEncrypted() != null,
                "lastSyncAt", s.getLastSyncAt() == null ? "" : s.getLastSyncAt().toString()
            ))
            .toList();
    }

    @PatchMapping("/sources/{id}")
    @Transactional
    public Map<String, Object> updateSource(Authentication auth, @PathVariable String id, @RequestBody Map<String, Object> body) throws Exception {
        SourceEntity s = sourceRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Source not found."));
        if (Boolean.TRUE.equals(body.get("revoke"))) {
            s.setConfigJsonEncrypted(null);
            s.setStatus("unconfigured");
            sourceRepo.save(s);
            return Map.of("ok", true, "status", "unconfigured");
        }
        if (body.get("config") != null) {
            s.setConfigJsonEncrypted(encryption.encrypt(mapper.writeValueAsString(body.get("config"))));
            s.setStatus("ok");
            s.setConsecutiveFailures(0);
            sourceRepo.save(s);
            return Map.of("ok", true, "status", "ok");
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CONFIG", "Provide configuration fields or revoke flag.");
    }

    @PostMapping("/sources/{id}/sync")
    public Map<String, Object> syncSource(Authentication auth, @PathVariable String id) {
        return ingestionService.syncSource(auth.getName(), id);
    }
}
