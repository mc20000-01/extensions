import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("AdvancedTimers", async (t) => {
  let clock = 1000;
  const env = await loadExtension("AdvancedTimers", {
    globals: { performance: { now: () => clock } },
  });
  const ext = env.instance;

  ext.start({ NAME: "work" });
  t.eq(ext.isRunning({ NAME: "work" }), true, "running after start");
  t.close(ext.elapsed({ NAME: "work" }), 0, 1e-12, "elapsed initial");

  clock = 1250;
  t.close(ext.elapsed({ NAME: "work" }), 250, 1e-12, "elapsed ms");
  t.close(ext.elapsed({ NAME: "work", UNIT: "s" }), 0.25, 1e-12, "elapsed seconds");
  t.close(ext.elapsed({ NAME: "work", UNIT: "seconds" }), 0.25, 1e-12, "unit alias");

  ext.pauseTimer({ NAME: "work" });
  t.eq(ext.isRunning({ NAME: "work" }), false, "paused");
  clock = 2000;
  t.close(ext.elapsed({ NAME: "work" }), 250, 1e-12, "elapsed frozen while paused");
  ext.pauseTimer({ NAME: "work" });
  t.close(ext.elapsed({ NAME: "work" }), 250, 1e-12, "double pause keeps frozen");

  ext.resumeTimer({ NAME: "work" });
  t.eq(ext.isRunning({ NAME: "work" }), true, "resumed");
  clock = 2250;
  t.close(ext.elapsed({ NAME: "work" }), 500, 1e-12, "elapsed after resume");
  t.eq(ext.timerText({ NAME: "work" }), "500.000 ms", "timer text");
  t.eq(ext.timerText({ NAME: "missing" }), "0 ns", "missing timer text");

  t.close(ext.nowIn({ UNIT: "s" }), 2.25, 1e-12, "now in seconds");

  const util = {
    stackFrame: {},
    branchStarted: 0,
    startBranch(branch) {
      util.branchStarted = branch;
    },
  };
  ext.timeThis({ NAME: "block" }, util);
  t.eq(util.branchStarted, 1, "timeThis starts branch");
  clock = 2275;
  ext.timeThis({ NAME: "block" }, util);
  t.close(ext.last({ NAME: "block" }), 25, 1e-12, "timeThis last");
  t.close(ext.last({ NAME: "block", UNIT: "s" }), 0.025, 1e-12, "last unit");
  t.eq(ext.lastText({ NAME: "block" }), "25.000 ms", "last text");

  t.eq(ext.formatTime({ VALUE: 1500, UNIT: "ms" }), "1.500 s", "format s");
  t.eq(ext.formatTime({ VALUE: 250, UNIT: "ms" }), "250.000 ms", "format ms");
  t.eq(ext.formatTime({ VALUE: 0.5, UNIT: "ms" }), "500.000 µs", "format us");
  t.eq(ext.formatTime({ VALUE: 0.0005, UNIT: "ms" }), "500.000 ns", "format ns");
  t.eq(ext.formatTime({ VALUE: "abc", UNIT: "ms" }), "abc", "format invalid");

  ext.deleteTimer({ NAME: "work" });
  t.eq(ext.isRunning({ NAME: "work" }), false, "deleted timer stops");
  t.eq(ext.elapsed({ NAME: "work" }), 0, "deleted timer elapsed");
  env.close();
});
