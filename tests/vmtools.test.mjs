import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("VMTools", async (t) => {
  const env = await loadExtension("VMTools", {
    globals: { innerWidth: 20, innerHeight: 10 },
  });
  const ext = env.instance;
  const util = { target: env.runtime.getTargetForStage() };
  const canvas = env.renderer.canvas;
  canvas.width = 4;
  canvas.height = 3;

  t.ok(ext.exportFormats().includes("rgba-base64"), "export format menu includes compact rgba");
  t.ok(ext.captureModes().includes("fullscreen"), "capture modes include fullscreen");
  t.eq(ext.getVMInfo({ INFO_TYPE: "targets" }), 1, "vm info target count");
  env.runtime.getTargetForStage().runtime = env.runtime;
  t.eq(ext.getRuntime({ PROP: "targets.length" }, util), 1, "runtime property access");

  ext.captureFrame({ FORMAT: "rgba-base64", MODE: "canvas" }, util);
  const compact = JSON.parse(ext.getFrameData({ FORMAT: "json" }, util));
  t.eq(compact.width, 4, "compact width");
  t.eq(compact.height, 3, "compact height");
  t.eq(compact.encoding, "base64", "compact encoding marker");
  t.eq(compact.format, "rgba", "compact pixel format");
  t.eq(typeof compact.data, "string", "compact data is a string");
  const compactBytes = Buffer.from(compact.data, "base64");
  t.eq(compactBytes.length, 4 * 3 * 4, "compact data decodes to RGBA bytes");
  t.ok(/^A+$/.test(compact.data), "zero pixels encode to base64 A runs");

  ext.captureFrame({ FORMAT: "json", MODE: "renderer" }, util);
  const raw = JSON.parse(ext.getFrameData({ FORMAT: "json" }, util));
  t.eq(raw.width, 4, "json width");
  t.eq(raw.height, 3, "json height");
  t.ok(Array.isArray(raw.data), "json data is an array");
  t.eq(raw.data.length, 48, "json data length");
  t.ok(raw.data.every((value) => value === 0), "json pixels preserved");

  ext.captureFrame({ FORMAT: "png", MODE: "canvas" }, util);
  const dataUrl = ext.getFrameData({ FORMAT: "text" }, util);
  t.ok(dataUrl.startsWith("data:image/png;base64,"), "png data URL");
  t.eq(JSON.parse(ext.getFrameData({ FORMAT: "json" }, util)).dataUrl, dataUrl, "data URL wrapped in json");

  ext.captureFrame({ FORMAT: "rgba-base64", MODE: "fullscreen" }, util);
  const full = JSON.parse(ext.getFrameData({ FORMAT: "json" }, util));
  t.eq(full.width, 20, "fullscreen width");
  t.eq(full.height, 10, "fullscreen height");
  t.eq(Buffer.from(full.data, "base64").length, 20 * 10 * 4, "fullscreen compact byte length");

  env.sandbox.innerWidth = 30;
  env.sandbox.innerHeight = 15;
  ext.captureFrame({ FORMAT: "rgba-base64", MODE: "fullscreen" }, util);
  const resized = JSON.parse(ext.getFrameData({ FORMAT: "json" }, util));
  t.eq(resized.width, 30, "fullscreen canvas resized width");
  t.eq(resized.height, 15, "fullscreen canvas resized height");
  t.eq(Buffer.from(resized.data, "base64").length, 30 * 15 * 4, "resized compact byte length");

  ext.captureFrame({ FORMAT: "jpeg", MODE: "fullscreen" }, util);
  t.ok(ext.getFrameData({ FORMAT: "text" }, util).startsWith("data:image/jpeg;base64,"), "fullscreen jpeg data URL");

  env.vm.renderer.canvas = null;
  t.eq(env.sandbox.__VM_TOOLS__.captureCanvas("rgba-base64"), null, "missing canvas returns null");
  ext.captureFrame({ FORMAT: "rgba-base64", MODE: "renderer" }, util);
  t.ok(
    ext.getFrameData({ FORMAT: "text" }, util).startsWith("data:image/jpeg;base64,"),
    "failed capture keeps previous frame",
  );
  env.close();
});
