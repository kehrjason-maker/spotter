"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { formatNumberDe } from "@/lib/dates";
import { manualTarget } from "@/lib/domain/nutrition/manual-target";
import { saveManualTarget } from "@/server/target-actions";

/** Tagesziel selbst festlegen. Kohlenhydrate ergeben sich aus den restlichen Kalorien. */
export function TargetForm({ current, weightKg, bmr }: { current: { kcal: number; proteinG: number; fatG: number }; weightKg: number | null; bmr: number | null }) {
  const [v, setV] = useState({ kcal: String(current.kcal), proteinG: String(current.proteinG), fatG: String(current.fatG) });
  const [result, setResult] = useState<{ errors: string[]; warnings: string[]; saved: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const nums = { kcal: Number(v.kcal), proteinG: Number(v.proteinG), fatG: Number(v.fatG) };
  const valid = Object.values(nums).every((n) => Number.isFinite(n) && String(n) !== "");
  const preview = valid ? manualTarget(nums, { weightKg, bmr }) : null;
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!preview) return;
        setBusy(true);
        try {
          const res = await saveManualTarget({ kcal: Math.round(nums.kcal), proteinG: Math.round(nums.proteinG), fatG: Math.round(nums.fatG) });
          setResult(res.ok ? { errors: [], warnings: res.warnings, saved: true } : { errors: res.errors, warnings: [], saved: false });
        } catch {
          setResult({ errors: ["Keine Verbindung."], warnings: [], saved: false });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["kcal", "Kalorien"],
            ["proteinG", "Protein (g)"],
            ["fatG", "Fett (g)"],
          ] as const
        ).map(([k, label]) => (
          <Field key={k} label={label} htmlFor={`t-${k}`}>
            <Input
              id={`t-${k}`}
              value={v[k]}
              inputMode="numeric"
              onChange={(e) => {
                setV((s) => ({ ...s, [k]: e.target.value.replace(/\D/g, "") }));
                setResult(null);
              }}
            />
          </Field>
        ))}
      </div>
      {preview ? <p className="text-sm text-muted">Kohlenhydrate ergeben sich daraus: {formatNumberDe(preview.carbsG)} g</p> : null}
      {preview?.errors.map((m) => (
        <p key={m} className="text-sm text-danger">
          {m}
        </p>
      ))}
      {(result?.saved ? result.warnings : (preview?.warnings ?? [])).map((m) => (
        <Notice key={m} tone="warning">
          {m}
        </Notice>
      ))}
      {result?.errors.map((m) => (
        <p key={m} className="text-sm text-danger">
          {m}
        </p>
      ))}
      {result?.saved ? <Notice tone="success">Neues Ziel gilt ab heute. Frühere Tage behalten ihr damaliges Ziel.</Notice> : null}
      <Button type="submit" disabled={busy || !preview?.ok}>
        {busy ? "Speichert …" : "Ziel ab heute übernehmen"}
      </Button>
    </form>
  );
}
