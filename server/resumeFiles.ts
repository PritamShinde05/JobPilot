import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mammoth from 'mammoth';
import PDFDocument from 'pdfkit';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from 'docx';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { StructuredResume } from './atsEngine.ts';

export const RESUMES_DIR = path.resolve(process.cwd(), 'storage', 'resumes');
export const EXPORTS_DIR = path.resolve(process.cwd(), 'storage', 'exports');

for (const dir of [RESUMES_DIR, EXPORTS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function resolveConfinedPath(baseDir: string, fileKey: string): string {
  const safeName = path.basename(fileKey);
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

export function validateMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length < 4) return false;
  if (ext === '.pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (ext === '.docx') {
    // ZIP container PK\x03\x04
    return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  }
  return false;
}

export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  const uint8 = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data: uint8,
    verbosity: 0,
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
  } as any);
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items.map((item: any) => ('str' in item ? item.str : '')).filter(Boolean);
    pageTexts.push(strings.join(' '));
  }
  return pageTexts.join('\n').trim();
}

export async function extractTextFromDocxBuffer(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return (result.value || '').trim();
}

export async function extractTextFromUploadedResume(buffer: Buffer, ext: string): Promise<string> {
  if (ext === '.pdf') return extractTextFromPdfBuffer(buffer);
  if (ext === '.docx') return extractTextFromDocxBuffer(buffer);
  throw new Error('Unsupported file type. Upload a .pdf or .docx file.');
}

/**
 * Rule-based backup parser for when Gemini is not yet configured or user uploads plain text.
 */
export function heuristicParseResumeText(rawText: string, fallbackName = '', fallbackEmail = ''): StructuredResume {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = rawText.match(/(\+?\d[\d\s\-()]{8,16}\d)/);
  const warnings: Array<{ field: string; message: string }> = [];

  if (!emailMatch) warnings.push({ field: 'contact.email', message: 'Email address could not be detected cleanly.' });

  const name = lines[0]?.length && lines[0].length < 60 ? lines[0] : fallbackName || 'Candidate Name';

  return {
    contact: {
      name,
      email: emailMatch ? emailMatch[0] : fallbackEmail,
      phone: phoneMatch ? phoneMatch[0] : '',
      location: '',
      linkedin: rawText.match(/https?:\/\/(www\.)?linkedin\.com\/in\/[^\s]+/i)?.[0] || '',
      github: rawText.match(/https?:\/\/(www\.)?github\.com\/[^\s]+/i)?.[0] || '',
      website: '',
    },
    summary: lines.slice(1, 5).join(' ').slice(0, 400),
    experience: [
      {
        id: crypto.randomUUID(),
        company: 'Review & Update Employer',
        title: 'Review & Update Role Title',
        location: '',
        startDate: '',
        endDate: '',
        bullets: lines.slice(5, 10),
        uncertainFields: ['startDate', 'endDate', 'company'],
      },
    ],
    projects: [],
    education: [
      {
        id: crypto.randomUUID(),
        institution: 'Review & Update University',
        degree: 'Review & Update Degree',
        endDate: '',
        uncertainFields: ['endDate'],
      },
    ],
    skills: [],
    certifications: [],
    warnings: [
      ...warnings,
      { field: 'experience', message: 'Verify extracted dates, employers, and bullet points before confirming.' },
    ],
  };
}

export type ResumeTemplate = 'single-column' | 'classic' | 'compact';

export async function generateTextPdfBuffer(resume: StructuredResume, template: ResumeTemplate): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const margin = template === 'compact' ? 36 : 48;
    const doc = new PDFDocument({ size: 'LETTER', margin });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const isClassic = template === 'classic';
    const isCompact = template === 'compact';
    const bodySize = isCompact ? 9.5 : 10.5;
    const headingSize = isCompact ? 10.5 : 11.5;

    // Header
    doc
      .font(isClassic ? 'Times-Bold' : 'Helvetica-Bold')
      .fontSize(isCompact ? 16 : 19)
      .fillColor('#0F172A')
      .text(resume.contact.name || 'Candidate Name', {
        align: isClassic ? 'center' : 'left',
      });

    const contactParts = [
      resume.contact.email,
      resume.contact.phone,
      resume.contact.location,
      resume.contact.linkedin,
      resume.contact.github,
    ].filter(Boolean);

    doc
      .font(isClassic ? 'Times-Roman' : 'Helvetica')
      .fontSize(9.5)
      .fillColor('#334155')
      .text(contactParts.join('  |  '), {
        align: isClassic ? 'center' : 'left',
      });

    doc.moveDown(0.6);

    const drawSectionHeader = (title: string) => {
      doc.moveDown(0.35);
      doc
        .font(isClassic ? 'Times-Bold' : 'Helvetica-Bold')
        .fontSize(headingSize)
        .fillColor('#0F172A')
        .text(title.toUpperCase());
      doc
        .moveTo(doc.page.margins.left, doc.y + 1)
        .lineTo(doc.page.width - doc.page.margins.right, doc.y + 1)
        .strokeColor('#CBD5E1')
        .lineWidth(0.75)
        .stroke();
      doc.moveDown(0.35);
    };

    const bodyFont = isClassic ? 'Times-Roman' : 'Helvetica';
    const boldFont = isClassic ? 'Times-Bold' : 'Helvetica-Bold';

    if (resume.summary?.trim()) {
      drawSectionHeader('Summary');
      doc.font(bodyFont).fontSize(bodySize).fillColor('#1E293B').text(resume.summary.trim(), { lineGap: 2 });
    }

    if (resume.skills?.length) {
      drawSectionHeader('Skills');
      doc.font(bodyFont).fontSize(bodySize).fillColor('#1E293B').text(resume.skills.join(' • '), { lineGap: 2 });
    }

    if (resume.experience?.length) {
      drawSectionHeader('Experience');
      for (const exp of resume.experience) {
        doc
          .font(boldFont)
          .fontSize(bodySize + 0.5)
          .fillColor('#0F172A')
          .text(`${exp.title} — ${exp.company}`, { continued: true });
        doc
          .font(bodyFont)
          .fontSize(bodySize - 0.5)
          .fillColor('#475569')
          .text(`   ${[exp.location, `${exp.startDate} – ${exp.endDate}`].filter(Boolean).join(' · ')}`, {
            align: 'right',
          });
        for (const b of exp.bullets || []) {
          if (!b.trim()) continue;
          doc
            .font(bodyFont)
            .fontSize(bodySize)
            .fillColor('#1E293B')
            .text(`•  ${b.trim()}`, { indent: 10, lineGap: 1.5 });
        }
        doc.moveDown(0.3);
      }
    }

    if (resume.projects?.length) {
      drawSectionHeader('Projects');
      for (const proj of resume.projects) {
        doc.font(boldFont).fontSize(bodySize).fillColor('#0F172A').text(proj.name);
        if (proj.description) {
          doc.font(bodyFont).fontSize(bodySize).fillColor('#1E293B').text(proj.description, { indent: 10 });
        }
        for (const b of proj.bullets || []) {
          doc.font(bodyFont).fontSize(bodySize).fillColor('#1E293B').text(`•  ${b}`, { indent: 10 });
        }
        doc.moveDown(0.2);
      }
    }

    if (resume.education?.length) {
      drawSectionHeader('Education');
      for (const ed of resume.education) {
        doc
          .font(boldFont)
          .fontSize(bodySize)
          .fillColor('#0F172A')
          .text(`${ed.degree}${ed.field ? ` in ${ed.field}` : ''} — ${ed.institution}`, { continued: true });
        doc.font(bodyFont).fontSize(bodySize - 0.5).fillColor('#475569').text(`  ${ed.endDate}`, { align: 'right' });
      }
    }

    if (resume.certifications?.length) {
      drawSectionHeader('Certifications');
      doc.font(bodyFont).fontSize(bodySize).fillColor('#1E293B').text(resume.certifications.join(' • '));
    }

    doc.end();
  });
}

export async function generateDocxBuffer(resume: StructuredResume, template: ResumeTemplate): Promise<Buffer> {
  const isClassic = template === 'classic';
  const font = isClassic ? 'Georgia' : 'Calibri';

  const children: Paragraph[] = [
    new Paragraph({
      alignment: isClassic ? AlignmentType.CENTER : AlignmentType.LEFT,
      children: [
        new TextRun({
          text: resume.contact.name || 'Candidate Name',
          bold: true,
          size: template === 'compact' ? 30 : 34,
          font,
        }),
      ],
    }),
    new Paragraph({
      alignment: isClassic ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: [
            resume.contact.email,
            resume.contact.phone,
            resume.contact.location,
            resume.contact.linkedin,
            resume.contact.github,
          ]
            .filter(Boolean)
            .join('  |  '),
          size: 19,
          color: '475569',
          font,
        }),
      ],
    }),
  ];

  const addHeading = (label: string) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 160, after: 80 },
        children: [new TextRun({ text: label.toUpperCase(), bold: true, size: 22, font })],
      })
    );
  };

  if (resume.summary?.trim()) {
    addHeading('Summary');
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: resume.summary.trim(), size: 21, font })],
      })
    );
  }

  if (resume.skills?.length) {
    addHeading('Skills');
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: resume.skills.join(' • '), size: 21, font })],
      })
    );
  }

  if (resume.experience?.length) {
    addHeading('Experience');
    for (const exp of resume.experience) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 40 },
          children: [
            new TextRun({ text: `${exp.title} — ${exp.company}`, bold: true, size: 22, font }),
            new TextRun({
              text: `   (${[exp.location, `${exp.startDate} – ${exp.endDate}`].filter(Boolean).join(' · ')})`,
              size: 19,
              color: '475569',
              font,
            }),
          ],
        })
      );
      for (const b of exp.bullets || []) {
        if (!b.trim()) continue;
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun({ text: b.trim(), size: 21, font })],
          })
        );
      }
    }
  }

  if (resume.projects?.length) {
    addHeading('Projects');
    for (const proj of resume.projects) {
      children.push(
        new Paragraph({
          spacing: { before: 60 },
          children: [new TextRun({ text: proj.name, bold: true, size: 21, font })],
        })
      );
      if (proj.description) {
        children.push(new Paragraph({ children: [new TextRun({ text: proj.description, size: 21, font })] }));
      }
      for (const b of proj.bullets || []) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun({ text: b, size: 21, font })],
          })
        );
      }
    }
  }

  if (resume.education?.length) {
    addHeading('Education');
    for (const ed of resume.education) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${ed.degree}${ed.field ? ` in ${ed.field}` : ''} — ${ed.institution} (${ed.endDate})`,
              size: 21,
              font,
            }),
          ],
        })
      );
    }
  }

  if (resume.certifications?.length) {
    addHeading('Certifications');
    children.push(
      new Paragraph({
        children: [new TextRun({ text: resume.certifications.join(' • '), size: 21, font })],
      })
    );
  }

  const doc = new Document({ sections: [{ children }] });
  return Buffer.from(await Packer.toBuffer(doc));
}

/**
 * PRD Screen 10 Export Verification:
 * Runs a final parse of the generated PDF or DOCX and warns if any section fails to read back.
 */
export async function verifyExportReadback(
  buffer: Buffer,
  format: 'pdf' | 'docx',
  resume: StructuredResume
): Promise<{ verified: boolean; warnings: string[] }> {
  const warnings: string[] = [];
  let extracted = '';
  try {
    extracted = format === 'pdf' ? await extractTextFromPdfBuffer(buffer) : await extractTextFromDocxBuffer(buffer);
  } catch (err: any) {
    return { verified: false, warnings: [`Readback parser failed: ${err?.message || 'unknown error'}`] };
  }

  const lower = extracted.toLowerCase();
  if (resume.contact.name && !lower.includes(resume.contact.name.toLowerCase().split(' ')[0])) {
    warnings.push('Candidate name did not read back cleanly from exported file.');
  }
  if (resume.experience?.length && !lower.includes('experience')) {
    warnings.push('Experience section heading failed readback check.');
  }
  if (resume.skills?.length && !lower.includes('skills')) {
    warnings.push('Skills section heading failed readback check.');
  }
  if (resume.education?.length && !lower.includes('education')) {
    warnings.push('Education section heading failed readback check.');
  }

  return { verified: warnings.length === 0, warnings };
}
