import { make } from "./blocks/make.js";
import { edit } from "./blocks/edit.js";
import { remove } from "./blocks/remove.js";
import { read } from "./blocks/read.js";
import { exists } from "./blocks/exists.js";
import { lock } from "./blocks/lock.js";
import { authenticate } from "./blocks/authenticate.js";
import { deauth } from "./blocks/deauth.js";
import { setStorageMode } from "./blocks/setStorageMode.js";
import { exportDriveVFS } from "./blocks/exportDriveVFS.js";
import { importDriveVFS } from "./blocks/importDriveVFS.js";

export { setup } from "./setup.js";

export const blocks = {
  make,
  edit,
  remove,
  read,
  exists,
  lock,
  authenticate,
  deauth,
  setStorageMode,
  exportDriveVFS,
  importDriveVFS,
};
