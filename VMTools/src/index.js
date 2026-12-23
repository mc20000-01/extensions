import { getVMInfo } from "./blocks/getVMInfo.js";
import { getRuntime } from "./blocks/getRuntime.js";
import { captureFrame } from "./blocks/captureFrame.js";
import { getFrameData } from "./blocks/getFrameData.js";
import { startFrameRecording } from "./blocks/startFrameRecording.js";
import { stopFrameRecording } from "./blocks/stopFrameRecording.js";
import { getRecordedFrames } from "./blocks/getRecordedFrames.js";
import { inspectTarget } from "./blocks/inspectTarget.js";
import { listTargets } from "./blocks/listTargets.js";
import { getBlocksInTarget } from "./blocks/getBlocksInTarget.js";
import { evalInVM } from "./blocks/evalInVM.js";
import { runFractureReporter } from "./blocks/runFractureReporter.js";
import { compileToMod } from "./blocks/compileToMod.js";
import { checkModSupport } from "./blocks/checkModSupport.js";
import { getModRestrictions } from "./blocks/getModRestrictions.js";
import { adaptForMod } from "./blocks/adaptForMod.js";
import {
  setEmbeddedUrl,
  bootEmbeddedVM,
  runInVM,
  bootEmbeddedFractch,
  embedThisProject,
  loadEmbeddedProject,
  restartEmbeddedVM,
  stopEmbeddedVM,
  embeddedVMRunning,
  embeddedVMReady,
  embeddedVMMod,
  embeddedVMInfo,
  embeddedVMLastError,
  requestEmbeddedCapture,
  embeddedStageImage,
} from "./blocks/embedded.js";
import {
  vmInfoTypes,
  vmMods,
  embeddedMods,
  captureModes,
  exportFormats,
  fractureTargets,
  modFeatures,
} from "./methods.js";

export { setup } from "./setup.js";

export const blocks = {
  getVMInfo,
  getRuntime,
  captureFrame,
  getFrameData,
  startFrameRecording,
  stopFrameRecording,
  getRecordedFrames,
  inspectTarget,
  listTargets,
  getBlocksInTarget,
  evalInVM,
  runFractureReporter,
  compileToMod,
  checkModSupport,
  getModRestrictions,
  adaptForMod,
  setEmbeddedUrl,
  bootEmbeddedVM,
  runInVM,
  bootEmbeddedFractch,
  embedThisProject,
  loadEmbeddedProject,
  restartEmbeddedVM,
  stopEmbeddedVM,
  embeddedVMRunning,
  embeddedVMReady,
  embeddedVMMod,
  embeddedVMInfo,
  embeddedVMLastError,
  requestEmbeddedCapture,
  embeddedStageImage,
};

export const methods = {
  vmInfoTypes,
  vmMods,
  embeddedMods,
  captureModes,
  exportFormats,
  fractureTargets,
  modFeatures,
};