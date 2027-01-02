// Menu items for VM Tools

export function vmInfoTypes() {
  return [
    "version",
    "mod",
    "renderer",
    "targets",
    "extensions",
    "compiler",
    "frameCount",
    "timer",
  ];
}

export function vmMods() {
  return [
    "turboWarp",
    "penguinMod",
    "mistWarp",
    "metaWarp",
    "phosphor",
    "forkphorus",
    "scratch3",
  ];
}

export function embeddedMods() {
  return [
    "turboWarp",
    "penguinMod",
    "mistWarp",
  ];
}

export function captureModes() {
  return [
    "canvas",
    "renderer",
    "fullscreen",
  ];
}

export function exportFormats() {
  return [
    "png",
    "jpeg",
    "webp",
    "json",
    "rgba-base64",
  ];
}

export function fractureTargets() {
  return [
    "mistium-fracture",
    "turboWarp",
    "penguinMod",
    "custom",
  ];
}

export function modFeatures() {
  return [
    "customDropdowns",
    "dynamicMenus",
    "unsandboxed",
    "compiler",
    "webGL",
    "extensions",
    "maxClones",
    "maxLists",
  ];
}