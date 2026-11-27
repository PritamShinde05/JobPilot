package com.jobpilot.ingestion;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface IngestionRunRepository extends JpaRepository<IngestionRunEntity, String> {
    List<IngestionRunEntity> findTop30ByUserIdOrderByStartedAtDesc(String userId);
}
