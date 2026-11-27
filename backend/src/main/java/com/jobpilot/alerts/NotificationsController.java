package com.jobpilot.alerts;

import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationsController {

    private final NotificationRepository notificationRepo;

    public NotificationsController(NotificationRepository notificationRepo) {
        this.notificationRepo = notificationRepo;
    }

    @GetMapping
    public List<NotificationEntity> listNotifications(Authentication auth) {
        return notificationRepo.findByUserIdOrderByCreatedAtDesc(auth.getName());
    }

    @PostMapping("/read")
    @Transactional
    public Map<String, Object> markRead(Authentication auth, @RequestBody(required = false) Map<String, Object> body) {
        String id = body != null && body.get("id") != null ? String.valueOf(body.get("id")) : null;
        Instant now = Instant.now();
        if (id != null && !id.isBlank()) {
            notificationRepo.findByIdAndUserId(id, auth.getName()).ifPresent(n -> {
                if (n.getReadAt() == null) {
                    n.setReadAt(now);
                    notificationRepo.save(n);
                }
            });
        } else {
            List<NotificationEntity> items = notificationRepo.findByUserIdOrderByCreatedAtDesc(auth.getName());
            for (NotificationEntity n : items) {
                if (n.getReadAt() == null) {
                    n.setReadAt(now);
                    notificationRepo.save(n);
                }
            }
        }
        return Map.of("ok", true);
    }
}
