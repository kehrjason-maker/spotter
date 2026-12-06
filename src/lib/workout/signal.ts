"use client";

/**
 * Kurzer Signalton am Ende der Satzpause (Web Audio, ohne Audiodatei).
 * Browser erlauben Ton nur nach einer Nutzeraktion: `primeAudio()` wird beim Abhaken
 * eines Satzes aufgerufen und schaltet den Audio-Kontext frei (wichtig für iOS Safari).
 */
type Ctx = AudioContext;
let ctx: Ctx | null = null;

export function primeAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function beep() {
  if (!ctx || ctx.state !== "running") return;
  const t0 = ctx.currentTime;
  for (const [i, freq] of [880, 1175].entries()) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const start = t0 + i * 0.22;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.2);
  }
}
