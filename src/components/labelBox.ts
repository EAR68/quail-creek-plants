import { compilePageFunction, LABEL_TEXT_SIZE } from "@/components/mapPageScript";

/**
 * Screen box for a MapLibre point label.
 * text-radial-offset is in ems of the layout size (24px), then scaled to the
 * text size. Anchor "top" hangs the label below the pin, which is the side
 * the plant card cuts off.
 */
export const labelScreenBoxSource = `function labelScreenBox(anchor, point, text, textSize) {
  var size = textSize || ${LABEL_TEXT_SIZE};
  var layoutEm = 24;
  var scale = size / layoutEm;
  var radial = 1.35 * layoutEm;
  var baseline = 7;
  var hyp = radial / Math.sqrt(2);
  var x = 0;
  var y = 0;
  if (anchor === "top") y = radial - baseline;
  else if (anchor === "bottom") y = -radial + baseline;
  else if (anchor === "left") x = radial;
  else if (anchor === "right") x = -radial;
  else if (anchor === "top-left") { x = hyp; y = hyp - baseline; }
  else if (anchor === "top-right") { x = -hyp; y = hyp - baseline; }
  else if (anchor === "bottom-left") { x = hyp; y = -hyp + baseline; }
  else if (anchor === "bottom-right") { x = -hyp; y = -hyp + baseline; }
  var ax = point.x + x * scale;
  var ay = point.y + y * scale;
  var w = text.width;
  var h = text.height;
  var left = ax;
  var top = ay;
  if (anchor === "top") { left = ax - w / 2; top = ay; }
  else if (anchor === "bottom") { left = ax - w / 2; top = ay - h; }
  else if (anchor === "left") { left = ax; top = ay - h / 2; }
  else if (anchor === "right") { left = ax - w; top = ay - h / 2; }
  else if (anchor === "top-left") { left = ax; top = ay; }
  else if (anchor === "top-right") { left = ax - w; top = ay; }
  else if (anchor === "bottom-left") { left = ax; top = ay - h; }
  else if (anchor === "bottom-right") { left = ax - w; top = ay - h; }
  return { left: left, top: top, right: left + w, bottom: top + h, anchor: anchor };
}`;

export type LabelBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  anchor: string;
};

export const labelScreenBox = compilePageFunction<
  (anchor: string, point: { x: number; y: number }, text: { width: number; height: number }, textSize?: number) => LabelBox
>(labelScreenBoxSource, "labelScreenBox");
