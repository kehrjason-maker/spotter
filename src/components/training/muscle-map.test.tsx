import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MUSCLES } from "@/lib/domain/muscles";
import { MuscleMap } from "./muscle-map";

it("zeigt jede Muskelgruppe auf dem anatomischen Modell", () => {
  expect(existsSync("public/anatomy/overview.webp")).toBe(true);
  for (const muscle of MUSCLES) {
    const html = renderToStaticMarkup(<MuscleMap levels={new Map([[muscle, "primary"]])} />);
    expect(html).toContain("/anatomy/overview.webp");
    expect(html, muscle).toContain("<path");
  }
  expect(renderToStaticMarkup(<MuscleMap levels={new Map()} />)).not.toContain("<path");
});

it("zeigt gewichtete Sätze mit Dezimalkomma", () => {
  const html = renderToStaticMarkup(
    <MuscleMap levels={new Map([["triceps", "secondary"]])} legend={[{ muscle: "triceps", level: "secondary", sets: 1.5 }]} />,
  );
  expect(html).toContain("1,5");
  expect(html).toContain("Trizeps");
});
