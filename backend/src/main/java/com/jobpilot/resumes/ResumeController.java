package com.jobpilot.resumes;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jobpilot.exception.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/v1/resumes")
public class ResumeController {

    private final ResumeRepository resumeRepo;
    private final ResumeParsingService parsingService;
    private final ObjectMapper mapper;
    private final Path resumesDir;

    public ResumeController(
        ResumeRepository resumeRepo,
        ResumeParsingService parsingService,
        ObjectMapper mapper,
        @Value("${jobpilot.storage.resumes-dir:/app/storage/resumes}") String resumesDirPath
    ) {
        this.resumeRepo = resumeRepo;
        this.parsingService = parsingService;
        this.mapper = mapper;
        this.resumesDir = Paths.get(resumesDirPath).toAbsolutePath().normalize();
    }

    @GetMapping
    public List<ResumeEntity> listResumes(Authentication auth) {
        return resumeRepo.findByUserIdOrderByCreatedAtDesc(auth.getName());
    }

    @PostMapping
    @Transactional
    public ResponseEntity<Map<String, Object>> uploadResume(Authentication auth, @RequestParam("file") MultipartFile file) throws Exception {
        String rawText = parsingService.extractText(file);
        String id = UUID.randomUUID().toString();

        Files.createDirectories(resumesDir);
        String origName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "resume.pdf";
        String ext = origName.toLowerCase().endsWith(".docx") ? ".docx" : ".pdf";
        String fileKey = id + ext;
        Path target = resolveConfined(fileKey);
        Files.write(target, file.getBytes());

        ResumeEntity entity = new ResumeEntity();
        entity.setId(id);
        entity.setUserId(auth.getName());
        entity.setKind("draft");
        entity.setName(origName + " (Draft)");
        entity.setFileKey(fileKey);
        entity.setOriginalFilename(origName);
        entity.setMimeType(file.getContentType());
        entity.setContentJson(mapper.writeValueAsString(Map.of(
            "summary", rawText.substring(0, Math.min(400, rawText.length())),
            "skills", List.of(),
            "experience", List.of(),
            "education", List.of()
        )));
        entity.setCreatedAt(Instant.now());
        resumeRepo.save(entity);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
            "id", entity.getId(),
            "rawText", rawText,
            "originalFilename", String.valueOf(entity.getOriginalFilename())
        ));
    }

    @GetMapping("/{id}/parsed")
    public ResumeEntity getParsed(Authentication auth, @PathVariable String id) {
        return resumeRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Resume not found."));
    }

    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> updateResume(Authentication auth, @PathVariable String id, @RequestBody Map<String, Object> body) throws Exception {
        ResumeEntity r = resumeRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Resume not found."));
        if (body.get("name") != null) r.setName(String.valueOf(body.get("name")));
        if (body.get("content") != null) r.setContentJson(mapper.writeValueAsString(body.get("content")));
        if (Boolean.TRUE.equals(body.get("confirmMaster"))) r.setKind("master");
        resumeRepo.save(r);
        return Map.of("ok", true, "id", r.getId(), "kind", r.getKind());
    }

    @PostMapping("/{id}/duplicate")
    @Transactional
    public ResponseEntity<ResumeEntity> duplicateResume(Authentication auth, @PathVariable String id) {
        ResumeEntity src = resumeRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Resume not found."));
        ResumeEntity copy = new ResumeEntity();
        copy.setId(UUID.randomUUID().toString());
        copy.setUserId(auth.getName());
        copy.setKind("tailored");
        copy.setParentId(src.getId());
        copy.setName(src.getName() + " (Copy)");
        copy.setContentJson(src.getContentJson());
        copy.setAtsScore(src.getAtsScore());
        copy.setCreatedAt(Instant.now());
        resumeRepo.save(copy);
        return ResponseEntity.status(HttpStatus.CREATED).body(copy);
    }

    @GetMapping("/{id}/download")
    @SuppressWarnings("unchecked")
    public ResponseEntity<byte[]> downloadResume(
        Authentication auth,
        @PathVariable String id,
        @RequestParam(defaultValue = "pdf") String format
    ) throws Exception {
        ResumeEntity r = resumeRepo.findByIdAndUserId(id, auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Resume not found."));

        if ("original".equalsIgnoreCase(format)) {
            if (r.getFileKey() == null) {
                throw new ApiException(HttpStatus.NOT_FOUND, "NO_ORIGINAL_FILE", "Original file is not stored for this version.");
            }
            Path p = resolveConfined(r.getFileKey());
            if (!Files.exists(p)) {
                throw new ApiException(HttpStatus.NOT_FOUND, "FILE_MISSING", "Original file missing from storage.");
            }
            byte[] bytes = Files.readAllBytes(p);
            String filename = r.getOriginalFilename() != null ? r.getOriginalFilename() : r.getFileKey();
            MediaType mt = r.getMimeType() != null ? MediaType.parseMediaType(r.getMimeType()) : MediaType.APPLICATION_OCTET_STREAM;
            return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename.replaceAll("[^a-zA-Z0-9._ -]", "_") + "\"")
                .contentType(mt)
                .body(bytes);
        }

        Map<String, Object> content = mapper.readValue(r.getContentJson(), Map.class);
        Map<String, Object> contact = content.get("contact") instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
        String name = String.valueOf(contact.getOrDefault("name", r.getName()));
        String contactLine = String.valueOf(contact.getOrDefault("email", ""));
        String summary = String.valueOf(content.getOrDefault("summary", ""));
        List<String> lines = List.of("Skills: " + String.valueOf(content.getOrDefault("skills", List.of())));

        byte[] out = "docx".equalsIgnoreCase(format)
            ? parsingService.renderDocx(name, contactLine, summary, lines)
            : parsingService.renderSelectableTextPdf(name, contactLine, summary, lines);
        String ext = "docx".equalsIgnoreCase(format) ? ".docx" : ".pdf";
        MediaType mt = "docx".equalsIgnoreCase(format)
            ? MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.wordprocessingml.document")
            : MediaType.APPLICATION_PDF;
        String safeName = r.getName().replaceAll("[^a-zA-Z0-9._ -]", "_") + ext;
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + safeName + "\"")
            .contentType(mt)
            .body(out);
    }

    @DeleteMapping("/{id}")
    @Transactional
    public Map<String, Object> deleteResume(Authentication auth, @PathVariable String id) {
        resumeRepo.findByIdAndUserId(id, auth.getName()).ifPresent(r -> {
            if (r.getFileKey() != null) {
                try {
                    Files.deleteIfExists(resolveConfined(r.getFileKey()));
                } catch (Exception ignored) {}
            }
            resumeRepo.delete(r);
        });
        return Map.of("ok", true);
    }

    private Path resolveConfined(String fileKey) {
        String safeName = Paths.get(fileKey).getFileName().toString();
        Path resolved = resumesDir.resolve(safeName).normalize();
        if (!resolved.startsWith(resumesDir)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FILE_KEY", "Invalid resume file path.");
        }
        return resolved;
    }
}
