import { runCommand } from "./blocks/runCommand.js";
import { runCommandAsync } from "./blocks/runCommandAsync.js";
import { whenOutput } from "./blocks/whenOutput.js";
import { lastOutputBlock } from "./blocks/lastOutputBlock.js";
import { lastErrorBlock } from "./blocks/lastErrorBlock.js";
import { lastExitCodeBlock } from "./blocks/lastExitCodeBlock.js";
import { lastCommandBlock } from "./blocks/lastCommandBlock.js";
import { lastDurationBlock } from "./blocks/lastDurationBlock.js";
import { requestRunningBlock } from "./blocks/requestRunningBlock.js";
import { isBridgeOnline } from "./blocks/isBridgeOnline.js";
import { bridgeUrlBlock } from "./blocks/bridgeUrlBlock.js";
import { clearOutputBlock } from "./blocks/clearOutputBlock.js";
import { setBridgeUrlBlock } from "./blocks/setBridgeUrlBlock.js";
import { setTimeoutBlock } from "./blocks/setTimeoutBlock.js";
import { setBridgePasswordBlock } from "./blocks/setBridgePasswordBlock.js";
import { resetBridge } from "./blocks/resetBridge.js";
import { downloadServer, downloadRequirements } from "./methods.js";

export { setup } from "./setup.js";

export const blocks = {
  runCommand,
  runCommandAsync,
  whenOutput,
  lastOutputBlock,
  lastErrorBlock,
  lastExitCodeBlock,
  lastCommandBlock,
  lastDurationBlock,
  requestRunningBlock,
  isBridgeOnline,
  bridgeUrlBlock,
  clearOutputBlock,
  setBridgeUrlBlock,
  setTimeoutBlock,
  setBridgePasswordBlock,
  resetBridge,
};

export const methods = {
  downloadServer,
  downloadRequirements,
};
