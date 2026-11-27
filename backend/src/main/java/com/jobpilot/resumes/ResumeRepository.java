package com.jobpilot.resumes;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface ResumeRepository extends JpaRepository<ResumeEntity, String> {
    List<ResumeEntity> findByUserIdOrderByCreatedAtDesc(String userId);
    Optional<ResumeEntity> findByIdAndUserId(String id, String userId);
    Optional<ResumeEntity> findFirstByUserIdAndKindOrderByCreatedAtDesc(String userId, String kind);
}
