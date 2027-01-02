import { loadExtension, FakeDocument } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("SandUI", async (t) => {
  const doc = new FakeDocument();
  const stageCanvas = doc.createElement("canvas");
  stageCanvas.width = 480;
  stageCanvas.height = 360;
  stageCanvas._rect = { left: 10, top: 20, width: 480, height: 360 };
  const renderer = { canvas: stageCanvas };
  const observerInstances = [];
  class TrackingObserver {
    constructor(callback) {
      this.callback = callback;
      this.targets = [];
      observerInstances.push(this);
    }
    observe(target, options) {
      this.targets.push({ target, options });
    }
    unobserve() {}
    disconnect() {
      this.targets = [];
    }
    trigger() {
      this.callback([], this);
    }
  }
  let intervalCalls = 0;
  const env = await loadExtension("SandUI", {
    renderer,
    globals: {
      ResizeObserver: TrackingObserver,
      MutationObserver: TrackingObserver,
      setInterval: (...args) => {
        intervalCalls += 1;
        return 1;
      },
    },
  });
  const ext = env.instance;
  const overlay = env.dom.getElementById("__ui_extension_overlay__");

  t.ok(overlay, "overlay created");
  t.eq(intervalCalls, 0, "no permanent interval polling");
  t.eq(ext.stageSize({ DIM: "width" }), 480, "stage width block");
  t.eq(ext.stageSize({ DIM: "height" }), 360, "stage height block");
  t.eq(ext.getMod(), "scratch3", "host mod detected");
  t.eq(ext.isMod({ MOD: "scratch3" }), true, "host mod match");
  t.eq(ext.isMod({ MOD: "turbowarp" }), false, "other mod rejected");

  // Event-driven sync: only events queue animation frames.
  ext.addUI({ TYPE: "label", ID: "lbl", X: 1, Y: 2, W: 100, H: 20, TEXT: "hello", COLOR: "#ff0000" });
  t.eq(ext.getUIValue({ ID: "lbl" }), "hello", "label initial value");
  t.eq(env.sandbox.__rafQueue.size, 0, "adding UI schedules no frame");
  t.ok(observerInstances.length >= 1, "stage observers attached");
  env.window.dispatchEvent({ type: "resize" });
  t.eq(env.sandbox.__rafQueue.size, 1, "resize schedules one frame");
  env.emit("STAGE_SIZE_CHANGED");
  t.eq(env.sandbox.__rafQueue.size, 1, "duplicate events stay batched");
  env.flushRaf();
  t.eq(env.sandbox.__rafQueue.size, 0, "frame flushed");
  const resizeObserver = observerInstances.find((observer) =>
    observer.targets.some((entry) => entry.target === stageCanvas),
  );
  t.ok(resizeObserver, "resize observer watches the stage canvas");
  resizeObserver.trigger();
  t.eq(env.sandbox.__rafQueue.size, 1, "observer callback schedules sync");
  env.flushRaf();

  env.runtime.stageWidth = 640;
  env.runtime.stageHeight = 480;
  stageCanvas._rect = { left: 5, top: 6, width: 320, height: 240 };
  env.window.dispatchEvent({ type: "resize" });
  env.flushRaf();
  t.eq(overlay.style.left, "5px", "overlay left synced");
  t.eq(overlay.style.top, "6px", "overlay top synced");
  t.eq(overlay.style.width, "640px", "overlay width synced");
  t.eq(overlay.style.height, "480px", "overlay height synced");
  t.eq(overlay.style.transform, "scale(0.5, 0.5)", "overlay scale synced");

  // Many elements stay addressable and movable.
  for (let i = 0; i < 80; i += 1) {
    ext.addUI({ TYPE: "label", ID: `bulk${i}`, X: i, Y: i, W: 20, H: 10, TEXT: `v${i}`, COLOR: "#ffffff" });
  }
  ext.moveUI({ ID: "bulk79", X: 200, Y: 120, W: 30, H: 12 });
  t.eq(ext.getUIValue({ ID: "bulk79" }), "v79", "bulk element retained");
  ext.removeUI({ ID: "bulk79" });
  t.eq(ext.getUIValue({ ID: "bulk79" }), "", "bulk element removed");

  // Basic element updates, visibility, clicking and clearing.
  ext.setUIText({ ID: "lbl", TEXT: "updated" });
  t.eq(ext.getUIValue({ ID: "lbl" }), "updated", "label text updated");
  ext.setUIValue({ ID: "lbl", VALUE: "val" });
  t.eq(ext.getUIValue({ ID: "lbl" }), "val", "label value updated");
  const labelElement = overlay.querySelectorAll("div").find((el) => el.textContent === "val");
  t.ok(labelElement, "label element present");
  ext.hideUI({ ID: "lbl" });
  t.eq(labelElement.style.display, "none", "hide UI");
  ext.showUI({ ID: "lbl" });
  t.eq(labelElement.style.display, "", "show UI");

  ext.addUI({ TYPE: "button", ID: "btn", X: 0, Y: 0, W: 80, H: 30, TEXT: "go", COLOR: "#00ff00" });
  const button = overlay.querySelectorAll("button").find((el) => el.textContent === "go");
  t.ok(button, "button element present");
  t.eq(ext.uiChanged({ ID: "btn" }), false, "button not changed before click");
  button.click();
  t.eq(ext.uiChanged({ ID: "btn" }), true, "button click sets changed");
  t.eq(ext.uiChanged({ ID: "btn" }), false, "changed flag consumed");
  t.eq(ext.getUIValue({ ID: "btn" }), true, "button value true");

  // Terminal line cap and scroll batching.
  ext.addUI({ TYPE: "terminal", ID: "console", X: 0, Y: 100, W: 300, H: 150, TEXT: "", COLOR: "#ffffff" });
  const form = overlay.querySelector("form");
  t.ok(form, "terminal form present");
  const terminalElement = form.parentElement;
  const log = terminalElement.childNodes[0];
  log.scrollHeight = 500;
  log.scrollTop = 0;
  ext.clearTerminal({ ID: "console" });
  ext.setTerminalMode({ ID: "console", MODE: "plain" });
  for (let i = 1; i <= 600; i += 1) {
    ext.appendUI({ ID: "console", TEXT: `line ${i}` });
  }
  t.eq(log.childNodes.length, 500, "terminal keeps default 500 lines");
  t.eq(log.firstChild.textContent, "line 101", "oldest lines trimmed");
  t.eq(log.lastChild.textContent, "line 600", "newest line kept");
  t.eq(env.sandbox.__rafQueue.size, 1, "scroll updates batched");
  env.flushRaf();
  t.eq(log.scrollTop, 500, "terminal scrolled once on frame");

  ext.setTerminalMaxLines({ ID: "console", COUNT: 50 });
  t.eq(log.childNodes.length, 50, "custom max lines trims immediately");
  t.eq(log.firstChild.textContent, "line 551", "custom trim keeps newest lines");
  env.flushRaf();
  ext.appendUI({ ID: "console", TEXT: "line 601" });
  t.eq(log.childNodes.length, 50, "custom max lines enforced on append");
  t.eq(log.firstChild.textContent, "line 552", "custom trim advances");
  t.eq(log.lastChild.textContent, "line 601", "new line appended");
  env.flushRaf();
  ext.setTerminalMaxLines({ ID: "console", COUNT: 0 });
  t.eq(log.childNodes.length, 50, "invalid max lines ignored");
  ext.setTerminalMaxLines({ ID: "console", COUNT: "abc" });
  t.eq(log.childNodes.length, 50, "non-numeric max lines ignored");

  // Re-rendering a terminal mode must not duplicate lines.
  ext.clearTerminal({ ID: "console" });
  ext.appendUI({ ID: "console", TEXT: "first" });
  ext.appendUI({ ID: "console", TEXT: "second" });
  t.eq(log.childNodes.length, 2, "two lines before mode change");
  ext.setTerminalMode({ ID: "console", MODE: "ansi" });
  t.eq(log.childNodes.length, 2, "mode change keeps line count");
  ext.appendUI({ ID: "console", TEXT: "\u001b[31mred\u001b[0m" });
  t.eq(log.childNodes.length, 3, "ansi line appended");
  t.eq(log.lastChild.textContent, "red", "ansi escapes rendered as text");
  t.ok(log.lastChild.firstChild && log.lastChild.firstChild.style.color, "ansi color span applied");
  ext.setTerminalMode({ ID: "console", MODE: "plain" });
  t.eq(log.childNodes.length, 3, "switching back keeps line count");
  ext.setTerminalMode({ ID: "console", MODE: "html" });
  ext.clearTerminal({ ID: "console" });
  ext.appendUI({ ID: "console", TEXT: "<b>bold</b><script>alert(1)</script>" });
  t.eq(log.childNodes.length, 1, "html line rendered");
  t.ok(log.firstChild.textContent.includes("bold"), "safe html kept");
  t.eq(log.firstChild.querySelectorAll("script").length, 0, "script element stripped");
  env.flushRaf();

  ext.removeUI({ ID: "lbl" });
  t.eq(ext.getUIValue({ ID: "lbl" }), "", "removed UI value gone");
  ext.clearUI();
  t.eq(overlay.children.length, 1, "clear UI leaves only canvas");
  env.close();
});
