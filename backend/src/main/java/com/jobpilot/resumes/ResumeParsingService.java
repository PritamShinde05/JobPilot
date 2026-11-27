package com.jobpilot.resumes;

import com.jobpilot.exception.ApiException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.apache.tika.Tika;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

@Service
public class ResumeParsingService {

    private final Tika tika = new Tika();

    public String extractText(MultipartFile file) throws IOException {
        if (file.isEmpty() || file.getSize() > 5 * 1024 * 1024) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FILE_SIZE", "Resume must be under 5 MB.", "file");
        }
        byte[] bytes = file.getBytes();
        String detectedMime = tika.detect(bytes, file.getOriginalFilename());

        if (detectedMime != null && detectedMime.contains("pdf")) {
            try (PDDocument doc = Loader.loadPDF(bytes)) {
                return new PDFTextStripper().getText(doc).trim();
            }
        }
        if (detectedMime != null && (detectedMime.contains("wordprocessingml") || detectedMime.contains("zip"))) {
            try (XWPFDocument docx = new XWPFDocument(new ByteArrayInputStream(bytes));
                 XWPFWordExtractor extractor = new XWPFWordExtractor(docx)) {
                return extractor.getText().trim();
            }
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILE", "Upload a valid .pdf or .docx resume.", "file");
    }

    public byte[] renderSelectableTextPdf(String name, String contactLine, String summary, List<String> lines) throws IOException {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD), 16);
                cs.newLineAtOffset(50, 740);
                cs.showText(name);
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 10);
                cs.newLineAtOffset(0, -18);
                cs.showText(contactLine);
                cs.newLineAtOffset(0, -24);
                cs.showText(summary.length() > 110 ? summary.substring(0, 110) : summary);
                for (String line : lines) {
                    cs.newLineAtOffset(0, -16);
                    cs.showText(line.length() > 110 ? line.substring(0, 110) : line);
                }
                cs.endText();
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    public byte[] renderDocx(String name, String contactLine, String summary, List<String> lines) throws IOException {
        try (XWPFDocument doc = new XWPFDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            XWPFParagraph header = doc.createParagraph();
            XWPFRun hRun = header.createRun();
            hRun.setBold(true);
            hRun.setFontSize(16);
            hRun.setText(name);

            XWPFParagraph contact = doc.createParagraph();
            contact.createRun().setText(contactLine);

            XWPFParagraph sum = doc.createParagraph();
            sum.createRun().setText(summary);

            for (String line : lines) {
                XWPFParagraph p = doc.createParagraph();
                p.createRun().setText(line);
            }
            doc.write(out);
            return out.toByteArray();
        }
    }
}
