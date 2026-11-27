package com.jobpilot.user;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jobpilot.alerts.AlertRepository;
import com.jobpilot.applications.ApplicationRepository;
import com.jobpilot.exception.ApiException;
import com.jobpilot.resumes.ResumeRepository;
import com.jobpilot.saved.JobUserStateRepository;
import com.jobpilot.sources.CompanyRepository;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/me")
public class ProfileController {

    private final UserRepository userRepo;
    private final UserPreferencesRepository prefsRepo;
    private final ResumeRepository resumeRepo;
    private final CompanyRepository companyRepo;
    private final ApplicationRepository appRepo;
    private final AlertRepository alertRepo;
    private final JobUserStateRepository stateRepo;
    private final ObjectMapper mapper;

    public ProfileController(
        UserRepository userRepo,
        UserPreferencesRepository prefsRepo,
        ResumeRepository resumeRepo,
        CompanyRepository companyRepo,
        ApplicationRepository appRepo,
        AlertRepository alertRepo,
        JobUserStateRepository stateRepo,
        ObjectMapper mapper
    ) {
        this.userRepo = userRepo;
        this.prefsRepo = prefsRepo;
        this.resumeRepo = resumeRepo;
        this.companyRepo = companyRepo;
        this.appRepo = appRepo;
        this.alertRepo = alertRepo;
        this.stateRepo = stateRepo;
        this.mapper = mapper;
    }

    @GetMapping
    public Map<String, Object> getProfile(Authentication auth) throws Exception {
        String userId = auth.getName();
        UserEntity user = userRepo.findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found."));
        UserPreferencesEntity prefs = prefsRepo.findById(userId).orElse(null);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", user.getId());
        out.put("email", user.getEmail());
        out.put("name", user.getName());
        out.put("onboardingDone", user.isOnboardingDone());
        out.put("aiSettings", mapper.readValue(user.getAiSettingsJson(), Map.class));
        out.put("notificationSettings", mapper.readValue(user.getNotificationSettingsJson(), Map.class));
        out.put("createdAt", user.getCreatedAt());
        if (prefs != null) {
            out.put("preferences", Map.of(
                "roles", mapper.readValue(prefs.getRolesJson(), Object.class),
                "seniority", prefs.getSeniority(),
                "skills", mapper.readValue(prefs.getSkillsJson(), Object.class),
                "locations", mapper.readValue(prefs.getLocationsJson(), Object.class),
                "salaryMin", prefs.getSalaryMin(),
                "expYears", prefs.getExpYears(),
                "noticePeriod", prefs.getNoticePeriod(),
                "companyTypes", mapper.readValue(prefs.getCompanyTypesJson(), Object.class),
                "workMode", prefs.getWorkMode()
            ));
        } else {
            out.put("preferences", null);
        }
        return out;
    }

    @PutMapping
    @Transactional
    public Map<String, Object> updateProfile(Authentication auth, @RequestBody Map<String, Object> body) throws Exception {
        UserEntity user = userRepo.findById(auth.getName())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found."));
        if (body.get("name") != null) {
            user.setName(String.valueOf(body.get("name")).trim());
        }
        if (body.get("aiSettings") != null) {
            user.setAiSettingsJson(mapper.writeValueAsString(body.get("aiSettings")));
        }
        if (body.get("notificationSettings") != null) {
            user.setNotificationSettingsJson(mapper.writeValueAsString(body.get("notificationSettings")));
        }
        userRepo.save(user);
        return Map.of("ok", true, "name", user.getName());
    }

    @PutMapping("/preferences")
    @Transactional
    public Map<String, Object> updatePreferences(Authentication auth, @RequestBody Map<String, Object> body) throws Exception {
        String userId = auth.getName();
        UserPreferencesEntity prefs = prefsRepo.findById(userId).orElseGet(() -> {
            UserPreferencesEntity created = new UserPreferencesEntity();
            created.setUserId(userId);
            return created;
        });

        if (body.get("roles") != null) prefs.setRolesJson(mapper.writeValueAsString(body.get("roles")));
        if (body.get("seniority") != null) prefs.setSeniority(String.valueOf(body.get("seniority")));
        if (body.get("skills") != null) prefs.setSkillsJson(mapper.writeValueAsString(body.get("skills")));
        if (body.get("locations") != null) prefs.setLocationsJson(mapper.writeValueAsString(body.get("locations")));
        if (body.get("salaryMin") instanceof Number n) prefs.setSalaryMin(n.intValue());
        if (body.get("expYears") instanceof Number n) prefs.setExpYears(n.intValue());
        if (body.get("noticePeriod") != null) prefs.setNoticePeriod(String.valueOf(body.get("noticePeriod")));
        if (body.get("companyTypes") != null) prefs.setCompanyTypesJson(mapper.writeValueAsString(body.get("companyTypes")));
        if (body.get("workMode") != null) prefs.setWorkMode(String.valueOf(body.get("workMode")));
        prefs.setUpdatedAt(Instant.now());
        prefsRepo.save(prefs);

        if (Boolean.TRUE.equals(body.get("completeOnboarding"))) {
            userRepo.findById(userId).ifPresent(u -> {
                u.setOnboardingDone(true);
                userRepo.save(u);
            });
        }
        return Map.of("ok", true);
    }

    @PostMapping("/export")
    public ResponseEntity<byte[]> exportAccountData(Authentication auth) throws Exception {
        String userId = auth.getName();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("exportedAt", Instant.now().toString());
        payload.put("profile", getProfile(auth));
        payload.put("resumes", resumeRepo.findByUserIdOrderByCreatedAtDesc(userId));
        payload.put("companies", companyRepo.findByUserIdOrderByWatchDescNameAsc(userId));
        payload.put("savedJobs", stateRepo.findByUserIdAndStateOrderByUpdatedAtDesc(userId, "saved"));
        payload.put("applications", appRepo.findByUserIdOrderByAppliedAtDesc(userId));
        payload.put("alerts", alertRepo.findByUserIdOrderByCreatedAtDesc(userId));

        byte[] bytes = mapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(payload);
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"jobpilot-data-export.json\"")
            .contentType(MediaType.APPLICATION_JSON)
            .body(bytes);
    }

    @DeleteMapping
    @Transactional
    public Map<String, Object> deleteAccount(Authentication auth) {
        userRepo.deleteById(auth.getName());
        return Map.of("ok", true);
    }
}
