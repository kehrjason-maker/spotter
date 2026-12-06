"use client";

import { useEffect } from "react";

/** Entfernt den lokalen Onboarding-Entwurf, nachdem das Onboarding gespeichert wurde. */
export function ClearOnboardingDraft() {
  useEffect(() => {
    try {
      localStorage.removeItem("spotter-onboarding-draft-v1");
    } catch {
      /* ignorieren */
    }
  }, []);
  return null;
}
