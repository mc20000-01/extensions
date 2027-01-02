import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("Assets", async (t) => {
  const env = await loadExtension("Assets");
  const runtime = env.runtime;
  const vm = env.vm;
  const stage = runtime.getTargetForStage();
  const costumeName = { value: "costume1" };
  const soundName = { value: "pop" };
  const hero = {
    id: "hero",
    drawableID: 1,
    isStage: false,
    isOriginal: true,
    sprite: {
      name: "Hero",
      costumes: [{ name: "costume1", asset: { data: null } }, { name: "costume2", asset: { data: null } }],
      sounds: [{ name: "pop", asset: { data: null } }],
      clones: [],
    },
    getCostumeIndexByName(name) {
      return this.sprite.costumes.findIndex((costume) => costume.name === name);
    },
    renameCostume(index, name) {
      this.sprite.costumes[index].name = name;
    },
    deleteCostume(index) {
      this.sprite.costumes.splice(index, 1);
    },
    renameSound(index, name) {
      this.sprite.sounds[index].name = name;
    },
    deleteSound(index) {
      this.sprite.sounds.splice(index, 1);
    },
  };
  costumeName.value = "costume1";
  soundName.value = "pop";
  runtime.targets.push(hero);
  vm.editingTarget = hero;
  let deletedSprite = "";
  let addedSprites = [];
  vm.deleteSprite = (id) => {
    deletedSprite = id;
  };
  vm.addSprite = async (buffer) => {
    addedSprites.push(buffer);
  };
  vm.exportSprite = async () => new Uint8Array([1, 2, 3]).buffer;
  vm.extensionManager._loadedExtensions = new Map([["fetch", {}], ["assets", {}]]);
  vm.toJSON = () =>
    JSON.stringify({
      targets: [{ name: "Stage" }, { name: "Hero", variables: { score: 7 } }],
    });
  runtime.isPackaged = false;
  if (!globalThis.alert && !env.sandbox.alert) env.sandbox.alert = () => {};
  const util = { target: hero };

  t.deepEq(JSON.parse(env.instance.allSprites()), ["Hero"], "all sprites");
  t.deepEq(JSON.parse(env.instance.allCostumes({}, util)), ["costume1", "costume2"], "all costumes");
  t.deepEq(JSON.parse(env.instance.allSounds({}, util)), ["pop"], "all sounds");

  env.instance.renameCostume({ COSTUME: "costume1", NAME: "renamed" }, util);
  t.eq(hero.sprite.costumes[0].name, "renamed", "rename costume");
  env.instance.renameSound({ SOUND: "pop", NAME: "click" }, util);
  t.eq(hero.sprite.sounds[0].name, "click", "rename sound");
  env.instance.deleteCostume({ COSTUME: "costume2" }, util);
  t.eq(hero.sprite.costumes.length, 1, "delete costume");
  env.instance.deleteSound({ SOUND: "click" }, util);
  t.eq(hero.sprite.sounds.length, 0, "delete sound");

  t.eq(env.instance.renameSprite({ TARGET: "myself", NAME: "Hero2" }, util), "", "rename sprite");
  t.eq(hero.sprite.name, "Hero2", "sprite renamed");
  env.instance.deleteSprite({ TARGET: "Hero2" }, util);
  t.eq(deletedSprite, "hero", "sprite deleted");

  t.eq(JSON.parse(env.instance.projectInfo({ INFO: "sprites" })), 1, "project sprite count");
  t.eq(JSON.parse(env.instance.projectInfo({ INFO: "costumes" })), 1, "project costume count");
  t.eq(JSON.parse(env.instance.projectInfo({ INFO: "targets" })), 2, "project target count");
  t.deepEq(JSON.parse(env.instance.projectInfo({ INFO: "extensions" })), ["fetch", "assets"], "loaded extensions");
  t.eq(env.instance.projectJSONAt({ PATH: "targets[1].variables.score" }), 7, "project JSON path");
  t.eq(env.instance.projectJSONAt({ PATH: "targets[9].name" }), "", "missing JSON path");

  hero.sprite.name = "Hero";
  await env.instance.keepThisSprite({}, util);
  t.deepEq(JSON.parse(env.instance.keptSprites()), ["Hero"], "kept sprite stored");
  await env.instance.addKeptSprite({ NAME: "Hero" });
  t.eq(addedSprites.length, 1, "kept sprite added");
  t.deepEq([...new Uint8Array(addedSprites[0])], [1, 2, 3], "kept buffer kept");
  env.instance.removeKeptSprite({ NAME: "Hero" });
  t.deepEq(JSON.parse(env.instance.keptSprites()), [], "kept sprite removed");
  await env.instance.keepThisSprite({}, util);
  env.instance.clearKeptSprites();
  t.deepEq(JSON.parse(env.instance.keptSprites()), [], "kept sprites cleared");
  env.close();
});
