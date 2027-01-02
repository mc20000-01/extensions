import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("SenseColor", async (t) => {
  const env = await loadExtension("SenseColor");
  const renderer = env.renderer;
  const stageDrawable = {
    id: 0,
    skin: { id: "backdrop1" },
    constructor: {
      sampleColor4b(point, drawable, out) {
        out[0] = 200;
        out[1] = 100;
        out[2] = 50;
        out[3] = 255;
      },
    },
    updateCPURenderAttributes() {},
  };
  let spriteAlpha = 255;
  const spriteDrawable = {
    id: 1,
    skin: { id: "sprite1" },
    constructor: {
      sampleColor4b(point, drawable, out) {
        out[0] = 10;
        out[1] = 20;
        out[2] = 30;
        out[3] = spriteAlpha;
      },
    },
    updateCPURenderAttributes() {},
    isTouching(point) {
      return point[0] >= -10 && point[0] <= 10 && point[1] >= -10 && point[1] <= 10;
    },
  };
  renderer._allDrawables = [stageDrawable, spriteDrawable];
  renderer._visibleDrawList = [spriteDrawable];
  renderer._drawList = [spriteDrawable];
  renderer._touchingBounds = () => ({ left: -10, right: 10, bottom: -10, top: 10, width: 20, height: 20 });
  renderer._candidatesTouching = () => [{ id: 1, drawable: spriteDrawable }];
  env.runtime.getTargetForStage().effects = {};
  const util = { target: { drawableID: 1 } };

  const color = env.instance.colorUnder({}, util);
  t.ok(/^#[0-9a-f]{6}$/.test(color), "returns hex color");
  t.eq(color, "#0a141e", "opaque sprite color");
  env.instance.clear();
  t.eq(env.instance.coverage(), 0, "clear resets coverage");
  spriteAlpha = 128;
  const blended = env.instance.colorUnder({}, util);
  t.eq(blended, "#6e4637", "translucent sprite blends backdrop");
  t.ok(env.instance.coverage() > 0, "coverage records filled cells");
  env.instance.clear();
  t.eq(env.instance.coverage(), 0, "clear resets coverage after blend");

  env.renderer._touchingBounds = () => null;
  t.eq(env.instance.colorUnder({}, util), "", "no bounds returns empty");
  env.renderer._touchingBounds = () => ({ left: -10, right: 10, bottom: -10, top: 10, width: 20, height: 20 });
  env.renderer._allDrawables = [];
  t.eq(env.instance.colorUnder({}, util), "", "missing drawable returns empty");

  // Candidate scaling, sample count and compositing order.
  const originalIsTouching = spriteDrawable.isTouching;
  const originalBounds = env.renderer._touchingBounds;
  spriteDrawable.isTouching = () => true;
  env.renderer._touchingBounds = () => ({
    left: -200,
    right: 200,
    bottom: -150,
    top: 150,
    width: 400,
    height: 300,
  });
  let sampleCalls = 0;
  const targetConstructor = spriteDrawable.constructor;
  const originalSample = targetConstructor.sampleColor4b;
  // Scratch drawables share one constructor with a static sampleColor4b.
  targetConstructor.sampleColor4b = (point, drawable, out) => {
    sampleCalls += 1;
    out[0] = drawable.red;
    out[1] = drawable.green;
    out[2] = drawable.blue;
    out[3] = drawable.alpha;
  };
  const layer = (red, green, blue, alpha) => ({
    id: 2,
    red,
    green,
    blue,
    alpha,
    skin: { id: `layer-${red}-${green}-${blue}-${alpha}` },
    constructor: targetConstructor,
    updateCPURenderAttributes() {},
  });
  const blendExpected = (layers, backdrop) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 1;
    for (const [red, green, blue, alpha] of layers) {
      r += red * a;
      g += green * a;
      b += blue * a;
      a *= 1 - alpha / 255;
    }
    r += backdrop[0] * a;
    g += backdrop[1] * a;
    b += backdrop[2] * a;
    const hex2 = (v) => Math.round(v).toString(16).padStart(2, "0");
    return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  };
  const ordered = [
    layer(200, 0, 0, 128),
    layer(0, 200, 0, 128),
    layer(0, 0, 200, 128),
  ];
  env.renderer._allDrawables = [stageDrawable, spriteDrawable, ...ordered];
  env.renderer._candidatesTouching = () =>
    ordered.map((drawable, index) => ({ id: index + 2, drawable }));
  env.runtime.getTargetForStage().effects = {};
  env.instance.clear();
  sampleCalls = 0;
  const orderedColor = env.instance.colorUnder({}, util);
  t.eq(
    orderedColor,
    blendExpected(
      [
        [200, 0, 0, 128],
        [0, 200, 0, 128],
        [0, 0, 200, 128],
      ],
      [200, 100, 50],
    ),
    "candidate compositing order matches reference",
  );
  const reversed = [...ordered].reverse();
  env.renderer._candidatesTouching = () =>
    reversed.map((drawable, index) => ({ id: index + 2, drawable }));
  env.instance.clear();
  const reversedColor = env.instance.colorUnder({}, util);
  t.ok(orderedColor !== reversedColor, "candidate order changes blend");

  // Many translucent candidates: sample count is bounded per lookup.
  const many = Array.from({ length: 32 }, () => layer(100, 150, 200, 128));
  env.renderer._allDrawables = [stageDrawable, spriteDrawable, ...many];
  env.renderer._candidatesTouching = () =>
    many.map((drawable, index) => ({ id: index + 2, drawable }));
  env.instance.clear();
  sampleCalls = 0;
  env.instance.colorUnder({}, util);
  const translucentCalls = sampleCalls;
  t.ok(translucentCalls > 0, "translucent candidates sampled");
  t.ok(translucentCalls <= 300 * 32, "sample grid stays bounded");
  t.ok(translucentCalls >= 200 * 32, "large bounds reach sample cap");

  // An opaque front layer stops blending early.
  const opaque = [layer(1, 2, 3, 255), ...many];
  env.renderer._allDrawables = [stageDrawable, spriteDrawable, ...opaque];
  env.renderer._candidatesTouching = () =>
    opaque.map((drawable, index) => ({ id: index + 2, drawable }));
  env.instance.clear();
  sampleCalls = 0;
  const opaqueColor = env.instance.colorUnder({}, util);
  t.eq(opaqueColor, "#010203", "opaque front layer wins");
  t.ok(sampleCalls < translucentCalls, "opaque layer stops candidate loop early");
  targetConstructor.sampleColor4b = originalSample;
  spriteDrawable.isTouching = originalIsTouching;
  env.renderer._touchingBounds = originalBounds;
  env.close();
});
