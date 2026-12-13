import { expect, it, vi } from "vitest";
import { GET } from "./route";

it("liefert die aktuelle Veröffentlichung ohne Browser-Cache", async () => {
  vi.stubEnv("NEXT_PUBLIC_RELEASE_ID", "release-42");
  try {
    const response = GET();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ release: "release-42" });
  } finally {
    vi.unstubAllEnvs();
  }
});
