import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../ext/${name}`, import.meta.url), "utf8");
const unwrap = (source) => {
  const text = source.replace(/\r\n/g, "\n");
  const marker = '"use strict";';
  const start = text.indexOf(marker);
  const end = text.lastIndexOf("})(Scratch);");
  if (start === -1 || end === -1) throw new Error("Extension source is missing its IIFE wrapper");
  return text.slice(start + marker.length, end).trim();
};
const indent = (text, spaces) =>
  text
    .split("\n")
    .map((line) => (line ? " ".repeat(spaces) + line : line))
    .join("\n");

const utils = unwrap(read("utils.js"));
const data = unwrap(read("data.js"));
const index = unwrap(read("index.js"));
const helpersStart = index.indexOf("const { defaults, readSync, readBattery } = core;");
const helpersEnd = index.indexOf("class BrowserDataExtension");
if (helpersStart === -1 || helpersEnd === -1) {
  throw new Error("Extension source layout changed");
}
const helpers = index.slice(helpersStart, helpersEnd).trim();

export const setup = `
const api = (() => {
  {
${indent(utils, 4)}
  }
  {
${indent(data, 4)}
  }

  const extensions = Scratch.extensions;
  const core = extensions.browserDataCore;
${indent(helpers, 2)}

  const register = extensions.register.bind(extensions);
  extensions.register = (extension) => {
    const getInfo = extension.getInfo.bind(extension);
    extension.getInfo = () => ({ ...getInfo(), id: "browserData" });
    return register(extension);
  };

  return {
    windowMetric: (args) => {
      const key = pick(args && args.METRIC, windowMetrics);
      return numeric(windowKeys[key] || key);
    },
    screenMetric: (args) => numeric(screenKeys[pick(args && args.METRIC, screenItems)]),
    screenOrientation: () => text("screenOrientation"),
    navigatorText: (args) => text(pick(args && args.PROPERTY, navigatorTextItems)),
    navigatorNumber: (args) => numeric(pick(args && args.PROPERTY, navigatorNumberItems)),
    isOnline: () => flag("onLine"),
    browserInfo: (args) => text(browserKeys[pick(args && args.PROPERTY, browserItems)]),
    osInfo: (args) => text(osKeys[pick(args && args.PROPERTY, osItems)]),
    deviceType: () => text("deviceType"),
    connectionEffectiveType: () => text("effectiveType"),
    connectionNumber: (args) => numeric(pick(args && args.PROPERTY, connectionItems)),
    isSaveData: () => flag("saveData"),
    isDarkMode: () => flag("darkMode"),
    isReducedMotion: () => flag("reducedMotion"),
    isTouch: () => flag("touch"),
    isCoarsePointer: () => flag("pointerCoarse"),
    isFinePointer: () => flag("pointerFine"),
    timeZone: () => text("timeZone"),
    performanceNow: () => numeric("performanceNow"),
    visibilityState: () => text("visibilityState"),
    isHidden: () => flag("hidden"),
    isFullscreen: () => flag("fullscreen"),
    batteryNumber: (args) => batteryValue(batteryKeys[pick(args && args.PROPERTY, batteryItems)]),
    isBatteryCharging: () => batteryCharging(),
    refreshBrowserData: () => refresh(),
    openDownloadsPage: (args) => runOpenDownloads(args && args.VARIANT),
  };
})();
`;

export const blocks = {
  windowMetric: (args) => api.windowMetric(args),
  screenMetric: (args) => api.screenMetric(args),
  screenOrientation: () => api.screenOrientation(),
  navigatorText: (args) => api.navigatorText(args),
  navigatorNumber: (args) => api.navigatorNumber(args),
  isOnline: () => api.isOnline(),
  browserInfo: (args) => api.browserInfo(args),
  osInfo: (args) => api.osInfo(args),
  deviceType: () => api.deviceType(),
  connectionEffectiveType: () => api.connectionEffectiveType(),
  connectionNumber: (args) => api.connectionNumber(args),
  isSaveData: () => api.isSaveData(),
  isDarkMode: () => api.isDarkMode(),
  isReducedMotion: () => api.isReducedMotion(),
  isTouch: () => api.isTouch(),
  isCoarsePointer: () => api.isCoarsePointer(),
  isFinePointer: () => api.isFinePointer(),
  timeZone: () => api.timeZone(),
  performanceNow: () => api.performanceNow(),
  visibilityState: () => api.visibilityState(),
  isHidden: () => api.isHidden(),
  isFullscreen: () => api.isFullscreen(),
  batteryNumber: (args) => api.batteryNumber(args),
  isBatteryCharging: () => api.isBatteryCharging(),
  refreshBrowserData: () => api.refreshBrowserData(),
  openDownloadsPage: (args) => api.openDownloadsPage(args),
};
