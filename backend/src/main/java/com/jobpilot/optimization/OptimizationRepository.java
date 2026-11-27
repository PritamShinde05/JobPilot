package com.jobpilot.optimization;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface OptimizationRepository extends JpaRepository<OptimizationEntity, String> {
    Optional<OptimizationEntity> findByIdAndUserId(String id, String userId);
}
