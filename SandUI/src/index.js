import { getMod } from "./blocks/getMod.js";
import { isMod } from "./blocks/isMod.js";
import { stageSize } from "./blocks/stageSize.js";
import { addUI } from "./blocks/addUI.js";
import { setUIValue } from "./blocks/setUIValue.js";
import { getUIValue } from "./blocks/getUIValue.js";
import { uiChanged } from "./blocks/uiChanged.js";
import { removeUI } from "./blocks/removeUI.js";
import { clearUI } from "./blocks/clearUI.js";
import { setUIOptions } from "./blocks/setUIOptions.js";
import { setUIText } from "./blocks/setUIText.js";
import { appendUI } from "./blocks/appendUI.js";
import { clearTerminal } from "./blocks/clearTerminal.js";
import { setTerminalMode } from "./blocks/setTerminalMode.js";
import { setTerminalMaxLines } from "./blocks/setTerminalMaxLines.js";
import { setUITable } from "./blocks/setUITable.js";
import { setUITree } from "./blocks/setUITree.js";
import { moveUI } from "./blocks/moveUI.js";
import { setUIEnabled } from "./blocks/setUIEnabled.js";
import { showUI } from "./blocks/showUI.js";
import { hideUI } from "./blocks/hideUI.js";
import { showPanel } from "./blocks/showPanel.js";
import { setPanelText } from "./blocks/setPanelText.js";
import { panelClicked } from "./blocks/panelClicked.js";
import { hidePanel } from "./blocks/hidePanel.js";
import { drawShape } from "./blocks/drawShape.js";
import { clearOverlay } from "./blocks/clearOverlay.js";
import { showToast } from "./blocks/showToast.js";
import { showTooltip } from "./blocks/showTooltip.js";

export { setup } from "./setup.js";

export const blocks = {
  getMod,
  isMod,
  stageSize,
  addUI,
  setUIValue,
  getUIValue,
  uiChanged,
  removeUI,
  clearUI,
  setUIOptions,
  setUIText,
  appendUI,
  clearTerminal,
  setTerminalMode,
  setTerminalMaxLines,
  setUITable,
  setUITree,
  moveUI,
  setUIEnabled,
  showUI,
  hideUI,
  showPanel,
  setPanelText,
  panelClicked,
  hidePanel,
  drawShape,
  clearOverlay,
  showToast,
  showTooltip,
};
