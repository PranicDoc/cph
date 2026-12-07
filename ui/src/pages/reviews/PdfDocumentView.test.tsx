import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import PdfDocumentView from "./PdfDocumentView";

const pdfjs = vi.hoisted(() => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: vi.fn(),
}));

vi.mock("pdfjs-dist", () => pdfjs);
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "/assets/pdf.worker.min-abc.mjs" }));

describe("PdfDocumentView", () => {
  const failure = new Error("Setting up fake worker failed");

  beforeEach(() => {
    pdfjs.getDocument.mockImplementation(() => ({
      promise: Promise.reject(failure),
      destroy: () => Promise.resolve(),
    }));
  });

  afterEach(() => vi.restoreAllMocks());

  it("shows the fallback message and logs the cause", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<PdfDocumentView fileUrl="/file.pdf" />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not display this PDF");
    expect(log).toHaveBeenCalledWith(expect.any(String), failure);
  });

  it("asks for the worker under a URL that skips copies cached with the wrong content type", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(<PdfDocumentView fileUrl="/file.pdf" />);
    await screen.findByRole("alert");

    expect(pdfjs.GlobalWorkerOptions.workerSrc).toBe("/assets/pdf.worker.min-abc.mjs?type=js");
  });
});
