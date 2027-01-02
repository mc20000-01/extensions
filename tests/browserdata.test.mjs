import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("BrowserData", async (t) => {
  let batteryCalls = 0;
  let intlCalls = 0;
  const mediaQueries = new Map();
  const opened = [];
  const battery = {
    level: 0.8,
    charging: true,
    chargingTime: 120,
    dischargingTime: 0,
  };
  const navigator = {
    language: "en-GB",
    languages: ["en-GB", "en"],
    platform: "Linux x86_64",
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    hardwareConcurrency: 8,
    deviceMemory: 4,
    maxTouchPoints: 1,
    onLine: true,
    connection: { effectiveType: "4g", downlink: 10, rtt: 50, saveData: false },
    getBattery() {
      batteryCalls += 1;
      return Promise.resolve(battery);
    },
  };
  const CountingIntl = {
    DateTimeFormat: class {
      resolvedOptions() {
        intlCalls += 1;
        return { timeZone: "Test/Zone" };
      }
    },
  };
  const matchMedia = (query) => {
    if (!mediaQueries.has(query)) mediaQueries.set(query, 0);
    mediaQueries.set(query, mediaQueries.get(query) + 1);
    return { matches: query.includes("dark") || query.includes("coarse") };
  };
  const env = await loadExtension("BrowserData", {
    globals: {
      innerWidth: 1024,
      innerHeight: 768,
      outerWidth: 1100,
      outerHeight: 800,
      devicePixelRatio: 2,
      screen: {
        width: 1440,
        height: 900,
        availWidth: 1440,
        availHeight: 860,
        colorDepth: 24,
        orientation: { type: "landscape-primary", angle: 90 },
      },
      navigator,
      Intl: CountingIntl,
      matchMedia,
      performance: { now: () => 123.4 },
      visualViewport: { width: 1000, height: 700 },
      open(url, target, features) {
        opened.push({ url, target, features });
      },
    },
  });
  const ext = env.instance;

  t.eq(ext.windowMetric({ METRIC: "innerWidth" }), 1024, "window width");
  t.eq(ext.windowMetric({ METRIC: "devicePixelRatio" }), 2, "device pixel ratio");
  t.eq(ext.screenMetric({ METRIC: "width" }), 1440, "screen width");
  t.eq(ext.screenMetric({ METRIC: "availHeight" }), 860, "screen available height");
  t.eq(ext.screenOrientation(), "landscape-primary", "screen orientation");
  t.eq(ext.navigatorText({ PROPERTY: "language" }), "en-GB", "navigator language");
  t.eq(ext.navigatorText({ PROPERTY: "languages" }), "en-GB, en", "navigator languages");
  t.eq(ext.navigatorNumber({ PROPERTY: "hardwareConcurrency" }), 8, "hardware concurrency");
  t.eq(ext.browserInfo({ PROPERTY: "name" }), "Chrome", "browser name");
  t.eq(ext.browserInfo({ PROPERTY: "version" }), "120.0.0.0", "browser version");
  t.eq(ext.browserInfo({ PROPERTY: "engine" }), "Blink", "browser engine");
  t.eq(ext.osInfo({ PROPERTY: "name" }), "Linux", "os name");
  t.eq(ext.osInfo({ PROPERTY: "version" }), "", "os version");
  t.eq(ext.deviceType(), "desktop", "device type");
  t.close(ext.windowMetric({ METRIC: "aspectRatio" }), 1024 / 768, 1e-4, "window aspect ratio");
  t.close(ext.screenMetric({ METRIC: "aspectRatio" }), 1440 / 900, 1e-4, "screen aspect ratio");
  t.eq(ext.screenMetric({ METRIC: "orientationAngle" }), 90, "screen orientation angle");
  t.eq(ext.isOnline(), true, "online flag");
  t.eq(ext.connectionEffectiveType(), "4g", "connection type");
  t.eq(ext.connectionNumber({ PROPERTY: "rtt" }), 50, "connection rtt");
  t.eq(ext.isSaveData(), false, "save data flag");
  t.eq(ext.isDarkMode(), true, "dark mode");
  t.eq(ext.isReducedMotion(), false, "reduced motion");
  t.eq(ext.isTouch(), true, "touch from coarse pointer");
  t.eq(ext.isCoarsePointer(), true, "coarse pointer");
  t.eq(ext.isFinePointer(), false, "fine pointer");
  t.eq(ext.timeZone(), "Test/Zone", "time zone");
  t.close(ext.performanceNow(), 123.4, 1e-9, "performance now");
  t.eq(ext.visibilityState(), "visible", "visibility");
  t.eq(ext.isHidden(), false, "hidden flag");
  t.eq(ext.isFullscreen(), false, "fullscreen flag");

  t.eq(intlCalls, 1, "time zone created once");
  t.eq(mediaQueries.size, 4, "media queries cached per query");
  t.ok([...mediaQueries.values()].every((count) => count === 1), "each media query evaluated once");

  t.close(await ext.batteryNumber({ PROPERTY: "level" }), 0.8, 1e-12, "battery level");
  t.eq(await ext.isBatteryCharging(), true, "battery charging");
  t.close(await ext.batteryNumber({ PROPERTY: "chargingTime" }), 120, 1e-12, "battery charging time");
  t.eq(batteryCalls, 1, "getBattery promise reused");

  await ext.refreshBrowserData();
  t.close(ext.batteryNumber({ PROPERTY: "level" }), 0.8, 1e-12, "snapshot battery level");
  t.eq(ext.isBatteryCharging(), true, "snapshot charging");
  t.eq(ext.windowMetric({ METRIC: "innerWidth" }), 1024, "snapshot window width");

  ext.openDownloadsPage({ VARIANT: "multi-file" });
  t.eq(opened.length, 1, "downloads page opened");
  t.ok(opened[0].url.includes("variant=multifile"), "downloads variant query");
  t.eq(opened[0].target, "_blank", "downloads target");
  env.close();
});

await test("BrowserData mobile detection", async (t) => {
  const env = await loadExtension("BrowserData", {
    globals: {
      innerWidth: 390,
      innerHeight: 844,
      screen: {
        width: 390,
        height: 844,
        orientation: { type: "portrait-primary", angle: 0 },
      },
      navigator: {
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
        platform: "iPhone",
        maxTouchPoints: 5,
      },
    },
  });
  const ext = env.instance;
  t.eq(ext.browserInfo({ PROPERTY: "name" }), "Safari", "mobile browser name");
  t.eq(ext.browserInfo({ PROPERTY: "version" }), "17.1", "mobile browser version");
  t.eq(ext.browserInfo({ PROPERTY: "engine" }), "WebKit", "mobile browser engine");
  t.eq(ext.osInfo({ PROPERTY: "name" }), "iOS", "mobile os name");
  t.eq(ext.osInfo({ PROPERTY: "version" }), "17.1", "mobile os version");
  t.eq(ext.deviceType(), "mobile", "mobile device type");
  t.close(ext.windowMetric({ METRIC: "aspectRatio" }), 390 / 844, 1e-4, "portrait aspect ratio");
  env.close();
});
