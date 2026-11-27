package com.jobpilot.saved;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface JobUserStateRepository extends JpaRepository<JobUserStateEntity, JobUserStateEntity.Pk> {
    List<JobUserStateEntity> findByUserIdAndStateOrderByUpdatedAtDesc(String userId, String state);
    long countByUserIdAndState(String userId, String state);
}
