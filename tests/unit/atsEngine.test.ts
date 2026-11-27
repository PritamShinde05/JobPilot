// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  evaluateAtsScore,
  validateOptimizedDraftAgainstMaster,
  extractNumericClaims,
  type StructuredResume,
  type JobForScoring,
} from '../../server/atsEngine.ts';
import { safeParseAiJson } from '../../server/aiService.ts';

const MASTER_RESUME: StructuredResume = {
  contact: {
    name: 'Alex Rivera',
    email: 'alex.rivera@example.com',
    phone: '+1 555-0100',
    location: 'Austin, TX',
    linkedin: 'https://linkedin.com/in/alexrivera',
  },
  summary: 'Senior Backend Engineer with 6 years of experience building Java, Spring Boot, and PostgreSQL microservices.',
  experience: [
    {
      id: 'exp-1',
      company: 'Acme Cloud Corp',
      title: 'Senior Backend Engineer',
      location: 'Austin, TX',
      startDate: 'Jan 2021',
      endDate: 'Present',
      bullets: [
        'Designed Java and Spring Boot REST APIs serving 45k requests per minute with 99.9% uptime.',
        'Automated containerized service deployments on AWS and Docker, reducing release cycle time by 35%.',
      ],
    },
  ],
  projects: [
    {
      id: 'proj-1',
      name: 'QueryPulse',
      description: 'Open-source PostgreSQL latency analyzer',
      technologies: ['Java', 'PostgreSQL'],
      bullets: ['Indexed slow query telemetry into PostgreSQL.'],
    },
  ],
  education: [
    {
      id: 'edu-1',
      institution: 'University of Texas',
      degree: 'B.S. Computer Science',
      endDate: '2018',
    },
  ],
  skills: ['Java', 'Spring Boot', 'PostgreSQL', 'Docker', 'AWS', 'REST API'],
  certifications: ['AWS Certified Developer'],
};

describe('ATS Scoring Engine (PRD 40/25/20/15 formula)', () => {
  it('applies exact 40/25/20/15 weights and transparent estimate label', () => {
    const job: JobForScoring = {
      title: 'Senior Backend Engineer',
      descriptionText:
        'Seeking a Senior Backend Engineer with Java, Spring Boot, PostgreSQL, Docker, and Kubernetes experience.',
      requiredSkills: ['Java', 'Spring Boot', 'PostgreSQL'],
      preferredSkills: ['Docker', 'Kubernetes'],
      allSkills: ['Java', 'Spring Boot', 'PostgreSQL', 'Docker', 'Kubernetes'],
      expMin: 5,
    };

    const result = evaluateAtsScore(MASTER_RESUME, job);
    expect(result.isEstimate).toBe(true);
    expect(result.label).toContain('JobPilot Estimate');
    expect(result.breakdown.weights).toEqual({
      keywordCoverage: 0.4,
      requiredSkills: 0.25,
      titleAndSeniorityFit: 0.2,
      resumeStructure: 0.15,
    });

    const expectedTotal = Math.round(
      0.4 * result.breakdown.keywordCoverage +
        0.25 * result.breakdown.requiredSkills +
        0.2 * result.breakdown.titleAndSeniorityFit +
        0.15 * result.breakdown.resumeStructure
    );
    expect(result.totalScore).toBe(expectedTotal);
    expect(result.breakdown.requiredSkills).toBe(100);
    expect(result.missingKeywords.some((k) => k.term === 'Kubernetes' && k.status === 'gap')).toBe(true);
  });

  it('weights repeated required JD skills double in the 25% requiredSkills component', () => {
    const job: JobForScoring = {
      title: 'Backend Engineer',
      descriptionText: 'Java is critical. Deep Java expertise is mandatory. Familiarity with Rust is helpful.',
      requiredSkills: ['Java', 'Rust'],
      preferredSkills: [],
      allSkills: ['Java', 'Rust'],
      expMin: 3,
    };

    const res = evaluateAtsScore(MASTER_RESUME, job);
    // Java appears twice => weight 2 (matched), Rust appears once => weight 1 (missing) => 2/3 = 67%
    expect(res.breakdown.requiredSkills).toBe(67);
    expect(res.blockers.some((b) => b.includes('Rust'))).toBe(true);
  });

  it('recognizes synonyms (k8s/postgres) and implied skills (CI/CD from automated deployments)', () => {
    const resumeWithK8s: StructuredResume = {
      ...MASTER_RESUME,
      skills: ['Java', 'k8s', 'psql', 'Docker'],
    };
    const job: JobForScoring = {
      title: 'Platform Engineer',
      descriptionText: 'Requires Kubernetes, PostgreSQL, and CI/CD pipelines.',
      requiredSkills: ['Kubernetes', 'PostgreSQL'],
      preferredSkills: ['CI/CD'],
      allSkills: ['Kubernetes', 'PostgreSQL', 'CI/CD'],
    };

    const res = evaluateAtsScore(resumeWithK8s, job);
    expect(res.foundKeywords.map((k) => k.term)).toContain('Kubernetes');
    expect(res.foundKeywords.map((k) => k.term)).toContain('PostgreSQL');
    expect(res.missingKeywords.some((k) => k.term === 'CI/CD' && k.status === 'implied')).toBe(true);
  });
});

describe('Anti-Hallucination Validator', () => {
  it('strips fabricated gap skills, anchors employers/titles/dates/degrees/projects, and reverts invented numeric claims', () => {
    const hallucinatedDraft: StructuredResume = {
      ...MASTER_RESUME,
      contact: { ...MASTER_RESUME.contact, name: 'Fake Name', email: 'fake@evil.com' },
      summary: 'Staff Architect who boosted revenue by 500% and mastered Rust.',
      skills: [...MASTER_RESUME.skills, 'Rust'],
      experience: [
        {
          id: 'exp-1',
          company: 'Google', // altered employer
          title: 'Principal Architect', // altered title
          startDate: '2015', // altered date
          endDate: '2026',
          bullets: [
            'Built $10M Rust streaming pipelines.', // invented metric + gap skill
            'Automated containerized service deployments on AWS and Docker, reducing release cycle time by 35%.', // truthful
          ],
        },
      ],
      projects: [{ id: 'p2', name: 'InventedProject', description: 'Fake', technologies: ['Rust'], bullets: [] }],
      education: [{ id: 'edu-1', institution: 'MIT', degree: 'PhD', endDate: '2020' }],
    };

    const { sanitized, removedHallucinations } = validateOptimizedDraftAgainstMaster(
      MASTER_RESUME,
      hallucinatedDraft,
      ['Rust']
    );

    expect(sanitized.contact.name).toBe('Alex Rivera');
    expect(sanitized.experience[0].company).toBe('Acme Cloud Corp');
    expect(sanitized.experience[0].title).toBe('Senior Backend Engineer');
    expect(sanitized.experience[0].startDate).toBe('Jan 2021');
    expect(sanitized.education[0].institution).toBe('University of Texas');
    expect(sanitized.education[0].degree).toBe('B.S. Computer Science');
    expect(sanitized.projects[0].name).toBe('QueryPulse');
    expect(sanitized.skills).not.toContain('Rust');
    expect(sanitized.summary).toBe(MASTER_RESUME.summary);
    expect(sanitized.experience[0].bullets[0]).toBe(MASTER_RESUME.experience[0].bullets[0]);
    expect(removedHallucinations.length).toBeGreaterThanOrEqual(3);
  });

  it('extractNumericClaims ignores calendar years and detects metrics', () => {
    const claims = extractNumericClaims('In 2024, cut latency by 42% across 10k nodes saving $250k.');
    expect(claims).toContain('42%');
    expect(claims).toContain('10k');
    expect(claims).toContain('$250k');
    expect(claims).not.toContain('2024');
  });
});

describe('safeParseAiJson', () => {
  it('strips markdown fences and rejects malformed JSON cleanly', () => {
    const ok = safeParseAiJson<{ a: number }>('```json\n{"a":42}\n```', 'unit test');
    expect(ok.a).toBe(42);
    expect(() => safeParseAiJson('{invalid', 'unit test')).toThrow(/invalid JSON/i);
    expect(() => safeParseAiJson('', 'unit test')).toThrow(/empty response/i);
  });
});
