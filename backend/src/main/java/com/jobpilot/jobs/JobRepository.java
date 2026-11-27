package com.jobpilot.jobs;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface JobRepository extends JpaRepository<JobEntity, String> {
    List<JobEntity> findByUserIdOrderByMatchScoreDescPostedAtDesc(String userId);
    Optional<JobEntity> findByIdAndUserId(String id, String userId);
    Optional<JobEntity> findByUserIdAndDedupeHash(String userId, String dedupeHash);
}
