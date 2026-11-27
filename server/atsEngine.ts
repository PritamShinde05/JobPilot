export interface ResumeContact {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin?: string;
  github?: string;
  website?: string;
}

export interface ResumeExperienceItem {
  id: string;
  company: string;
  title: string;
  location?: string;
  startDate: string;
  endDate: string;
  bullets: string[];
  uncertainFields?: string[];
}

export interface ResumeProjectItem {
  id: string;
  name: string;
  description: string;
  technologies: string[];
  bullets: string[];
}

export interface ResumeEducationItem {
  id: string;
  institution: string;
  degree: string;
  field?: string;
  startDate?: string;
  endDate: string;
  uncertainFields?: string[];
}

export interface StructuredResume {
  contact: ResumeContact;
  summary: string;
  experience: ResumeExperienceItem[];
  projects: ResumeProjectItem[];
  education: ResumeEducationItem[];
  skills: string[];
  certifications: string[];
  warnings?: Array<{ field: string; message: string }>;
}

export interface JobForScoring {
  title: string;
  descriptionText: string;
  requiredSkills: string[];
  preferredSkills: string[];
  allSkills: string[];
  expMin?: number | null;
  expMax?: number | null;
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

export interface AtsEvaluation {
  totalScore: number;
  isEstimate: true;
  label: string;
  breakdown: AtsBreakdown;
  foundKeywords: KeywordMatchItem[];
  missingKeywords: KeywordMatchItem[];
  blockers: string[];
}

// Comprehensive skill dictionary + synonym map
export const SKILL_SYNONYMS: Record<string, string[]> = {
  'javascript': ['js', 'ecmascript', 'es6', 'es2022'],
  'typescript': ['ts'],
  'kubernetes': ['k8s', 'kube'],
  'docker': ['containers', 'containerization'],
  'postgresql': ['postgres', 'psql', 'pg'],
  'mysql': ['mariadb', 'sql'],
  'spring boot': ['spring', 'springboot', 'spring framework'],
  'java': ['jdk', 'j2ee', 'jvm'],
  'python': ['py', 'python3'],
  'react': ['reactjs', 'react.js'],
  'node.js': ['nodejs', 'node'],
  'next.js': ['nextjs'],
  'amazon web services': ['aws', 'ec2', 's3', 'lambda', 'rds', 'ecs', 'eks'],
  'google cloud': ['gcp', 'gke', 'cloud run', 'bigquery'],
  'azure': ['microsoft azure', 'aks'],
  'ci/cd': ['github actions', 'jenkins', 'gitlab ci', 'circleci', 'continuous integration', 'continuous deployment'],
  'microservices': ['distributed systems', 'service-oriented', 'rest api', 'grpc'],
  'redis': ['in-memory cache', 'caching'],
  'kafka': ['apache kafka', 'event streaming', 'message queue'],
  'graphql': ['gql', 'apollo'],
  'tailwind css': ['tailwindcss', 'tailwind'],
  'terraform': ['iac', 'infrastructure as code'],
  'git': ['github', 'gitlab', 'version control'],
  'machine learning': ['ml', 'deep learning', 'scikit-learn', 'pytorch', 'tensorflow'],
  'data structures': ['algorithms', 'dsa'],
  'agile': ['scrum', 'kanban'],
  'observability': ['prometheus', 'grafana', 'datadog', 'sentry', 'opentelemetry'],
  'linux': ['unix', 'bash', 'shell'],
};

const KNOWN_SKILLS = [
  'Java', 'Spring Boot', 'TypeScript', 'JavaScript', 'React', 'Node.js', 'Python', 'Go', 'Rust', 'C++', 'C#',
  'MySQL', 'PostgreSQL', 'MongoDB', 'Redis', 'Elasticsearch', 'SQLite', 'DynamoDB',
  'Docker', 'Kubernetes', 'Terraform', 'AWS', 'Google Cloud', 'Azure', 'CI/CD', 'Git',
  'Kafka', 'RabbitMQ', 'Microservices', 'REST API', 'GraphQL', 'gRPC',
  'HTML', 'CSS', 'Tailwind CSS', 'Next.js', 'Express', 'Hibernate', 'JPA', 'Maven', 'Gradle',
  'JUnit', 'Playwright', 'Cypress', 'Jest', 'Linux', 'Observability', 'Prometheus', 'Grafana',
  'Machine Learning', 'PyTorch', 'TensorFlow', 'LLM', 'Agile', 'OAuth', 'JWT', 'Spring Security',
];

export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9+.#/\s-]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function extractSkillsFromText(text: string): string[] {
  const norm = ` ${normalizeText(text)} `;
  const found = new Set<string>();

  for (const skill of KNOWN_SKILLS) {
    const lower = skill.toLowerCase();
    const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(norm)) {
      found.add(skill);
      continue;
    }
    const synonyms = SKILL_SYNONYMS[lower] || [];
    for (const syn of synonyms) {
      const synEsc = syn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const synRegex = new RegExp(`(^|[^a-z0-9])${synEsc}([^a-z0-9]|$)`, 'i');
      if (synRegex.test(norm)) {
        found.add(skill);
        break;
      }
    }
  }
  return Array.from(found);
}

export function resumeToPlainText(resume: StructuredResume): string {
  const parts: string[] = [];
  parts.push(resume.contact.name, resume.contact.email, resume.contact.phone, resume.contact.location);
  if (resume.summary) parts.push(resume.summary);
  if (resume.skills?.length) parts.push(resume.skills.join(' '));
  for (const exp of resume.experience || []) {
    parts.push(exp.title, exp.company, exp.startDate, exp.endDate, ...(exp.bullets || []));
  }
  for (const proj of resume.projects || []) {
    parts.push(proj.name, proj.description, ...(proj.technologies || []), ...(proj.bullets || []));
  }
  for (const edu of resume.education || []) {
    parts.push(edu.degree, edu.field || '', edu.institution, edu.endDate);
  }
  if (resume.certifications?.length) parts.push(resume.certifications.join(' '));
  return parts.filter(Boolean).join('\n');
}

function termAppearsWithSynonyms(term: string, normResume: string): { matched: boolean; implied: boolean; evidence?: string } {
  const lower = term.toLowerCase().trim();
  if (!lower) return { matched: false, implied: false };

  const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const directRe = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
  if (directRe.test(` ${normResume} `)) {
    return { matched: true, implied: false, evidence: `Direct match for "${term}"` };
  }

  // Check synonyms
  const syns = SKILL_SYNONYMS[lower] || [];
  for (const syn of syns) {
    const synEsc = syn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${synEsc}([^a-z0-9]|$)`, 'i').test(` ${normResume} `)) {
      return { matched: true, implied: false, evidence: `Synonym match via "${syn}"` };
    }
  }

  // Reverse synonym lookup (if JD wrote "k8s" and resume has "kubernetes")
  for (const [canonical, synList] of Object.entries(SKILL_SYNONYMS)) {
    if (synList.includes(lower)) {
      const canEsc = canonical.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^a-z0-9])${canEsc}([^a-z0-9]|$)`, 'i').test(` ${normResume} `)) {
        return { matched: true, implied: false, evidence: `Synonym match via "${canonical}"` };
      }
    }
  }

  // Implied skill heuristics (when resume clearly demonstrates the underlying work without the exact buzzword)
  const impliedRules: Record<string, string[]> = {
    'ci/cd': ['pipeline', 'automated deployment', 'build automation', 'release engineering'],
    'microservices': ['distributed', 'service architecture', 'rest api', 'backend services', 'event-driven'],
    'observability': ['monitoring', 'logging', 'metrics', 'alerting', 'tracing'],
    'agile': ['sprint', 'scrum', 'standup', 'cross-functional'],
    'cloud': ['aws', 'gcp', 'azure', 'serverless', 's3', 'ec2'],
    'rest api': ['http', 'endpoints', 'json api', 'backend api', 'express', 'spring web'],
    'spring boot': ['java', 'hibernate', 'jpa', 'maven'],
    'docker': ['container', 'kubernetes', 'compose'],
    'kubernetes': ['helm', 'eks', 'gke', 'container orchestration'],
    'sql': ['mysql', 'postgresql', 'sqlite', 'database queries', 'relational database'],
    'testing': ['unit tests', 'integration tests', 'junit', 'jest', 'playwright', 'qa'],
  };

  const clues = impliedRules[lower] || [];
  for (const clue of clues) {
    if (normResume.includes(clue)) {
      return { matched: false, implied: true, evidence: `Implied by "${clue}" in your resume` };
    }
  }
  if (lower === 'ci/cd' && /\bautomated\b.{0,35}\bdeployments?\b/i.test(normResume)) {
    return { matched: false, implied: true, evidence: 'Implied by automated deployment experience in your resume' };
  }

  return { matched: false, implied: false };
}

function extractImportantJdTerms(job: JobForScoring): string[] {
  const combined = new Set<string>();
  for (const s of [...(job.requiredSkills || []), ...(job.preferredSkills || []), ...(job.allSkills || [])]) {
    if (s.trim()) combined.add(s.trim());
  }

  // Also extract domain keywords from JD text
  const domainTerms = [
    'architecture', 'scalability', 'performance', 'security', 'testing', 'deployment',
    'API', 'database', 'backend', 'frontend', 'full-stack', 'distributed systems',
    'mentorship', 'code review', 'system design', 'automation', 'cloud', 'monitoring',
  ];
  const lowerDesc = job.descriptionText.toLowerCase();
  for (const dt of domainTerms) {
    if (lowerDesc.includes(dt.toLowerCase())) {
      combined.add(dt);
    }
  }

  if (combined.size === 0) {
    for (const s of extractSkillsFromText(job.descriptionText)) {
      combined.add(s);
    }
  }

  return Array.from(combined).slice(0, 30);
}

function estimateResumeYears(resume: StructuredResume): number {
  let totalMonths = 0;
  const nowYear = new Date().getFullYear();
  for (const exp of resume.experience || []) {
    const startMatch = exp.startDate?.match(/(19|20)\d{2}/);
    const endMatch = /present|current|now/i.test(exp.endDate || '')
      ? [String(nowYear)]
      : exp.endDate?.match(/(19|20)\d{2}/);
    if (startMatch && endMatch) {
      const s = parseInt(startMatch[0], 10);
      const e = parseInt(endMatch[0], 10);
      if (e >= s && e - s <= 40) {
        totalMonths += Math.max(6, (e - s) * 12);
      }
    }
  }
  return Math.round((totalMonths / 12) * 10) / 10;
}

/**
 * Deterministic ATS scoring engine implementing the PRD formula:
 * - Keyword coverage: 40%
 * - Required skills: 25% (repeated JD skills weighted double)
 * - Title & seniority fit: 20%
 * - Resume structure: 15%
 */
export function evaluateAtsScore(resume: StructuredResume, job: JobForScoring): AtsEvaluation {
  const resumeText = resumeToPlainText(resume);
  const normResume = normalizeText(resumeText);
  const normDesc = normalizeText(job.descriptionText);

  const importantTerms = extractImportantJdTerms(job);
  const reqSet = new Set((job.requiredSkills || []).map((s) => s.toLowerCase()));
  const prefSet = new Set((job.preferredSkills || []).map((s) => s.toLowerCase()));

  const foundKeywords: KeywordMatchItem[] = [];
  const missingKeywords: KeywordMatchItem[] = [];

  for (const term of importantTerms) {
    const lower = term.toLowerCase();
    const category: KeywordMatchItem['category'] = reqSet.has(lower)
      ? 'required'
      : prefSet.has(lower)
      ? 'preferred'
      : 'domain';

    const check = termAppearsWithSynonyms(term, normResume);
    if (check.matched) {
      foundKeywords.push({ term, status: 'present', category, evidence: check.evidence });
    } else if (check.implied) {
      missingKeywords.push({ term, status: 'implied', category, evidence: check.evidence });
    } else {
      missingKeywords.push({ term, status: 'gap', category });
    }
  }

  // 1. Keyword coverage (40%)
  const keywordCoverage =
    importantTerms.length > 0
      ? Math.round((foundKeywords.length / importantTerms.length) * 100)
      : 75;

  // 2. Required skills (25%), weighted double for skills repeated in JD
  const reqList = job.requiredSkills?.length
    ? job.requiredSkills
    : extractSkillsFromText(job.descriptionText).slice(0, 8);

  let reqWeightTotal = 0;
  let reqWeightMatched = 0;
  const missingRequired: string[] = [];

  for (const skill of reqList) {
    const lower = skill.toLowerCase();
    const esc = lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const occurrences = (normDesc.match(new RegExp(`\\b${esc}\\b`, 'g')) || []).length;
    const weight = occurrences >= 2 ? 2 : 1;
    reqWeightTotal += weight;

    const check = termAppearsWithSynonyms(skill, normResume);
    if (check.matched) {
      reqWeightMatched += weight;
    } else {
      missingRequired.push(skill);
    }
  }

  const requiredSkillsScore =
    reqWeightTotal > 0 ? Math.round((reqWeightMatched / reqWeightTotal) * 100) : 80;

  // 3. Title and seniority fit (20%)
  const jobTitleTokens = normalizeText(job.title)
    .split(' ')
    .filter((w) => w.length > 2 && !['and', 'the', 'for', 'with'].includes(w));
  const recentTitles = (resume.experience || []).map((e) => normalizeText(e.title)).join(' ');
  const summaryNorm = normalizeText(resume.summary || '');
  let titleMatchedTokens = 0;
  for (const tok of jobTitleTokens) {
    if (recentTitles.includes(tok) || summaryNorm.includes(tok)) {
      titleMatchedTokens++;
    }
  }
  const titleRatio = jobTitleTokens.length > 0 ? titleMatchedTokens / jobTitleTokens.length : 0.7;
  let seniorityFit = 1.0;
  const resumeYears = estimateResumeYears(resume);
  if (typeof job.expMin === 'number' && job.expMin > 0) {
    if (resumeYears >= job.expMin) {
      seniorityFit = 1.0;
    } else if (resumeYears >= job.expMin - 1.5) {
      seniorityFit = 0.8;
    } else {
      seniorityFit = 0.55;
    }
  }
  const titleAndSeniorityFit = Math.min(100, Math.round((titleRatio * 0.65 + seniorityFit * 0.35) * 100));

  // 4. Resume structure (15%)
  let structureChecks = 0;
  const structureReasons: string[] = [];
  if (resume.contact?.name && resume.contact?.email) structureChecks += 25;
  else structureReasons.push('Add complete contact name and email');

  if ((resume.summary || '').trim().length >= 40) structureChecks += 20;
  else structureReasons.push('Add a concise 2-3 line professional summary');

  if ((resume.experience || []).length > 0 && resume.experience.every((e) => e.startDate && e.endDate && e.bullets?.length > 0)) {
    structureChecks += 25;
  } else {
    structureReasons.push('Ensure all experience entries include dates and bullet points');
  }

  if ((resume.skills || []).length >= 4) structureChecks += 15;
  else structureReasons.push('List at least 4 core technical skills');

  if ((resume.education || []).length > 0) structureChecks += 15;
  else structureReasons.push('Include education details');

  const resumeStructure = Math.min(100, structureChecks);

  const totalScore = Math.round(
    0.4 * keywordCoverage +
      0.25 * requiredSkillsScore +
      0.2 * titleAndSeniorityFit +
      0.15 * resumeStructure
  );

  const reasons: string[] = [];
  const blockers: string[] = [];

  for (const mr of missingRequired.slice(0, 5)) {
    const item = missingKeywords.find((m) => m.term.toLowerCase() === mr.toLowerCase());
    if (item?.status === 'gap') {
      blockers.push(`Required skill missing: ${mr} (no evidence in master resume)`);
    } else {
      reasons.push(`"${mr}" is implied by your experience — phrasing can align closer to the JD`);
    }
  }
  if (titleAndSeniorityFit < 75) {
    reasons.push(`Title alignment with "${job.title}" can be clarified in your summary if truthful`);
  }
  reasons.push(...structureReasons);

  return {
    totalScore,
    isEstimate: true,
    label: "JobPilot Estimate (not an official employer ATS score)",
    breakdown: {
      keywordCoverage,
      requiredSkills: requiredSkillsScore,
      titleAndSeniorityFit,
      resumeStructure,
      weights: {
        keywordCoverage: 0.4,
        requiredSkills: 0.25,
        titleAndSeniorityFit: 0.2,
        resumeStructure: 0.15,
      },
      reasons,
    },
    foundKeywords,
    missingKeywords,
    blockers,
  };
}

export function extractNumericClaims(text: string): string[] {
  const claims = new Set<string>();
  const matches = text.match(/(\$?\d+(?:[.,]\d+)*%|\$\d+(?:[.,]\d+)*[kmbKMB]?\+?|\b\d+(?:\.\d+)?x\b|\b\d{1,3}(?:,\d{3})+\+?|\b\d+[kmbKMB]\+?\b|\b\d+\+)/g) || [];
  for (const m of matches) {
    const clean = m.toLowerCase().trim();
    // Ignore plain 4-digit calendar years
    if (/^(19|20)\d{2}$/.test(clean)) continue;
    claims.add(clean);
  }
  return Array.from(claims);
}

/**
 * Code-level anti-hallucination validator per PRD Section 12:
 * - Employers, job titles, dates, degrees, and projects must match master resume.
 * - Any skill/term labeled "gap" or invented numerical achievement that the AI tried to introduce is stripped/flagged.
 */
export function validateOptimizedDraftAgainstMaster(
  master: StructuredResume,
  draft: StructuredResume,
  gapTerms: string[],
  allowedTruthfulNote?: string
): { sanitized: StructuredResume; removedHallucinations: string[] } {
  const removedHallucinations: string[] = [];
  const sanitized: StructuredResume = JSON.parse(JSON.stringify(draft));

  // Enforce immutable contact, employers, titles, dates, degrees, projects, certifications
  sanitized.contact = { ...master.contact };

  sanitized.experience = master.experience.map((mExp, idx) => {
    const dExp = draft.experience?.[idx];
    return {
      ...mExp,
      // Keep employer, title, location, startDate, endDate strictly anchored to master
      bullets: dExp?.bullets?.length ? dExp.bullets : mExp.bullets,
    };
  });

  sanitized.projects = (master.projects || []).map((mProj) => ({ ...mProj }));
  sanitized.education = master.education.map((mEdu) => ({ ...mEdu }));
  sanitized.certifications = [...(master.certifications || [])];

  // Check for invented numerical achievements not present in master resume (or user's explicit truthful note)
  const allowedSourceText = `${resumeToPlainText(master)}\n${allowedTruthfulNote || ''}`;
  const allowedNumbers = new Set(extractNumericClaims(allowedSourceText));

  for (const numClaim of extractNumericClaims(sanitized.summary || '')) {
    if (!allowedNumbers.has(numClaim)) {
      sanitized.summary = master.summary;
      removedHallucinations.push(`Reverted Summary because unverified metric "${numClaim}" was not in master resume`);
      break;
    }
  }

  sanitized.experience = sanitized.experience.map((exp, expIdx) => {
    const mExp = master.experience[expIdx];
    const cleanedBullets = exp.bullets.map((b, bIdx) => {
      const bulletNums = extractNumericClaims(b);
      const unverified = bulletNums.find((n) => !allowedNumbers.has(n));
      if (unverified) {
        removedHallucinations.push(`Reverted bullet in ${exp.company} that introduced unverified metric "${unverified}"`);
        return mExp.bullets[bIdx] || mExp.bullets[0] || '';
      }
      return b;
    }).filter(Boolean);
    return { ...exp, bullets: cleanedBullets };
  });

  // Check if any gap term was injected into summary, experience bullets, or skills
  const masterNorm = normalizeText(resumeToPlainText(master));
  const trulyMissingGaps = gapTerms.filter((g) => !termAppearsWithSynonyms(g, masterNorm).matched);

  for (const gap of trulyMissingGaps) {
    const esc = gap.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, 'i');

    // Check skills list
    if (sanitized.skills.some((s) => s.toLowerCase() === gap.toLowerCase())) {
      sanitized.skills = sanitized.skills.filter((s) => s.toLowerCase() !== gap.toLowerCase());
      removedHallucinations.push(`Removed unsupported skill "${gap}" from Skills`);
    }

    // Check summary
    if (re.test(` ${sanitized.summary} `)) {
      sanitized.summary = master.summary;
      removedHallucinations.push(`Reverted Summary because unsupported gap skill "${gap}" was added`);
    }

    // Check experience bullets
    sanitized.experience = sanitized.experience.map((exp, expIdx) => {
      const mExp = master.experience[expIdx];
      const cleanedBullets = exp.bullets.map((b, bIdx) => {
        if (re.test(` ${b} `)) {
          removedHallucinations.push(`Reverted bullet in ${exp.company} that introduced unsupported skill "${gap}"`);
          return mExp.bullets[bIdx] || mExp.bullets[0] || '';
        }
        return b;
      }).filter(Boolean);
      return { ...exp, bullets: cleanedBullets };
    });
  }

  return { sanitized, removedHallucinations };
}

export function computeUserPreferenceMatchScore(
  job: {
    title: string;
    location: string;
    workMode: string;
    salaryMin?: number | null;
    salaryMax?: number | null;
    expMin?: number | null;
    companyType?: string;
    skills: string[];
  },
  prefs: {
    roles: string[];
    skills: string[];
    locations: string[];
    salaryMin: number;
    expYears: number;
    companyTypes: string[];
    workMode: string;
  }
): number {
  let score = 50; // Base

  // Role match (+20)
  if (prefs.roles.length > 0) {
    const titleLower = job.title.toLowerCase();
    const roleHit = prefs.roles.some((r) =>
      r.toLowerCase().split(/\s+/).some((tok) => tok.length > 2 && titleLower.includes(tok))
    );
    score += roleHit ? 20 : -5;
  } else {
    score += 10;
  }

  // Skills overlap (+20)
  if (prefs.skills.length > 0 && job.skills.length > 0) {
    const jobSkillSet = new Set(job.skills.map((s) => s.toLowerCase()));
    const matches = prefs.skills.filter((s) => jobSkillSet.has(s.toLowerCase())).length;
    score += Math.min(20, Math.round((matches / Math.min(prefs.skills.length, 5)) * 20));
  } else {
    score += 8;
  }

  // Work mode & location (+5)
  if (prefs.workMode === 'any' || prefs.workMode === job.workMode || job.workMode === 'remote') {
    score += 5;
  }

  // Salary floor (+5)
  if (prefs.salaryMin > 0 && job.salaryMax) {
    score += job.salaryMax >= prefs.salaryMin ? 5 : -10;
  } else {
    score += 5;
  }

  return Math.max(10, Math.min(99, score));
}
