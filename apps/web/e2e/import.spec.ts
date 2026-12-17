import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { signInAsNewPresenter } from "./helpers";

// Slide import: PDFs are drawn page by page in the browser, then each page is
// uploaded like an image. PowerPoint files are refused with a way forward.

const fixture = (name: string, as = name) => ({
  name: as,
  mimeType: "application/octet-stream",
  buffer: readFileSync(join(__dirname, "../../worker/fixtures", name)),
});

const strip = (page: Page) => page.getByRole("navigation", { name: "Deck items" });
const entries = (page: Page) => strip(page).locator("[data-item-id]");
const slides = (page: Page) => strip(page).locator("[data-item-id]:not([data-pending]) img");
const placeholders = (page: Page) => strip(page).locator("[data-pending]");
const saved = (page: Page) =>
  expect(page.locator("[data-save-status]")).toHaveText("Saved", { timeout: 15_000 });

async function newDeck(page: Page): Promise<string> {
  await page.getByRole("button", { name: "New deck" }).click();
  await expect(page).toHaveURL(/\/app\/decks\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

async function addQuestionByApi(page: Page, deckId: string, position: number, prompt: string) {
  const response = await page.request.post(`/api/decks/${deckId}/items`, {
    data: {
      type: "mcq",
      position,
      content: {
        prompt,
        options: [
          { id: "a", text: "Yes" },
          { id: "b", text: "No" },
        ],
      },
      answer_key: null,
      settings: {},
    },
  });
  expect(response.status()).toBe(201);
}

// Chooses files in the upload menu at a position in the strip.
async function uploadAt(page: Page, slot: "first" | number, files: ReturnType<typeof fixture>[]) {
  const button =
    slot === "first"
      ? strip(page).getByRole("button", { name: "Add item", exact: true })
      : strip(page).getByRole("button", { name: `Add an item at position ${slot}`, exact: true });
  await button.click();
  await strip(page).locator('input[type="file"]').setInputFiles(files);
}

const labels = (page: Page) =>
  entries(page).evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ""));

test.describe("slide import", () => {
  // The editor is laid out the same way at both sizes for this flow.
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 500, "runs once");

  test("a PDF uploaded into the middle of a deck becomes slides with alt text", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    await signInAsNewPresenter(page, request);
    const deckId = await newDeck(page);
    await addQuestionByApi(page, deckId, 0, "Question before");
    await addQuestionByApi(page, deckId, 1, "Question after");
    await page.reload();
    await expect(entries(page)).toHaveCount(2);

    // Upload between the two questions.
    await uploadAt(page, 2, [fixture("ten-pages.pdf")]);
    await expect(slides(page)).toHaveCount(10, { timeout: 60_000 });
    await expect(placeholders(page)).toHaveCount(0);
    await expect(entries(page)).toHaveCount(12);
    const order = await labels(page);
    expect(order[0]).toContain("Question before");
    expect(order[1]).toContain("Page 1 Text on page 1");
    expect(order[10]).toContain("Page 10 Text on page 10");
    expect(order[11]).toContain("Question after");

    // The page text is the alt text, and can be edited.
    await entries(page).nth(1).getByRole("button").first().click();
    await expect(page.getByLabel("Alt text")).toHaveValue("Page 1 Text on page 1");
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview.getByRole("img", { name: "Page 1 Text on page 1" })).toBeVisible();
    await page.getByLabel("Alt text").fill("Title slide");
    await saved(page);
    await page.reload();
    await expect(slides(page)).toHaveCount(10);
    await entries(page).nth(1).getByRole("button").first().click();
    await expect(page.getByLabel("Alt text")).toHaveValue("Title slide");
  });

  test("PowerPoint, damaged and unsupported files fail with a message that helps", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    await signInAsNewPresenter(page, request);
    await newDeck(page);
    const alert = page.getByRole("alert").filter({ hasText: ":" });
    const dismiss = () => page.getByRole("button", { name: "Dismiss" }).click();

    await uploadAt(page, "first", [fixture("with-notes.pptx")]);
    await expect(alert).toContainText("with-notes.pptx: Save it as a PDF first");
    await dismiss();
    await uploadAt(page, "first", [fixture("ten-pages.pdf", "talk.key")]);
    await expect(alert).toContainText("talk.key: Keynote files are not supported.");
    await expect(alert).toContainText("Export To, PDF");
    await dismiss();
    await uploadAt(page, "first", [fixture("ten-pages.pdf", "notes.docx")]);
    await expect(alert).toContainText("notes.docx: Upload a PDF");
    await dismiss();

    // Not a PDF inside, or a damaged one: read in the browser, then refused.
    await uploadAt(page, "first", [fixture("wrong-extension.pdf")]);
    await expect(alert).toContainText(
      "wrong-extension.pdf: This file could not be read as a PDF.",
      {
        timeout: 30_000,
      },
    );
    await dismiss();
    await uploadAt(page, "first", [fixture("corrupt.pdf")]);
    await expect(alert).toContainText("corrupt.pdf:", { timeout: 30_000 });
    await dismiss();

    // Nothing was added, and the deck is still usable.
    await expect(placeholders(page)).toHaveCount(0);
    await page.reload();
    await expect(entries(page)).toHaveCount(0);
    await expect(page.getByText("This deck is empty")).toBeVisible();
  });

  test("the slide route keeps page text within limits and refuses non-images", async ({
    page,
    request,
  }) => {
    await signInAsNewPresenter(page, request);
    const deckId = await newDeck(page);
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const post = (file: { name: string; mimeType: string; buffer: Buffer }, text?: string) =>
      page.request.post(`/api/decks/${deckId}/slides`, {
        multipart: { file, position: "0", ...(text === undefined ? {} : { text }) },
      });

    const added = await post(
      { name: "page-1.png", mimeType: "image/png", buffer: png },
      "  Line one\n\n  line   two ",
    );
    expect(added.status()).toBe(201);
    const { item } = (await added.json()) as { item: { extracted_text: string | null } };
    expect(item.extracted_text).toBe("Line one line two");

    const refused = await post(
      { name: "page-1.png", mimeType: "image/png", buffer: fixture("ten-pages.pdf").buffer },
      "text",
    );
    expect(refused.status()).toBe(415);

    // Signed out.
    expect(
      (
        await request.post(`/api/decks/${deckId}/slides`, { multipart: { position: "0" } })
      ).status(),
    ).toBe(401);
  });
});
