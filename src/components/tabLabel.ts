/**
 * Tab labels may use two lines. A word is never split.
 * When the words still overflow, the type shrinks down to half size.
 * MapLibre and the phone can change the font size after the first paint,
 * so the fit runs again when the element or its style changes.
 */
type LabelNode = HTMLElement;

export function watchTabLabel(el: LabelNode): () => void {
  let frame = 0;
  let pending = false;
  const fit = () => {
    const width = el.clientWidth;
    if (width < 8) return;
    const computed = parseFloat(getComputedStyle(el).fontSize) || 16;
    const fitted = Number(el.dataset.fittedSize || 0);
    let base = Number(el.dataset.baseSize || 0);
    if (!base || computed > base + 0.4 || computed > fitted + 0.4) base = Math.max(base, computed);
    el.dataset.baseSize = String(base);
    const size = measureTabFontSize(el, width, base);
    applyTabLabelLayout(el, size);
    el.dataset.fittedSize = String(size);
  };
  const schedule = () => {
    if (pending) return;
    pending = true;
    frame = requestAnimationFrame(() => {
      pending = false;
      fit();
    });
  };
  schedule();
  const resize = new ResizeObserver(schedule);
  resize.observe(el);
  if (el.parentElement) resize.observe(el.parentElement);
  const mutate = new MutationObserver(schedule);
  mutate.observe(el, { attributes: true, attributeFilter: ["style", "class"] });
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    mutate.disconnect();
  };
}

export function applyTabLabelLayout(el: LabelNode, size: number): void {
  const style = el.style;
  style.whiteSpace = "normal";
  style.overflowWrap = "normal";
  style.wordBreak = "normal";
  style.textOverflow = "clip";
  style.overflow = "visible";
  style.display = "block";
  style.width = "100%";
  style.lineHeight = "1.2";
  style.webkitLineClamp = "unset";
  style.setProperty("-webkit-box-orient", "unset");
  const next = `${size}px`;
  if (style.fontSize !== next) style.fontSize = next;
}

/** Smallest size that keeps every word whole on at most two lines. */
export function measureTabFontSize(el: LabelNode, width: number, base: number): number {
  const min = Math.max(11, Math.round(base * 50) / 100);
  const doc = el.ownerDocument;
  const probe = doc.createElement("span");
  const computed = getComputedStyle(el);
  probe.textContent = el.textContent;
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.left = "-9999px";
  probe.style.boxSizing = "border-box";
  probe.style.fontFamily = computed.fontFamily;
  probe.style.fontWeight = computed.fontWeight;
  probe.style.fontStyle = computed.fontStyle;
  probe.style.letterSpacing = computed.letterSpacing;
  probe.style.whiteSpace = "normal";
  probe.style.overflowWrap = "normal";
  probe.style.wordBreak = "normal";
  probe.style.display = "block";
  probe.style.width = `${width}px`;
  probe.style.margin = "0";
  probe.style.padding = "0";
  doc.body.appendChild(probe);
  const fits = (size: number) => {
    probe.style.fontSize = `${size}px`;
    probe.style.lineHeight = "1.2";
    const line = size * 1.2;
    // Two rendered lines can be a couple of pixels taller than size * 1.2 * 2.
    return probe.scrollWidth <= width && probe.scrollHeight <= line * 2 + 4;
  };
  let size = base;
  let steps = 0;
  while (size > min && !fits(size) && steps < 80) {
    size = Math.max(min, Math.round((size - 0.5) * 10) / 10);
    steps += 1;
  }
  probe.remove();
  return size;
}
