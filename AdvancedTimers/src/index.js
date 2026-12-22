import { start } from "./blocks/start.js";
import { elapsed } from "./blocks/elapsed.js";
import { timeThis } from "./blocks/timeThis.js";
import { last } from "./blocks/last.js";
import { isRunning } from "./blocks/isRunning.js";
import { deleteTimer } from "./blocks/deleteTimer.js";

export { setup } from "./setup.js";

export const blocks = {
  start,
  elapsed,
  timeThis,
  last,
  isRunning,
  deleteTimer,
};
