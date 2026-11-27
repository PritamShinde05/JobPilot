package com.jobpilot.sources;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface CompanyRepository extends JpaRepository<CompanyEntity, String> {
    List<CompanyEntity> findByUserIdOrderByWatchDescNameAsc(String userId);
    Optional<CompanyEntity> findByIdAndUserId(String id, String userId);
}
