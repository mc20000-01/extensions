import {
  addSprite,
  addCostume,
  addSound,
  loadAndReplaceSprite,
  replaceSprite,
} from "./blocks/add.js";
import {
  keepSprite,
  keepThisSprite,
  removeKeptSprite,
  clearKeptSprites,
  keptSprites,
  addKeptSprite,
  addAllKeptSprites,
  saveKeptSprite,
} from "./blocks/keep.js";
import {
  renameSprite,
  deleteSprite,
  allSprites,
  spriteValue,
  saveSprite,
} from "./blocks/sprites.js";
import {
  renameCostume,
  renameSound,
  deleteCostume,
  deleteSound,
  allCostumes,
  allSounds,
  costumeData,
  soundData,
  costumeAtIndex,
  soundAtIndex,
  reorderCostume,
  reorderSound,
} from "./blocks/assets.js";
import {
  openProject,
  openProjectKeeping,
  loadProjectFromData,
  saveProject,
  projectValue,
  projectInfo,
  projectJSONAt,
} from "./blocks/project.js";
import { loadExtension, loadedExtensions } from "./blocks/extensions.js";
import { getTargets } from "./methods.js";

export { setup } from "./setup.js";

export const blocks = {
  addSprite,
  addCostume,
  addSound,
  loadAndReplaceSprite,
  replaceSprite,
  keepSprite,
  keepThisSprite,
  removeKeptSprite,
  clearKeptSprites,
  keptSprites,
  addKeptSprite,
  addAllKeptSprites,
  saveKeptSprite,
  renameSprite,
  deleteSprite,
  allSprites,
  spriteValue,
  saveSprite,
  renameCostume,
  renameSound,
  deleteCostume,
  deleteSound,
  allCostumes,
  allSounds,
  costumeData,
  soundData,
  costumeAtIndex,
  soundAtIndex,
  reorderCostume,
  reorderSound,
  openProject,
  openProjectKeeping,
  loadProjectFromData,
  saveProject,
  projectValue,
  projectInfo,
  projectJSONAt,
  loadExtension,
  loadedExtensions,
};

export const methods = {
  getTargets,
};
