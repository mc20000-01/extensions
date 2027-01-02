export function colorUnder(args, util) {
  const r = vm.renderer;
  if (!r) return "";
  const id = util.target.drawableID;
  const bounds = r._touchingBounds(id); // clamped to the stage, so no offstage
  if (!bounds) return "";
  ensure();
  if (!data) return "";

  const drawable = r._allDrawables[id];
  if (!drawable) return "";
  drawable.updateCPURenderAttributes();
  const sampleColor = drawable.constructor.sampleColor4b;
  const stage = stageTarget();
  if (!stage) return "";
  const sid = stage.drawableID;
  // the backdrop comes from the cache, everything else is blended live
  const touching = r._candidatesTouching(id, r._visibleDrawList || r._drawList);
  const cands = candidateDrawables;
  cands.length = 0;
  if (touching) {
    for (let k = 0; k < touching.length; k++) {
      const candidate = touching[k];
      if (candidate.id !== sid && candidate.drawable) cands.push(candidate.drawable);
    }
  }

  const step = Math.max(
    1,
    Math.ceil(Math.sqrt((bounds.width * bounds.height) / SAMPLES)),
  );
  const candidateCount = cands.length;
  let R = 0;
  let G = 0;
  let B = 0;
  let n = 0;
  let missed = false;
  let sdReady = false;
  let stageD = null;
  let stageSample = null;

  for (let y = bounds.bottom; y <= bounds.top; y += step) {
    for (let x = bounds.left; x <= bounds.right; x += step) {
      point[0] = x;
      point[1] = y;
      if (!drawable.isTouching(point)) continue;

      let pr = 0;
      let pg = 0;
      let pb = 0;
      let a = 1;
      for (let k = 0; k < candidateCount; k++) {
        sampleColor(point, cands[k], tmp);
        pr += tmp[0] * a;
        pg += tmp[1] * a;
        pb += tmp[2] * a;
        a *= 1 - tmp[3] / 255;
        if (a === 0) break;
      }
      if (a > 0) {
        const cx = Math.min(CW - 1, Math.max(0, ((x + W / 2) / CELL) | 0));
        const cy = Math.min(CH - 1, Math.max(0, ((H / 2 - y) / CELL) | 0));
        const i = cy * CW + cx;
        if (!filled[i]) {
          missed = true;
          if (!sdReady) {
            stageD = stageDrawable();
            if (stageD) {
              stageD.updateCPURenderAttributes();
              stageSample = stageD.constructor.sampleColor4b;
            }
            sdReady = true;
          }
          fillIdx(i, stageD, stageSample);
        }
        pr += data[i * 3] * a;
        pg += data[i * 3 + 1] * a;
        pb += data[i * 3 + 2] * a;
      }
      R += pr;
      G += pg;
      B += pb;
      n++;
    }
  }

  if (missed) {
    // tell the idle scanner to fill the area around this sprite next
    if (hot.size >= MAX_HOT) hot.delete(hot.keys().next().value);
    const toX = (v) => Math.min(CW - 1, Math.max(0, ((v + W / 2) / CELL) | 0));
    const toY = (v) => Math.min(CH - 1, Math.max(0, ((H / 2 - v) / CELL) | 0));
    hot.set(id, {
      x0: toX(bounds.left - HOT_PAD),
      x1: toX(bounds.right + HOT_PAD),
      y0: toY(bounds.top + HOT_PAD),
      y1: toY(bounds.bottom - HOT_PAD),
    });
  }

  if (!n) return "";
  return (
    "#" +
    hex(Math.round(R / n)) +
    hex(Math.round(G / n)) +
    hex(Math.round(B / n))
  );
}
