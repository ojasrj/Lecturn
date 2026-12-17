import { describe, expect, it } from "vitest";
import { EXPORT_TO_PDF_HELP, KEYNOTE_HELP, slideFileProblem } from "@/lib/conversions/messages";
import { pageScale } from "@/lib/editor/render-pdf";
import { slideText } from "@/lib/slides/text";
import { kindOfOriginalPath, originalPath } from "@/lib/conversions/paths";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const DECK = "22222222-2222-4222-8222-222222222222";
const UPLOAD = "33333333-3333-4333-8333-333333333333";
const MB = 1024 * 1024;

describe("slideFileProblem", () => {
  it("accepts PDFs, whatever the case of the extension", () => {
    for (const name of ["a.pdf", "Lecture 3.PDF"]) {
      expect(slideFileProblem(name, MB), name).toBeNull();
    }
  });

  it("asks for a PDF export of presentations", () => {
    for (const name of ["Lecture 3.PPTX", "old.ppt", "open.odp"]) {
      expect(slideFileProblem(name, MB), name).toEqual({
        code: "export_to_pdf",
        message: EXPORT_TO_PDF_HELP,
      });
    }
  });

  it("tells Keynote users what to do instead", () => {
    expect(slideFileProblem("talk.key", MB)).toEqual({
      code: "keynote_not_supported",
      message: KEYNOTE_HELP,
    });
    expect(KEYNOTE_HELP).toContain("PDF");
  });

  it("rejects other kinds, empty files and files over the limit", () => {
    expect(slideFileProblem("notes.docx", MB)?.code).toBe("unsupported_file");
    expect(slideFileProblem("slides.pdf.exe", MB)?.code).toBe("unsupported_file");
    expect(slideFileProblem("a.pdf", 0)?.code).toBe("empty_file");
    expect(slideFileProblem("a.pdf", 60 * MB)).toBeNull();
    expect(slideFileProblem("a.pdf", 60 * MB + 1)?.code).toBe("file_too_large");
    expect(slideFileProblem("a.pdf", 11 * MB, 10)?.message).toBe("Files can be up to 10 MB.");
  });
});

describe("original upload paths", () => {
  it("round trips a path the server made", () => {
    const path = originalPath(WORKSPACE, DECK, UPLOAD, "pptx");
    expect(path).toBe(`${WORKSPACE}/${DECK}/uploads/${UPLOAD}.pptx`);
    expect(kindOfOriginalPath(path, WORKSPACE, DECK)).toBe("pptx");
  });

  it("refuses any other path", () => {
    const good = originalPath(WORKSPACE, DECK, UPLOAD, "pdf");
    const other = "44444444-4444-4444-8444-444444444444";
    for (const path of [
      good.replace(WORKSPACE, other),
      good.replace(DECK, other),
      good.replace("/uploads/", "/"),
      good.replace(".pdf", ".exe"),
      good.replace(".pdf", ""),
      `${good}/../x.pdf`,
      `../${good}`,
      `${good}\n`,
      ` ${good}`,
      good.toUpperCase(),
      `${WORKSPACE}/${DECK}/uploads/../../${DECK}/uploads/${UPLOAD}.pdf`,
      "",
    ]) {
      expect(kindOfOriginalPath(path, WORKSPACE, DECK), JSON.stringify(path)).toBeNull();
    }
  });
});

describe("pageScale", () => {
  it("makes a page 1920 pixels wide", () => {
    expect(960 * pageScale(960, 540)).toBe(1920);
    expect(595 * pageScale(595, 842)).toBeCloseTo(1920);
  });

  it("caps very tall pages at 4000 pixels high", () => {
    expect(10_000 * pageScale(500, 10_000)).toBeCloseTo(4000);
  });

  it("does not divide by zero", () => {
    expect(pageScale(0, 100)).toBe(1);
  });
});

describe("slideText", () => {
  it("collapses whitespace to one line", () => {
    expect(slideText("  Cell\n\nstructure \t Alpha ")).toBe("Cell structure Alpha");
  });

  it("stays within the alt text limit", () => {
    expect(slideText("a ".repeat(30_000)).length).toBeLessThanOrEqual(20_000);
  });
});
