/**
 * Pointer and scroll behaviour for the shared surface system
 * (app/styles/surfaces.css). Loaded lazily, after hydration, in its own chunk.
 *
 * It only writes CSS custom properties and one attribute. It never reads or
 * changes application state, and it does nothing when the OS asks for reduced
 * motion.
 *
 * Pointer sampling is scoped: it runs only while a fine pointer is over an
 * element that opted in with data-spot, and the custom properties are removed
 * when the pointer leaves.
 */

const SPOT = "[data-spot]";
const REVEAL = "[data-reveal]:not([data-revealed])";
const SPOT_PROPERTIES = ["--mx", "--my", "--sx", "--sy"];

export function startMotion(): () => void {
  const root = document.documentElement;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    delete root.dataset["motion"];
    return () => {};
  }
  // The inline script in the layout set "pending"; "live" tells it we arrived.
  root.dataset["motion"] = "live";

  // ── Scroll reveals ───────────────────────────────────────────────────────
  const seen = new IntersectionObserver((entries) => {
    let order = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target as HTMLElement;
      element.style.setProperty("--rd", `${Math.min(order, 4) * 60}ms`);
      element.dataset["revealed"] = "";
      seen.unobserve(element);
      order += 1;
    }
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });

  const watch = (scope: ParentNode) => {
    if (scope instanceof HTMLElement && scope.matches(REVEAL)) seen.observe(scope);
    scope.querySelectorAll<HTMLElement>(REVEAL).forEach((element) => seen.observe(element));
  };
  watch(document);
  const added = new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach((node) => { if (node instanceof HTMLElement) watch(node); });
    }
  });
  added.observe(document.body, { childList: true, subtree: true });

  // ── Pointer highlight on opted-in artwork ────────────────────────────────
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  let frame = 0;
  let latest: PointerEvent | null = null;
  let active: HTMLElement | null = null;

  const apply = () => {
    frame = 0;
    if (!latest || !active) return;
    const box = active.getBoundingClientRect();
    const x = latest.clientX - box.left;
    const y = latest.clientY - box.top;
    active.style.setProperty("--mx", `${x.toFixed(1)}px`);
    active.style.setProperty("--my", `${y.toFixed(1)}px`);
    active.style.setProperty("--sx", ((x / Math.max(1, box.width) - 0.5) * 2).toFixed(3));
    active.style.setProperty("--sy", ((y / Math.max(1, box.height) - 0.5) * 2).toFixed(3));
  };
  const onMove = (event: PointerEvent) => {
    latest = event;
    if (!frame) frame = requestAnimationFrame(apply);
  };
  const release = () => {
    if (!active) return;
    active.removeEventListener("pointermove", onMove);
    active.removeEventListener("pointerleave", release);
    for (const name of SPOT_PROPERTIES) active.style.removeProperty(name);
    cancelAnimationFrame(frame);
    frame = 0;
    latest = null;
    active = null;
  };
  const onOver = (event: PointerEvent) => {
    if (event.pointerType === "touch" || !fine.matches) return;
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>(SPOT) : null;
    if (target === active) return;
    release();
    if (!target) return;
    active = target;
    target.addEventListener("pointermove", onMove, { passive: true });
    target.addEventListener("pointerleave", release);
  };
  document.addEventListener("pointerover", onOver, { passive: true });

  return () => {
    seen.disconnect();
    added.disconnect();
    document.removeEventListener("pointerover", onOver);
    release();
  };
}
