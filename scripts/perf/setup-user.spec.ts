// Legt einen Messnutzer mit Plan an und speichert die Sitzung (für Lighthouse mit Anmeldung).
// Aufruf: PERF=1 npx playwright test scripts/perf/setup-user.spec.ts --project=mobile --config scripts/perf/playwright.perf.config.ts
import { test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { createConfirmedUser, login, onboard } from "../../e2e/helpers";

test("Messnutzer anlegen", async ({ page, context }) => {
  const u = await createConfirmedUser("perf");
  await login(page, u.email, u.password);
  await onboard(page);
  const cookies = await context.cookies();
  const header = cookies.filter((c) => c.name.startsWith("sb-")).map((c) => `${c.name}=${c.value}`).join("; ");
  writeFileSync("/tmp/perf-cookie.txt", header);
  writeFileSync("/tmp/perf-user.json", JSON.stringify(u));
});
