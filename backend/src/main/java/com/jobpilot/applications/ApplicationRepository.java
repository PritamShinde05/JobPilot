package com.jobpilot.applications;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface ApplicationRepository extends JpaRepository<ApplicationEntity, String> {
    List<ApplicationEntity> findByUserIdOrderByAppliedAtDesc(String userId);
    Optional<ApplicationEntity> findByIdAndUserId(String id, String userId);
    Optional<ApplicationEntity> findByUserIdAndJobId(String userId, String jobId);
    long countByUserIdAndStatusIn(String userId, List<String> statuses);
}
