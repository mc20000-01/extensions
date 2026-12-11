import { connect } from "./blocks/connect.js";
import { disconnect } from "./blocks/disconnect.js";
import { isConnected } from "./blocks/isConnected.js";
import { padstationUrl } from "./blocks/padstationUrl.js";
import { checkServer } from "./blocks/checkServer.js";
import { isOnline } from "./blocks/isOnline.js";
import { pointerMode } from "./blocks/pointerMode.js";
import { hasPressure } from "./blocks/hasPressure.js";
import { lastErrorBlock } from "./blocks/lastErrorBlock.js";
import { penX } from "./blocks/penX.js";
import { penY } from "./blocks/penY.js";
import { stageX } from "./blocks/stageX.js";
import { stageY } from "./blocks/stageY.js";
import { pressure } from "./blocks/pressure.js";
import { isDown } from "./blocks/isDown.js";
import { tool } from "./blocks/tool.js";
import { lastEventType } from "./blocks/lastEventType.js";
import { lastSequence } from "./blocks/lastSequence.js";
import { eventCountBlock } from "./blocks/eventCountBlock.js";
import { resetPointer } from "./blocks/resetPointer.js";
import { whenPointer } from "./blocks/whenPointer.js";
import { whenDown } from "./blocks/whenDown.js";
import { whenUp } from "./blocks/whenUp.js";
import { whenMove } from "./blocks/whenMove.js";

export { setup } from "./setup.js";

export const blocks = {
  connect,
  disconnect,
  isConnected,
  padstationUrl,
  checkServer,
  isOnline,
  pointerMode,
  hasPressure,
  lastErrorBlock,
  penX,
  penY,
  stageX,
  stageY,
  pressure,
  isDown,
  tool,
  lastEventType,
  lastSequence,
  eventCountBlock,
  resetPointer,
  whenPointer,
  whenDown,
  whenUp,
  whenMove,
};
