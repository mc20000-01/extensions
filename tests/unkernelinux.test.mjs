import { loadExtension } from "../tools/test-harness.mjs";
import { test } from "./helpers.mjs";

await test("UnkernelLinux", async (t) => {
  const env = await loadExtension("UnkernelLinux");
  const ext = env.instance;

  const info = ext.getInfo();
  t.eq(info.id, "unkernellinux", "extension id");
  t.ok(info.menus.imgTypes.items.includes("rgba-base64"), "image type menu includes compact rgba");
  t.ok(info.menus.imgTypes.items.includes("json"), "image type menu keeps json");
  t.ok(info.menus.imgTypes.items.includes("ppm"), "image type menu keeps ppm");

  t.deepEq(JSON.parse(ext.linuxAllDistros()), ["alpine", "arch", "core", "debian", "debian:docker", "ubuntu"], "distro list");
  t.ok(ext.linuxDistroUrl({ NAME: "alpine" }).includes("http"), "default distro url");
  ext.setLinuxDistroUrlBlock({ NAME: "arch", URL: "https://example.test/arch.img" });
  t.eq(ext.linuxDistroUrl({ NAME: "arch" }), "https://example.test/arch.img", "custom distro url");
  t.eq(await ext.linuxWmStartCommand(), "", "wm start command requires a booted vm");
  t.ok(ext.linuxLastErrorBlock().includes("linux vm is not running"), "wm command sets error");
  t.eq(ext.linuxRunning(), false, "not running initially");
  t.eq(ext.linuxShellRunning(), false, "no shell initially");
  t.eq(ext.linuxTerminalOutput(), "", "terminal output empty");
  t.eq(ext.linuxDisk(), "kwdata", "default disk name");
  ext.setLinuxDisk({ NAME: "my disk!" });
  t.eq(ext.linuxDisk(), "my_disk_", "disk name sanitized");

  // Image paths fail safely before a VM is booted.
  for (const type of ["png", "jpeg", "webp", "ppm", "json", "rgba-base64"]) {
    t.eq(ext.linuxImage({ TYPE: type }), "", `image ${type} empty before boot`);
    t.ok(ext.linuxLastErrorBlock().includes("linux vm is not running"), `image ${type} sets error`);
  }
  t.eq(ext.linuxPixel({ X: 1, Y: 2 }), "", "pixel empty before boot");
  t.eq(ext.linuxFrameWidth(), 0, "frame width fallback before boot");
  t.eq(ext.linuxFrameHeight(), 0, "frame height fallback before boot");
  t.deepEq(JSON.parse(ext.linuxFrameInfo()), { width: 0, height: 0, hasFrame: false }, "frame info before boot");

  t.eq(await ext.linuxExec({ CMD: "echo hi" }), "", "exec without vm returns empty");
  t.ok(ext.linuxLastErrorBlock().includes("linux vm is not running"), "exec records error");
  t.eq(await ext.linuxExecJson({ CMD: "echo hi" }).then((text) => JSON.parse(text).ok), false, "exec json reports failure");
  await ext.linuxSendTerminal({ TEXT: "ls" });
  t.ok(ext.linuxLastErrorBlock().includes("linux vm is not running"), "send terminal requires vm");
  await ext.linuxRunLine({ TEXT: "ls" });
  t.ok(ext.linuxLastErrorBlock().includes("linux vm is not running"), "run line requires vm");
  t.eq(await ext.linuxOpfsDisks(), "[]", "opfs disk list empty without browser OPFS");
  t.ok(ext.linuxLastErrorBlock().length > 0, "opfs error recorded");

  t.eq(ext.linuxSoundStateBlock(), "off", "sound off state");
  t.deepEq(JSON.parse(ext.linuxMediaStatus()).sound.enabled, false, "media status sound disabled");
  t.eq(ext.linuxLastStderrBlock(), "", "last stderr empty");
  t.eq(ext.linuxLastExitCodeBlock(), "", "last exit code empty");
  ext.clearLinuxTerminal();
  t.eq(ext.linuxTerminalOutput(), "", "clear terminal keeps it empty");
  env.close();
});
