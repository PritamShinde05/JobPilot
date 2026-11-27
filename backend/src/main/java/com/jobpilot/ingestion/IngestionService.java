package com.jobpilot.ingestion;

import com.jobpilot.exception.ApiException;
import com.jobpilot.jobs.JobEntity;
import com.jobpilot.jobs.JobRepository;
import com.jobpilot.sources.CompanyEntity;
import com.jobpilot.sources.CompanyRepository;
import com.jobpilot.sources.SourceEntity;
import com.jobpilot.sources.SourceRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

@Service
public class IngestionService {

    private static final Logger log = LoggerFactory.getLogger(IngestionService.class);

    private final List<JobConnector> connectors;
    private final CompanyRepository companyRepo;
    private final SourceRepository sourceRepo;
    private final JobRepository jobRepo;
    private final IngestionRunRepository runRepo;

    public IngestionService(
        List<JobConnector> connectors,
        CompanyRepository companyRepo,
        SourceRepository sourceRepo,
        JobRepository jobRepo,
        IngestionRunRepository runRepo
    ) {
        this.connectors = connectors;
        this.companyRepo = companyRepo;
        this.sourceRepo = sourceRepo;
        this.jobRepo = jobRepo;
        this.runRepo = runRepo;
    }

    @Transactional
    public Map<String, Object> syncSource(String userId, String sourceId) {
        SourceEntity source = sourceRepo.findByIdAndUserId(sourceId, userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Source not found."));

        Instant startedAt = Instant.now();
        int fetched = 0;
        int inserted = 0;
        int updated = 0;
        int errors = 0;
        List<String> logs = new ArrayList<>();

        List<CompanyEntity> watched = companyRepo.findByUserIdOrderByWatchDescNameAsc(userId)
            .stream()
            .filter(CompanyEntity::isWatch)
            .toList();

        for (CompanyEntity company : watched) {
            if (!matchesSource(source.getName(), company.getAtsType())) continue;
            JobConnector connector = findConnector(company.getAtsType());
            if (connector == null || company.getAtsSlug() == null || company.getAtsSlug().isBlank()) continue;

            try {
                List<RawJob> rawJobs = connector.fetchJobs(
                    company.getName(),
                    company.getType(),
                    company.getAtsSlug(),
                    company.getCareersUrl()
                );
                fetched += rawJobs.size();
                company.setOpenRolesFound(rawJobs.size());
                company.setLastCheckedAt(Instant.now());
                companyRepo.save(company);

                for (RawJob rj : rawJobs) {
                    String hash = sha256((rj.companyName() + "|" + rj.title() + "|" + rj.location()).toLowerCase());
                    Optional<JobEntity> existing = jobRepo.findByUserIdAndDedupeHash(userId, hash);
                    if (existing.isPresent()) {
                        JobEntity ex = existing.get();
                        ex.setLastSeenAt(Instant.now());
                        ex.setStatus("active");
                        jobRepo.save(ex);
                        updated++;
                    } else {
                        JobEntity job = new JobEntity();
                        job.setId(UUID.randomUUID().toString());
                        job.setUserId(userId);
                        job.setCompanyId(company.getId());
                        job.setCompanyName(rj.companyName());
                        job.setCompanyType(rj.companyType());
                        job.setTitle(rj.title());
                        job.setLocation(rj.location());
                        job.setWorkMode(rj.location().toLowerCase().contains("remote") ? "remote" : "onsite");
                        job.setDescriptionText(rj.descriptionText());
                        job.setPostedAt(rj.postedAt());
                        job.setFirstSeenAt(Instant.now());
                        job.setLastSeenAt(Instant.now());
                        job.setDedupeHash(hash);
                        job.setMatchScore(65);
                        jobRepo.save(job);
                        inserted++;
                    }
                }
            } catch (Exception ex) {
                errors++;
                logs.add(company.getName() + ": " + ex.getMessage());
            }
        }

        Instant endedAt = Instant.now();
        source.setLastSyncAt(endedAt);
        if (errors > 0 && inserted == 0 && updated == 0) {
            source.setConsecutiveFailures(source.getConsecutiveFailures() + 1);
            source.setStatus("error");
        } else {
            source.setConsecutiveFailures(0);
            source.setStatus("ok");
        }
        sourceRepo.save(source);

        IngestionRunEntity run = new IngestionRunEntity();
        run.setId(UUID.randomUUID().toString());
        run.setUserId(userId);
        run.setSourceId(source.getId());
        run.setSourceName(source.getName());
        run.setStartedAt(startedAt);
        run.setEndedAt(endedAt);
        run.setFetched(fetched);
        run.setInserted(inserted);
        run.setUpdated(updated);
        run.setErrors(errors);
        run.setLog(logs.isEmpty() ? "Sync completed cleanly" : String.join(" | ", logs));
        runRepo.save(run);

        return Map.of("fetched", fetched, "inserted", inserted, "updated", updated, "errors", errors);
    }

    public void runScheduledAtsSync() {
        List<SourceEntity> active = sourceRepo.findByStatusAndRoute("ok", "ats");
        for (SourceEntity s : active) {
            try {
                syncSource(s.getUserId(), s.getId());
            } catch (Exception ex) {
                log.warn("Scheduled sync failed for source {}: {}", s.getId(), ex.getMessage());
            }
        }
    }

    private JobConnector findConnector(String atsType) {
        return connectors.stream()
            .filter(c -> c.atsType().equalsIgnoreCase(atsType))
            .findFirst()
            .orElse(null);
    }

    private boolean matchesSource(String sourceName, String atsType) {
        String lower = sourceName.toLowerCase();
        if (lower.contains("greenhouse")) return "greenhouse".equalsIgnoreCase(atsType);
        if (lower.contains("lever")) return "lever".equalsIgnoreCase(atsType);
        if (lower.contains("ashby")) return "ashby".equalsIgnoreCase(atsType);
        if (lower.contains("smartrecruiters")) return "smartrecruiters".equalsIgnoreCase(atsType);
        return true;
    }

    private String sha256(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }
}
