export function setLinuxUrl(args) {
  linuxSdkUrl = Cast.toString(args.URL).trim() || DEFAULT_LINUX_URL;
  linuxSdk = null;
}

export function linuxAllDistros() {
  return JSON.stringify(["alpine", "debian"]);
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
    linuxVm = null;
    linuxBooted = false;
    linuxShell = null;
    linuxShellRunning = false;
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
