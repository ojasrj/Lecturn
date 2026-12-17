import { MAX_SLIDE_FILE_MB, isKeynoteFile, slideFileKind } from "@lectern/shared";

export const SLIDE_FILE_HELP = "Upload a PDF, or PNG, JPEG or WebP images.";

export const KEYNOTE_HELP =
  "Keynote files are not supported. In Keynote, choose File, Export To, PDF, then upload the PDF.";

// PowerPoint and OpenDocument files are converted to PDF by the presenter
// first, so that slides are made in the browser without a conversion server.
export const EXPORT_TO_PDF_HELP =
  "Save it as a PDF first, then upload the PDF. In PowerPoint, choose File, Save As (or Export), PDF. In Google Slides, choose File, Download, PDF.";

// Why a file cannot be turned into slides, or null when it can.
export function slideFileProblem(name: string, sizeBytes: number, maxMb = MAX_SLIDE_FILE_MB) {
  if (isKeynoteFile(name)) return { code: "keynote_not_supported", message: KEYNOTE_HELP };
  const kind = slideFileKind(name);
  if (kind && kind !== "pdf") return { code: "export_to_pdf", message: EXPORT_TO_PDF_HELP };
  if (!kind) return { code: "unsupported_file", message: SLIDE_FILE_HELP };
  if (sizeBytes <= 0) return { code: "empty_file", message: "That file is empty." };
  if (sizeBytes > maxMb * 1024 * 1024) {
    return { code: "file_too_large", message: `Files can be up to ${maxMb} MB.` };
  }
  return null;
}
