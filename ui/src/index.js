import { getMod } from "./blocks/getMod.js";
import { isMod } from "./blocks/isMod.js";
import { stageSize } from "./blocks/stageSize.js";
import { showPanel } from "./blocks/showPanel.js";
import { setPanelText } from "./blocks/setPanelText.js";
import { panelClicked } from "./blocks/panelClicked.js";
import { hidePanel } from "./blocks/hidePanel.js";
import { drawShape } from "./blocks/drawShape.js";
import { clearOverlay } from "./blocks/clearOverlay.js";
import { showToast } from "./blocks/showToast.js";

export { setup } from "./setup.js";

export const blocks = {
  getMod,
  isMod,
  stageSize,
  showPanel,
  setPanelText,
  panelClicked,
  hidePanel,
  drawShape,
  clearOverlay,
  showToast,
};
