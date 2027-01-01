export function setLinuxUrl(args) {
  try {
    setLinuxUrlValue(args.URL);
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxAllDistros() {
  return JSON.stringify(linuxDistroNames());
}

export function setLinuxDistroUrlBlock(args) {
  try {
    setLinuxDistroUrl(args.NAME, args.URL);
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxDistroUrl(args) {
  try {
    linuxLastError = "";
    return resolveLinuxDistro(args.NAME);
  } catch (err) {
    linuxLastError = errText(err);
    return "";
  }
}

export async function linuxWmStartCommand() {
  linuxLastError = "";
  try {
    return await getLinuxWmStartCommand();
  } catch (err) {
    linuxLastError = errText(err);
    return "";
  }
}

export async function bootLinux(args) {
  linuxLastError = "";
  try {
    await bootLinuxVm(
      Cast.toNumber(args.MEM),
      Cast.toNumber(args.W),
      Cast.toNumber(args.H),
      args.DISTRO,
    );
  } catch (err) {
    linuxLastError = errText(err);
    noteLinuxError(linuxLastError);
    linuxVm = null;
    linuxBooted = false;
    linuxShell = null;
    linuxShellRunning = false;
  }
}

export async function bootLinuxWithDisk(args) {
  linuxLastError = "";
  try {
    const disk = Cast.toString(args.DISK).trim();
    if (disk) linuxDiskName = safeLinuxDiskName(disk);
    await bootLinuxVm(
      Cast.toNumber(args.MEM),
      Cast.toNumber(args.W),
      Cast.toNumber(args.H),
      args.DISTRO,
      disk || linuxDiskName,
    );
  } catch (err) {
    linuxLastError = errText(err);
    noteLinuxError(linuxLastError);
    linuxVm = null;
    linuxBooted = false;
    linuxShell = null;
    linuxShellRunning = false;
  }
}

export function setLinuxDisk(args) {
  linuxDiskName = safeLinuxDiskName(args.NAME);
  linuxLastError = "";
}

export function linuxDisk() {
  return linuxDiskName;
}

export async function linuxOpfsDisks() {
  try {
    const disks = await listLinuxOpfsDisks();
    linuxLastError = "";
    return JSON.stringify(disks);
  } catch (err) {
    linuxLastError = errText(err);
    return "[]";
  }
}

export async function linuxOpfsDiskInfo(args) {
  try {
    const info = await getLinuxOpfsDiskInfo(args.NAME);
    linuxLastError = "";
    return JSON.stringify(info);
  } catch (err) {
    linuxLastError = errText(err);
    return JSON.stringify({ error: linuxLastError });
  }
}

export async function deleteLinuxOpfsDiskBlock(args) {
  try {
    await deleteLinuxOpfsDisk(args.NAME);
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export async function linuxOpfsAvailable() {
  try {
    const sdk = await loadLinuxSdk();
    if (typeof sdk.opfsBlocker === "function" && sdk.opfsBlocker()) return false;
    if (typeof sdk.opfsAvailable === "function") return await sdk.opfsAvailable();
    return false;
  } catch (err) {
    linuxLastError = errText(err);
    return false;
  }
}

export async function linuxOpfsStatus() {
  try {
    const status = await getLinuxOpfsStatus();
    linuxLastError = "";
    return JSON.stringify(status);
  } catch (err) {
    linuxLastError = errText(err);
    return JSON.stringify({ error: linuxLastError });
  }
}

export async function shutdownLinuxToSnapshot(args) {
  linuxLastError = "";
  try {
    await saveLinuxSnapshot(args.NAME);
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export async function resumeLinuxFromSnapshot(args) {
  linuxLastError = "";
  try {
    await restoreLinuxSnapshot(args.NAME);
  } catch (err) {
    linuxLastError = errText(err);
    noteLinuxError(linuxLastError);
    linuxVm = null;
    linuxBooted = false;
    linuxShell = null;
    linuxShellRunning = false;
  }
}

export async function linuxSnapshotExists(args) {
  try {
    const exists = await hasLinuxSnapshot(args.NAME);
    linuxLastError = "";
    return exists;
  } catch (err) {
    linuxLastError = errText(err);
    return false;
  }
}

export async function listLinuxSnapshotsBlock() {
  try {
    const snapshots = await listLinuxSnapshots();
    linuxLastError = "";
    return JSON.stringify(snapshots);
  } catch (err) {
    linuxLastError = errText(err);
    return "[]";
  }
}

export async function linuxSnapshotInfo(args) {
  try {
    const info = await getLinuxSnapshotInfo(args.NAME);
    linuxLastError = "";
    return JSON.stringify(info);
  } catch (err) {
    linuxLastError = errText(err);
    return JSON.stringify({ error: linuxLastError });
  }
}

export async function deleteLinuxSnapshotBlock(args) {
  try {
    await deleteLinuxSnapshot(args.NAME);
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export async function stopLinux() {
  try {
    await stopLinuxVm();
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxRunning() {
  return Boolean(linuxVm && linuxBooted);
}

export function linuxLastErrorBlock() {
  return linuxLastError;
}

export async function startLinuxShell(args) {
  linuxLastError = "";
  try {
    await startLinuxShellVm(Cast.toNumber(args.COLS), Cast.toNumber(args.ROWS));
  } catch (err) {
    linuxLastError = errText(err);
    noteLinuxError(linuxLastError);
  }
}

export function linuxShellRunning() {
  return Boolean(linuxShell && linuxShellRunning);
}

export async function linuxExec(args) {
  try {
    const result = await execLinuxCommand(Cast.toString(args.CMD));
    return result.stdout;
  } catch (err) {
    linuxLastError = errText(err);
    return "";
  }
}

export async function linuxExecJson(args) {
  try {
    const result = await execLinuxCommand(Cast.toString(args.CMD));
    return JSON.stringify({
      ok: true,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
    });
  } catch (err) {
    linuxLastError = errText(err);
    return JSON.stringify({
      ok: false,
      error: linuxLastError,
      stdout: linuxLastStdout,
      stderr: linuxLastStderr,
      exitCode: linuxLastExitCode,
    });
  }
}

export function linuxLastStderrBlock() {
  return linuxLastStderr;
}

export function linuxLastExitCodeBlock() {
  return linuxLastExitCode === null ? "" : String(linuxLastExitCode);
}

export async function linuxSendTerminal(args) {
  try {
    await sendLinuxTerminal(Cast.toString(args.TEXT));
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export async function linuxRunLine(args) {
  try {
    ensureLinuxVm();
    if (!linuxShell) await startLinuxShellVm(80, 24);
    await linuxShell.write(Cast.toString(args.TEXT) + "\n");
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxConsoleInput(args) {
  try {
    ensureLinuxVm().write(Cast.toString(args.TEXT).replace(/\\n/g, "\n"));
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxTerminalOutput() {
  return linuxTerminal;
}

export function clearLinuxTerminal() {
  linuxTerminal = "";
}

export function linuxResize(args) {
  try {
    const vm = ensureLinuxVm();
    const cols = clampInt(Cast.toNumber(args.COLS), 20, 300, 80);
    const rows = clampInt(Cast.toNumber(args.ROWS), 5, 120, 24);
    if (linuxShell) linuxShell.resize(cols, rows);
    else vm.resize(cols, rows);
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export async function linuxSound(args) {
  try {
    await applyLinuxSound(parseLinuxOnOff(args.STATE, true));
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxSoundStateBlock() {
  try {
    linuxLastError = "";
    return getLinuxMediaStatus().sound.state;
  } catch (err) {
    linuxLastError = errText(err);
    return "unavailable";
  }
}

export async function linuxSoundResume() {
  try {
    if (!linuxAudioOut && !linuxSoundEnabled) {
      throw new Error("linux sound is off");
    }
    const audio = await ensureLinuxAudioOut();
    if (typeof audio.resume === "function") audio.resume();
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export async function linuxMic(args) {
  try {
    await applyLinuxMic(parseLinuxOnOff(args.STATE, true));
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxMicStateBlock() {
  try {
    linuxLastError = "";
    return getLinuxMediaStatus().mic.state;
  } catch (err) {
    linuxLastError = errText(err);
    return "unavailable";
  }
}

export function linuxMicRetry() {
  try {
    if (linuxAudioIn && typeof linuxAudioIn.retry === "function") {
      linuxAudioIn.retry();
    }
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export async function linuxCamera(args) {
  try {
    await applyLinuxCamera(parseLinuxOnOff(args.STATE, true));
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxCameraStateBlock() {
  try {
    linuxLastError = "";
    return getLinuxMediaStatus().camera.state;
  } catch (err) {
    linuxLastError = errText(err);
    return "unavailable";
  }
}

export function linuxCameraRetry() {
  try {
    if (linuxCamera && typeof linuxCamera.retry === "function") {
      linuxCamera.retry();
    }
    linuxLastError = "";
  } catch (err) {
    linuxLastError = errText(err);
  }
}

export function linuxMediaStatus() {
  try {
    linuxLastError = "";
    return JSON.stringify(getLinuxMediaStatus());
  } catch (err) {
    linuxLastError = errText(err);
    return JSON.stringify({ error: linuxLastError });
  }
}
