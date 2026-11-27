package com.jobpilot.auth;

import com.jobpilot.saved.CollectionEntity;
import com.jobpilot.saved.CollectionRepository;
import com.jobpilot.sources.CompanyEntity;
import com.jobpilot.sources.CompanyRepository;
import com.jobpilot.sources.SourceEntity;
import com.jobpilot.sources.SourceRepository;
import com.jobpilot.user.UserPreferencesEntity;
import com.jobpilot.user.UserPreferencesRepository;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class UserBootstrapService {

    private final UserPreferencesRepository prefsRepo;
    private final CollectionRepository collectionRepo;
    private final CompanyRepository companyRepo;
    private final SourceRepository sourceRepo;

    public UserBootstrapService(
        UserPreferencesRepository prefsRepo,
        CollectionRepository collectionRepo,
        CompanyRepository companyRepo,
        SourceRepository sourceRepo
    ) {
        this.prefsRepo = prefsRepo;
        this.collectionRepo = collectionRepo;
        this.companyRepo = companyRepo;
        this.sourceRepo = sourceRepo;
    }

    public void seedDefaults(String userId) {
        Instant now = Instant.now();

        if (!prefsRepo.existsById(userId)) {
            UserPreferencesEntity prefs = new UserPreferencesEntity();
            prefs.setUserId(userId);
            prefs.setUpdatedAt(now);
            prefsRepo.save(prefs);
        }

        for (String colName : List.of("Dream companies", "This week")) {
            CollectionEntity col = new CollectionEntity();
            col.setId(UUID.randomUUID().toString());
            col.setUserId(userId);
            col.setName(colName);
            col.setCreatedAt(now);
            collectionRepo.save(col);
        }

        record StarterCompany(String name, String type, String website, String careersUrl, String atsType, String atsSlug, boolean watch) {}
        List<StarterCompany> companies = List.of(
            new StarterCompany("Stripe", "big_tech", "https://stripe.com", "https://boards.greenhouse.io/stripe", "greenhouse", "stripe", true),
            new StarterCompany("Figma", "product", "https://figma.com", "https://boards.greenhouse.io/figma", "greenhouse", "figma", true),
            new StarterCompany("Databricks", "big_tech", "https://databricks.com", "https://boards.greenhouse.io/databricks", "greenhouse", "databricks", true),
            new StarterCompany("Cloudflare", "big_tech", "https://cloudflare.com", "https://boards.greenhouse.io/cloudflare", "greenhouse", "cloudflare", true),
            new StarterCompany("Anthropic", "product", "https://anthropic.com", "https://boards.greenhouse.io/anthropic", "greenhouse", "anthropic", true),
            new StarterCompany("Linear", "startup", "https://linear.app", "https://jobs.ashbyhq.com/linear", "ashby", "linear", true),
            new StarterCompany("Plaid", "product", "https://plaid.com", "https://jobs.lever.co/plaid", "lever", "plaid", false),
            new StarterCompany("Visa", "mnc", "https://visa.com", "https://jobs.smartrecruiters.com/Visa", "smartrecruiters", "Visa", false)
        );

        for (StarterCompany sc : companies) {
            CompanyEntity c = new CompanyEntity();
            c.setId(UUID.randomUUID().toString());
            c.setUserId(userId);
            c.setName(sc.name());
            c.setType(sc.type());
            c.setWebsite(sc.website());
            c.setCareersUrl(sc.careersUrl());
            c.setAtsType(sc.atsType());
            c.setAtsSlug(sc.atsSlug());
            c.setWatch(sc.watch());
            c.setCreatedAt(now);
            companyRepo.save(c);
        }

        record StarterSource(String name, String route, String status) {}
        List<StarterSource> sources = List.of(
            new StarterSource("Greenhouse Public Boards", "ats", "ok"),
            new StarterSource("Lever Public Postings", "ats", "ok"),
            new StarterSource("Ashby Public Boards", "ats", "ok"),
            new StarterSource("SmartRecruiters Public API", "ats", "ok"),
            new StarterSource("Manual URL & JD Import", "manual", "ok")
        );

        for (StarterSource ss : sources) {
            SourceEntity s = new SourceEntity();
            s.setId(UUID.randomUUID().toString());
            s.setUserId(userId);
            s.setName(ss.name());
            s.setRoute(ss.route());
            s.setStatus(ss.status());
            s.setCreatedAt(now);
            sourceRepo.save(s);
        }
    }
}
