import { MAX_PAGES_PER_UPLOAD, SLIDE_WIDTH_PX } from "@lectern/shared";
import { slideText } from "@/lib/slides/text";

// Turns a PDF into one image per page in the presenter's browser, so no
// conversion server is needed. The server still checks and re-encodes every
// image (see /api/decks/[id]/slides), exactly as for a direct image upload.

// Tall pages are capped so one image stays well under the upload limit.
const MAX_PAGE_HEIGHT_PX = 4_000;
// Above this a PNG is re-encoded as JPEG to stay under the upload limit.
const MAX_IMAGE_BYTES = 7 * 1024 * 1024;

export type RenderedPage = { image: Blob; text: string };

export type PdfPages = {
  count: number;
  page: (pageNumber: number) => Promise<RenderedPage>;
  close: () => Promise<void>;
};

export class PdfReadError extends Error {}

// Scale that makes a page SLIDE_WIDTH_PX wide, unless that would make it
// taller than MAX_PAGE_HEIGHT_PX.
export function pageScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.min(SLIDE_WIDTH_PX / width, MAX_PAGE_HEIGHT_PX / height);
}

let pdfjs: Promise<typeof import("pdfjs-dist")> | null = null;

function loadPdfjs() {
  pdfjs ??= import("pdfjs-dist").then((module) => {
    module.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    return module;
  });
  return pdfjs;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new PdfReadError("A page could not be drawn."))),
      type,
      quality,
    ),
  );
}

export async function openPdf(file: File): Promise<PdfPages> {
  const { getDocument } = await loadPdfjs();
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let document;
  try {
    document = await task.promise;
  } catch (error) {
    await task.destroy().catch(() => undefined);
    const name = error instanceof Error ? error.name : "";
    throw new PdfReadError(
      name === "PasswordException"
        ? "This PDF is password protected. Save a copy without a password and upload that."
        : "This file could not be read as a PDF. Try exporting it again.",
    );
  }

  if (document.numPages > MAX_PAGES_PER_UPLOAD) {
    await task.destroy();
    throw new PdfReadError(
      `This PDF has ${document.numPages} pages. Files can have up to ${MAX_PAGES_PER_UPLOAD}.`,
    );
  }

  return {
    count: document.numPages,
    close: () => task.destroy(),
    page: async (pageNumber) => {
      const page = await document.getPage(pageNumber);
      try {
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: pageScale(base.width, base.height) });
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        await page.render({ canvas, viewport, background: "#ffffff" }).promise;

        let image = await toBlob(canvas, "image/png");
        if (image.size > MAX_IMAGE_BYTES) image = await toBlob(canvas, "image/jpeg", 0.9);
        // Let the browser free the pixels now rather than at the next GC.
        canvas.width = 0;
        canvas.height = 0;

        const content = await page.getTextContent();
        const text = slideText(
          content.items.map((item) => ("str" in item ? item.str : "")).join(" "),
        );
        return { image, text };
      } finally {
        page.cleanup();
      }
    },
  };
}
