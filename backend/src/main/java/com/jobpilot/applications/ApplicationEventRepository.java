package com.jobpilot.applications;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ApplicationEventRepository extends JpaRepository<ApplicationEventEntity, String> {
    List<ApplicationEventEntity> findByApplicationIdOrderByAtDesc(String applicationId);
}
