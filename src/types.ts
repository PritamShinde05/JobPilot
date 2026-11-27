export interface User {
  id: string;
  email: string;
  name: string;
  onboardingDone: boolean;
}

export interface UserPreferences {
  roles: string[];
  seniority: string;
  skills: string[];
  locations: string[];
  salaryMin: number;
  expYears: number;
  noticePeriod: string;
  companyTypes: string[];
  workMode: string;
}

export interface AiSettings {
  tone: 'concise' | 'standard' | 'detailed';
  resumeLength: '1_page' | '2_page';
  atsTarget: number;
  neverAddMissingSkill: boolean;
}

export interface NotificationSettings {
  inApp: boolean;
  email: boolean;
  dailyDigestHour: number;
}

export interface StructuredResume {
  contact: {
    name: string;
    email: string;
    phone: string;
    location: string;
    linkedin?: string;
    github?: string;
    website?: string;
  };
  summary: string;
  experience: Array<{
    id: string;
    company: string;
    title: string;
    location?: string;
    startDate: string;
    endDate: string;
    bullets: string[];
    uncertainFields?: string[];
  }>;
  projects: Array<{
    id: string;
    name: string;
    description: string;
    technologies: string[];
    bullets: string[];
  }>;
  education: Array<{
    id: string;
    institution: string;
    degree: string;
    field?: string;
    startDate?: string;
    endDate: string;
    uncertainFields?: string[];
  }>;
  skills: string[];
  certifications: string[];
  warnings?: Array<{ field: string; message: string }>;
}

export interface JobSourceItem {
  source_name: string;
  source_job_id: string;
  url: string;
  seen_at: string;
}

export interface Job {
  id: string;
  companyId: string | null;
  companyName: string;
  companyType: string;
  title: string;
  location: string;
  city: string | null;
  state: string | null;
  country: string | null;
  workMode: 'remote' | 'hybrid' | 'onsite';
  salaryMin: number | null;
  salaryMax: number | null;
  expMin: number | null;
  expMax: number | null;
  education: string | null;
  descriptionText: string;
  aiSummary: string | null;
  skills: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  postedAt: string;
  firstSeenAt: string;
  lastSeenAt: string;
  status: 'active' | 'closed' | 'review_duplicate';
  matchScore: number;
  sources: JobSourceItem[];
  userState: { state: string; collection_id: string | null; note: string } | null;
  optimization: { id: string; status: string; score_after: number } | null;
  application: { id: string; status: string } | null;
}

export interface AtsBreakdown {
  keywordCoverage: number;
  requiredSkills: number;
  titleAndSeniorityFit: number;
  resumeStructure: number;
  weights: {
    keywordCoverage: number;
    requiredSkills: number;
    titleAndSeniorityFit: number;
    resumeStructure: number;
  };
  reasons: string[];
}

export interface KeywordMatchItem {
  term: string;
  status: 'present' | 'implied' | 'gap';
  category: 'required' | 'preferred' | 'domain';
  evidence?: string;
}

export interface OptimizationChange {
  id: string;
  section: string;
  itemPath: string;
  beforeText: string;
  afterText: string;
  targetedTerms: string[];
  decision: 'pending' | 'accepted' | 'rejected';
}

export interface ResumeRecord {
  id: string;
  kind: 'master' | 'optimized';
  parentId: string | null;
  jobId: string | null;
  jobTitle?: string | null;
  companyName?: string | null;
  name: string;
  originalFilename: string | null;
  mimeType: string | null;
  content: StructuredResume;
  atsScore: number | null;
  createdAt: string;
}

export interface ApplicationRecord {
  id: string;
  jobId: string;
  jobTitle: string;
  companyName: string;
  location: string;
  resumeId: string | null;
  resumeName: string | null;
  resumeAtsScore: number | null;
  status: 'Applied' | 'Screening' | 'Interview' | 'Offer' | 'Rejected' | 'Withdrawn';
  appliedAt: string;
  notes: string;
  contacts: string;
  interviewDate: string | null;
  reminderAt: string | null;
  events: Array<{
    id: string;
    from_status: string | null;
    to_status: string;
    note: string;
    at: string;
  }>;
}
