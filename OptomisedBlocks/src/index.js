import { allAtOnce } from "./blocks/allAtOnce.js";
import { atEnd } from "./blocks/atEnd.js";
import { add } from "./blocks/add.js";
import { rm } from "./blocks/rm.js";
import { rmRange } from "./blocks/rmRange.js";
import { clear } from "./blocks/clear.js";
import { count } from "./blocks/count.js";
import { run } from "./blocks/run.js";
import { runMany } from "./blocks/runMany.js";
import { queueFn } from "./blocks/queueFn.js";
import { addInDef } from "./blocks/addInDef.js";
import { rmInDef } from "./blocks/rmInDef.js";
import { clearInDef } from "./blocks/clearInDef.js";
import { deleteFunction } from "./blocks/deleteFunction.js";
import { functionList } from "./blocks/functionList.js";
import { setDefaultRunMode } from "./blocks/setDefaultRunMode.js";
import { names, make, runModes } from "./methods.js";

export { setup } from "./setup.js";

export const blocks = {
  allAtOnce,
  atEnd,
  add,
  rm,
  rmRange,
  clear,
  count,
  run,
  runMany,
  queueFn,
  addInDef,
  rmInDef,
  clearInDef,
  deleteFunction,
  functionList,
  setDefaultRunMode,
};

export const methods = {
  names,
  make,
  runModes,
};
