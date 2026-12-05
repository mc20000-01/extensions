import { make } from "./blocks/make.js";
import { edit } from "./blocks/edit.js";
import { remove } from "./blocks/remove.js";
import { read } from "./blocks/read.js";
import { lock } from "./blocks/lock.js";
import { authenticate } from "./blocks/authenticate.js";
import { deauth } from "./blocks/deauth.js";
import { setStorageMode } from "./blocks/setStorageMode.js";
import { exportDrives } from "./blocks/exportDrives.js";
import { importDrives } from "./blocks/importDrives.js";

export { setup } from "./setup.js";

export const blocks = {
  make,
  edit,
  remove,
  read,
  lock,
  authenticate,
  deauth,
  setStorageMode,
  exportDrives,
  importDrives,
};
