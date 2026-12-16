"use client";

/**
 * Umsortieren per Drag-and-drop für Listen auf dem Handy und am Desktop (ohne Bibliothek).
 *
 * Bedienung: Element gedrückt halten (Touch: 280 ms ohne Bewegung) oder am Ziehgriff
 * (`data-drag-handle`) sofort ziehen. Bewegt sich der Finger vorher, ist es normales Scrollen.
 * Eingabefelder, Buttons und Links (außer dem Griff) starten nie einen Ziehvorgang, damit Antippen
 * von Satz-/Wiederholungsfeldern wie gewohnt funktioniert.
 *
 * Während des Ziehens wird nur `transform` gesetzt (kein React-Render je Bewegung): Das gezogene
 * Element folgt dem Finger, die übrigen rücken animiert zur Seite. Am Rand scrollt die Seite bzw.
 * der scrollbare Container automatisch. Beim Loslassen rastet das Element ein und erst danach wird
 * `onReorder` mit der neuen, vollständigen Reihenfolge aufgerufen (keine Duplikate, nichts geht
 * verloren). Escape oder ein abgebrochener Touch stellt die ursprüngliche Reihenfolge wieder her.
 */
import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { moveItem } from "@/lib/domain/training/reorder";

export interface SortableOptions {
  ids: readonly string[];
  onReorder: (ids: string[]) => void;
  axis?: "x" | "y";
  disabled?: boolean;
  /** Haltezeit in ms, bevor ein Touch zum Ziehen wird. */
  longPressMs?: number;
}

const MOVE_TOLERANCE = 8;
const EDGE = 64;
const MAX_SCROLL_SPEED = 14;
const SNAP_MS = 160;
const SHIFT_TRANSITION = "transform 160ms cubic-bezier(0.2, 0, 0, 1)";

interface DragState {
  id: string;
  from: number;
  to: number;
  pointerId: number;
  startPointer: number;
  pointer: number;
  rects: DOMRect[];
  els: HTMLElement[];
  scrollStart: number;
  scroller: HTMLElement | Window;
  raf: number | null;
}

function scrollParent(el: HTMLElement, axis: "x" | "y"): HTMLElement | Window {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const style = getComputedStyle(p);
    const overflow = axis === "y" ? style.overflowY : style.overflowX;
    if (/(auto|scroll)/.test(overflow) && (axis === "y" ? p.scrollHeight > p.clientHeight : p.scrollWidth > p.clientWidth)) return p;
  }
  return window;
}

const scrollPos = (s: HTMLElement | Window, axis: "x" | "y") =>
  s instanceof Window ? (axis === "y" ? window.scrollY : window.scrollX) : axis === "y" ? s.scrollTop : s.scrollLeft;

const sizeOf = (r: DOMRect, axis: "x" | "y") => (axis === "y" ? r.height : r.width);
const startOf = (r: DOMRect, axis: "x" | "y") => (axis === "y" ? r.top : r.left);
const coordOf = (e: { clientX: number; clientY: number }, axis: "x" | "y") => (axis === "y" ? e.clientY : e.clientX);
const translateOf = (v: number, axis: "x" | "y") => (axis === "y" ? `translate3d(0, ${v}px, 0)` : `translate3d(${v}px, 0, 0)`);
/** Verschiebung des gezogenen Elements inklusive automatischem Scrollen. */
const offsetOf = (d: DragState, axis: "x" | "y") => d.pointer - d.startPointer + (scrollPos(d.scroller, axis) - d.scrollStart);

const INTERACTIVE = "input, textarea, select, button, a, [contenteditable], [data-no-drag]";

export function useSortable({ ids, onReorder, axis = "y", disabled = false, longPressMs = 280 }: SortableOptions) {
  const nodes = useRef(new Map<string, HTMLElement>());
  const idsRef = useRef(ids);
  const reorderRef = useRef(onReorder);
  useEffect(() => {
    idsRef.current = ids;
    reorderRef.current = onReorder;
  });
  const drag = useRef<DragState | null>(null);
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number; pointerId: number; id: string } | null>(null);
  const cleanup = useRef<(() => void) | null>(null);


  const layout = useCallback(
    (d: DragState) => {
      const delta = offsetOf(d, axis);
      const dragged = d.rects[d.from];
      const center = startOf(dragged, axis) + sizeOf(dragged, axis) / 2 + delta;
      // Zielposition: Anzahl der übrigen Elemente, deren ursprüngliche Mitte vor der Mitte des gezogenen liegt.
      let to = 0;
      d.rects.forEach((r, i) => {
        if (i !== d.from && startOf(r, axis) + sizeOf(r, axis) / 2 < center) to++;
      });
      d.to = to;
      // Abstand zwischen zwei Elementen (aus der ursprünglichen Anordnung), damit die Lücke exakt passt.
      const end = (r: DOMRect) => startOf(r, axis) + sizeOf(r, axis);
      const n = d.rects.length;
      const gap = n < 2 ? 0 : d.from + 1 < n ? startOf(d.rects[d.from + 1], axis) - end(dragged) : startOf(dragged, axis) - end(d.rects[d.from - 1]);
      const shift = sizeOf(dragged, axis) + Math.max(0, gap);
      d.els.forEach((el, i) => {
        if (i === d.from) {
          el.style.transform = `${translateOf(delta, axis)} scale(1.02)`;
          return;
        }
        let s = 0;
        if (d.from < to && i > d.from && i <= to) s = -shift;
        if (d.from > to && i >= to && i < d.from) s = shift;
        el.style.transform = s ? translateOf(s, axis) : "";
      });
    },
    [axis],
  );

  const autoScroll = useCallback(
    function tick() {
      const d = drag.current;
      if (!d) return;
      const viewStart = d.scroller instanceof Window ? 0 : startOf(d.scroller.getBoundingClientRect(), axis);
      const viewEnd = d.scroller instanceof Window ? (axis === "y" ? window.innerHeight : window.innerWidth) : viewStart + sizeOf(d.scroller.getBoundingClientRect(), axis);
      let speed = 0;
      if (d.pointer < viewStart + EDGE) speed = -MAX_SCROLL_SPEED * Math.min(1, (viewStart + EDGE - d.pointer) / EDGE);
      else if (d.pointer > viewEnd - EDGE) speed = MAX_SCROLL_SPEED * Math.min(1, (d.pointer - (viewEnd - EDGE)) / EDGE);
      if (speed) {
        const by = axis === "y" ? { top: speed } : { left: speed };
        d.scroller.scrollBy(by);
        layout(d);
      }
      d.raf = requestAnimationFrame(tick);
    },
    [axis, layout],
  );

  const finish = useCallback(
    (commit: boolean) => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      if (d.raf !== null) cancelAnimationFrame(d.raf);
      cleanup.current?.();
      cleanup.current = null;
      const to = commit ? d.to : d.from;
      const dragged = d.els[d.from];
      // Einrasten: gezogenes Element gleitet an seinen Zielplatz, danach wird die neue Reihenfolge übernommen.
      let target = 0;
      if (to > d.from) target = startOf(d.rects[to], axis) + sizeOf(d.rects[to], axis) - (startOf(d.rects[d.from], axis) + sizeOf(d.rects[d.from], axis));
      if (to < d.from) target = startOf(d.rects[to], axis) - startOf(d.rects[d.from], axis);
      // Abstände der Plätze untereinander bleiben beim Scrollen gleich: Ziel relativ zum eigenen Platz.
      dragged.style.transition = `transform ${SNAP_MS}ms cubic-bezier(0.2, 0, 0, 1), box-shadow ${SNAP_MS}ms`;
      dragged.style.transform = translateOf(target, axis);
      if (!commit) d.els.forEach((el, i) => i !== d.from && (el.style.transform = ""));
      const reset = () => {
        for (const el of d.els) {
          el.style.transition = "none";
          el.style.transform = "";
          el.removeAttribute("data-dragging");
          el.style.zIndex = "";
        }
        document.documentElement.removeAttribute("data-sorting");
        if (commit && to !== d.from) reorderRef.current(moveItem(idsRef.current, d.from, to));
        // Übergänge erst nach dem Neuzeichnen wieder erlauben, damit nichts zurückspringt.
        requestAnimationFrame(() => {
          for (const el of d.els) el.style.transition = "";
        });
      };
      setTimeout(reset, SNAP_MS);
    },
    [axis],
  );

  const begin = useCallback(
    (id: string, pointerId: number, pointer: number) => {
      const order = idsRef.current;
      const els = order.map((x) => nodes.current.get(x)).filter((el): el is HTMLElement => Boolean(el));
      if (els.length !== order.length) return;
      const from = order.indexOf(id);
      const scroller = scrollParent(els[from], axis);
      const d: DragState = {
        id,
        from,
        to: from,
        pointerId,
        startPointer: pointer,
        pointer,
        rects: els.map((el) => el.getBoundingClientRect()),
        els,
        scrollStart: scrollPos(scroller, axis),
        scroller,
        raf: null,
      };
      drag.current = d;
      for (const [i, el] of els.entries()) {
        el.style.transition = i === from ? "box-shadow 160ms" : SHIFT_TRANSITION;
        if (i === from) {
          el.setAttribute("data-dragging", "");
          el.style.zIndex = "20";
        }
      }
      document.documentElement.setAttribute("data-sorting", "");
      if ("vibrate" in navigator) navigator.vibrate?.(10);
      // Während des Ziehens darf der Browser nicht scrollen oder ein Kontextmenü öffnen.
      const preventTouch = (e: TouchEvent) => e.cancelable && e.preventDefault();
      const move = (e: PointerEvent) => {
        if (e.pointerId !== d.pointerId) return;
        d.pointer = coordOf(e, axis);
        layout(d);
      };
      const up = (e: PointerEvent) => e.pointerId === d.pointerId && finish(true);
      const cancel = (e: PointerEvent) => e.pointerId === d.pointerId && finish(false);
      const key = (e: KeyboardEvent) => e.key === "Escape" && finish(false);
      const noMenu = (e: Event) => e.preventDefault();
      document.addEventListener("touchmove", preventTouch, { passive: false });
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("keydown", key);
      window.addEventListener("contextmenu", noMenu);
      cleanup.current = () => {
        document.removeEventListener("touchmove", preventTouch);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("keydown", key);
        window.removeEventListener("contextmenu", noMenu);
      };
      layout(d);
      d.raf = requestAnimationFrame(autoScroll);
    },
     
    [axis, autoScroll, finish, layout],
  );

  const cancelPress = useCallback(() => {
    if (!press.current) return;
    clearTimeout(press.current.timer);
    press.current = null;
  }, []);

  useEffect(
    () => () => {
      cancelPress();
      if (drag.current) finish(false);
    },
    [cancelPress, finish],
  );

  const onPointerDown = useCallback(
    (id: string) => (e: ReactPointerEvent<HTMLElement>) => {
      if (disabled || drag.current || e.button > 0 || idsRef.current.length < 2) return;
      const target = e.target as HTMLElement;
      const handle = target.closest("[data-drag-handle]");
      if (!handle && target.closest(INTERACTIVE)) return;
      if (handle) {
        e.preventDefault();
        begin(id, e.pointerId, coordOf(e, axis));
        return;
      }
      cancelPress();
      const pointerId = e.pointerId;
      const timer = setTimeout(() => {
        const p = press.current;
        press.current = null;
        if (p) begin(id, pointerId, axis === "y" ? p.y : p.x);
      }, longPressMs);
      press.current = { timer, x: e.clientX, y: e.clientY, pointerId, id };
      const track = (ev: PointerEvent) => {
        const p = press.current;
        if (!p || ev.pointerId !== p.pointerId) return;
        p.x = ev.clientX;
        p.y = ev.clientY;
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > MOVE_TOLERANCE) stop();
      };
      const stop = () => {
        cancelPress();
        window.removeEventListener("pointermove", track);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
        window.removeEventListener("scroll", stop, true);
      };
      window.addEventListener("pointermove", track);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
      window.addEventListener("scroll", stop, true);
    },
     
    [disabled, axis, begin, cancelPress, longPressMs],
  );

  const itemProps = useCallback(
    (id: string) => ({
      ref: (el: HTMLElement | null) => {
        if (el) nodes.current.set(id, el);
        else nodes.current.delete(id);
      },
      onPointerDown: onPointerDown(id),
      "data-sortable": "",
    }),
    [onPointerDown],
  );

  return { itemProps };
}
