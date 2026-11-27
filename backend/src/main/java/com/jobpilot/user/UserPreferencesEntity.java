package com.jobpilot.user;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "user_preferences")
public class UserPreferencesEntity {
    @Id
    @Column(name = "user_id", length = 36)
    private String userId;

    @Column(name = "roles_json", columnDefinition = "json", nullable = false)
    private String rolesJson = "[]";

    @Column(nullable = false)
    private String seniority = "Mid-Senior";

    @Column(name = "skills_json", columnDefinition = "json", nullable = false)
    private String skillsJson = "[]";

    @Column(name = "locations_json", columnDefinition = "json", nullable = false)
    private String locationsJson = "[]";

    @Column(name = "salary_min", nullable = false)
    private int salaryMin = 0;

    @Column(name = "exp_years", nullable = false)
    private int expYears = 3;

    @Column(name = "notice_period", nullable = false)
    private String noticePeriod = "30 days";

    @Column(name = "company_types_json", columnDefinition = "json", nullable = false)
    private String companyTypesJson = "[]";

    @Column(name = "work_mode", nullable = false)
    private String workMode = "any";

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getRolesJson() { return rolesJson; }
    public void setRolesJson(String rolesJson) { this.rolesJson = rolesJson; }
    public String getSeniority() { return seniority; }
    public void setSeniority(String seniority) { this.seniority = seniority; }
    public String getSkillsJson() { return skillsJson; }
    public void setSkillsJson(String skillsJson) { this.skillsJson = skillsJson; }
    public String getLocationsJson() { return locationsJson; }
    public void setLocationsJson(String locationsJson) { this.locationsJson = locationsJson; }
    public int getSalaryMin() { return salaryMin; }
    public void setSalaryMin(int salaryMin) { this.salaryMin = salaryMin; }
    public int getExpYears() { return expYears; }
    public void setExpYears(int expYears) { this.expYears = expYears; }
    public String getNoticePeriod() { return noticePeriod; }
    public void setNoticePeriod(String noticePeriod) { this.noticePeriod = noticePeriod; }
    public String getCompanyTypesJson() { return companyTypesJson; }
    public void setCompanyTypesJson(String companyTypesJson) { this.companyTypesJson = companyTypesJson; }
    public String getWorkMode() { return workMode; }
    public void setWorkMode(String workMode) { this.workMode = workMode; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
