import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GeminiProvider } from "./gemini";

afterEach(() => vi.unstubAllGlobals());

describe("GeminiProvider", () => {
  // Regression: SDK 3.x spricht standardmäßig „v1“ an, dort fehlen Vorschaumodelle → 404 im Live-Betrieb.
  it("ruft die v1beta-API auf", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(String(input instanceof Request ? input.url : input));
        return new Response(
          JSON.stringify({
            candidates: [{ content: { role: "model", parts: [{ text: '{"items":[]}' }] }, finishReason: "STOP" }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    const provider = new GeminiProvider("test-key", "gemini-3-flash-preview");
    const res = await provider.analyzeText({ text: "ein Apfel", context: "", signal: new AbortController().signal });
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("/v1beta/models/gemini-3-flash-preview:generateContent");
    expect(res.output).toEqual({ items: [] });
  });
});
