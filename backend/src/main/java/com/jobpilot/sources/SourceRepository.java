package com.jobpilot.sources;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface SourceRepository extends JpaRepository<SourceEntity, String> {
    List<SourceEntity> findByUserIdOrderByNameAsc(String userId);
    Optional<SourceEntity> findByIdAndUserId(String id, String userId);
    List<SourceEntity> findByStatusAndRoute(String status, String route);
}
