package com.jobpilot.saved;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface CollectionRepository extends JpaRepository<CollectionEntity, String> {
    List<CollectionEntity> findByUserIdOrderByCreatedAtAsc(String userId);
    Optional<CollectionEntity> findByIdAndUserId(String id, String userId);
}
