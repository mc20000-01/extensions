import { start } from "./blocks/start.js";
import { elapsed } from "./blocks/elapsed.js";
import { pauseTimer } from "./blocks/pauseTimer.js";
import { resumeTimer } from "./blocks/resumeTimer.js";
import { nowIn } from "./blocks/nowIn.js";
import { timeThis } from "./blocks/timeThis.js";
import { timeThisAvg } from "./blocks/timeThisAvg.js";
import { last } from "./blocks/last.js";
import { isRunning } from "./blocks/isRunning.js";
import { deleteTimer } from "./blocks/deleteTimer.js";
import { timerText } from "./blocks/timerText.js";
import { lastText } from "./blocks/lastText.js";
import { formatTime } from "./blocks/formatTime.js";

export { setup } from "./setup.js";

export const blocks = {
  start,
  elapsed,
  pauseTimer,
  resumeTimer,
  nowIn,
  timeThis,
  timeThisAvg,
  last,
  isRunning,
  deleteTimer,
  timerText,
  lastText,
  formatTime,
};
