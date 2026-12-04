import { runCommand } from "./blocks/runCommand.js";
import { runCommandAsync } from "./blocks/runCommandAsync.js";
import { whenOutput } from "./blocks/whenOutput.js";
import { lastOutputBlock } from "./blocks/lastOutputBlock.js";
import { lastErrorBlock } from "./blocks/lastErrorBlock.js";
import { lastExitCodeBlock } from "./blocks/lastExitCodeBlock.js";
import { requestRunningBlock } from "./blocks/requestRunningBlock.js";
import { clearOutputBlock } from "./blocks/clearOutputBlock.js";
import { setBridgeUrlBlock } from "./blocks/setBridgeUrlBlock.js";

export { setup } from "./setup.js";

export const blocks = {
  runCommand,
  runCommandAsync,
  whenOutput,
  lastOutputBlock,
  lastErrorBlock,
  lastExitCodeBlock,
  requestRunningBlock,
  clearOutputBlock,
  setBridgeUrlBlock,
};
