"use client";

import { useEffect } from "react";

/** Entfernt den lokalen Onboarding-Entwurf, nachdem das Onboarding gespeichert wurde. */
export function ClearOnboardingDraft() {
  useEffect(() => {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith("spotter-onboarding-draft-v1")) localStorage.removeItem(k);
    } catch {
      /* ignorieren */
    }
  }, []);
  return null;
}
