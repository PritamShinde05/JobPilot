package com.jobpilot.alerts;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface AlertRepository extends JpaRepository<AlertEntity, String> {
    List<AlertEntity> findByUserIdOrderByCreatedAtDesc(String userId);
    Optional<AlertEntity> findByIdAndUserId(String id, String userId);
    void deleteByIdAndUserId(String id, String userId);
}
