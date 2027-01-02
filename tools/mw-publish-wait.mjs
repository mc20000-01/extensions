#!/usr/bin/env node
// Wait for MistWarp publish limits/reviews, then publish every local extension.
// Usage:
//   node tools/mw-publish-wait.mjs start   # detach worker outside this terminal
//   node tools/mw-publish-wait.mjs status  # show worker state and recent log
//   node tools/mw-publish-wait.mjs stop    # stop the detached worker
//   node tools/mw-publish-wait.mjs run     # run worker in the foreground

import { spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const logDir = join(root, "logs");
const logFile = join(logDir, "mw-publish-wait.log");
const pidFile = join(logDir, "mw-publish-wait.pid");
const scriptPath = fileURLToPath(import.meta.url);
const pollCapMs = 60 * 60 * 1000;
const minDelayMs = 60 * 1000;

const log = (...parts) => {
  const line = `[${new Date().toISOString()}] ${parts.join(" ")}`;
  console.log(line);
  try {
    appendFileSync(logFile, `${line}\n`);
  } catch {
    // stdout still works if the log file cannot be written.
  }
};

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

const readPid = () => {
  try {
    const pid = Number(readFileSync(pidFile, "utf8").trim());
    return Number.isFinite(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
};

const pidAlive = (pid) => {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
};

const removeOwnPid = () => {
  try {
    if (readPid() === process.pid) unlinkSync(pidFile);
  } catch {
    // Ignore cleanup errors.
  }
};

function loadLocalExtensions() {
  const extensions = [];

  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;

    const configPath = join(root, entry.name, "extend.yaml");

    if (!existsSync(configPath)) continue;

    const config = readFileSync(configPath, "utf8");
    const version = config.match(/^version:\s*["']?([^"'\s#]+)["']?/m)?.[1] || "";
    const id =
      config.match(/^[ \t]{2}id:\s*["']?([^"'\s#]+)["']?/m)?.[1] ||
      config.match(/^[ \t]+id:\s*["']?([^"'\s#]+)["']?/m)?.[1] ||
      "";

    if (!id || !version) continue;

    extensions.push({ dir: entry.name, id, version });
  }

  return extensions.sort((left, right) => left.dir.localeCompare(right.dir));
}

function parseJsonOutput(text) {
  const value = String(text || "");
  const start = value.indexOf("{");

  if (start === -1) return null;

  const end = value.lastIndexOf("}");

  if (end <= start) return null;

  try {
    return JSON.parse(value.slice(start, end + 1));
  } catch {
    return null;
  }
}

function parsePublishJson(text) {
  const value = String(text || "");
  const lines = value.split(/\r?\n/);

  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index].trim();

    if (!line.startsWith("{")) continue;

    try {
      return JSON.parse(line);
    } catch {
      // Keep looking for a JSON response line.
    }
  }

  return parseJsonOutput(value);
}

function runExtensions(args, timeout = 240000) {
  const result = spawnSync("./extensions.sh", args, {
    cwd: root,
    encoding: "utf8",
    timeout,
    maxBuffer: 16 * 1024 * 1024,
  });

  return {
    status: result.status ?? 1,
    stdout: result.stdout || "",
    stderr: result.stderr || result.error?.message || "",
  };
}

function getRemoteState() {
  const result = runExtensions(["listMine"], 120000);
  const output = `${result.stdout}\n${result.stderr}`;
  const data = parseJsonOutput(output);

  if (result.status !== 0 || !data || !Array.isArray(data.extensions)) {
    throw new Error(
      `could not read MistWarp extensions: ${output.trim().slice(-500)}`,
    );
  }

  return data;
}

function compareVersions(a, b) {
  const left = String(a || "")
    .replace(/^v/i, "")
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number);
  const right = String(b || "")
    .replace(/^v/i, "")
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number);
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index++) {
    const x = left[index] || 0;
    const y = right[index] || 0;

    if (x !== y) return x < y ? -1 : 1;
  }

  return 0;
}

function remoteExtensionMap(data) {
  const byBlockId = new Map();
  const byId = new Map();

  for (const item of data.extensions || []) {
    if (item?.blockId) {
      byBlockId.set(String(item.blockId).toLowerCase(), item);
    }

    if (item?.id) byId.set(String(item.id).toLowerCase(), item);
  }

  return { byBlockId, byId };
}

function findRemote(extension, maps) {
  return (
    maps.byBlockId.get(extension.id.toLowerCase()) ||
    maps.byId.get(extension.id.toLowerCase()) ||
    null
  );
}

function summarizePlan(data) {
  const local = loadLocalExtensions();
  const maps = remoteExtensionMap(data);
  const now = Date.now();
  const pending = [];
  const blocked = [];
  const submitted = [];
  const done = [];

  for (const extension of local) {
    const remote = findRemote(extension, maps);

    if (!remote) {
      pending.push(extension);
      continue;
    }

    const newest = remote.newest || {};
    const status = String(newest.status || "").toLowerCase();
    const remoteVersion = String(newest.version || remote.version || "");

    if (remoteVersion === extension.version) {
      if (["queued", "pending", "in_review", "published"].includes(status)) {
        submitted.push({ ...extension, status });
      } else if (status === "rejected" || status === "failed") {
        pending.push({ ...extension, status });
      } else if (status) {
        done.push({ ...extension, status });
      } else {
        done.push({ ...extension, status: "present" });
      }
      continue;
    }

    if (compareVersions(remoteVersion, extension.version) > 0) {
      done.push({ ...extension, status: `remote newer: ${remoteVersion}` });
      continue;
    }

    if (["queued", "pending", "in_review"].includes(status)) {
      const retryAt = Number(newest.retryAt) || 0;
      blocked.push({
        ...extension,
        status,
        remoteVersion,
        retryAt: retryAt > now ? retryAt : now + 30 * 60 * 1000,
      });
      continue;
    }

    pending.push({ ...extension, status });
  }

  return { local, pending, blocked, submitted, done, maps };
}

function printPlan() {
  const data = getRemoteState();
  const plan = summarizePlan(data);
  const submissions = data.submissions || {};

  console.log("MistWarp publish plan:");

  for (const item of plan.submitted) {
    console.log(`  submitted ${item.dir.padEnd(18)} ${item.version} (${item.status})`);
  }
  for (const item of plan.done) {
    console.log(`  done      ${item.dir.padEnd(18)} ${item.version} (${item.status})`);
  }
  for (const item of plan.blocked) {
    console.log(
      `  waiting   ${item.dir.padEnd(18)} ${item.version} (${item.status} ${item.remoteVersion}) until ${new Date(item.retryAt).toISOString()}`,
    );
  }
  for (const item of plan.pending) {
    console.log(`  pending   ${item.dir.padEnd(18)} ${item.version}`);
  }

  console.log(
    `  daily submissions: left=${submissions.left ?? "?"} limit=${submissions.limit ?? "?"} resets=${
      submissions.resets ? new Date(Number(submissions.resets)).toISOString() : "?"
    }`,
  );
}

async function workerMain() {
  mkdirSync(logDir, { recursive: true });
  writeFileSync(pidFile, `${process.pid}\n`);
  process.on("exit", removeOwnPid);
  process.on("SIGINT", () => process.exit(0));
  process.on("SIGTERM", () => process.exit(0));

  log(`worker started pid=${process.pid}`);
  let firstLoop = true;

  while (true) {
    let data;

    try {
      data = getRemoteState();
    } catch (error) {
      log("state error:", error?.message || String(error));
      log("retrying in 5 minutes");
      await sleep(5 * 60 * 1000);
      continue;
    }

    const now = Date.now();
    const plan = summarizePlan(data);
    const submissions = data.submissions || {};
    let left = Number.isFinite(Number(submissions.left))
      ? Number(submissions.left)
      : Number.POSITIVE_INFINITY;
    let resets = Number(submissions.resets) || 0;
    const sleeps = [];

    if (plan.blocked.length) {
      for (const item of plan.blocked) {
        sleeps.push(item.retryAt);
        log(
          `waiting for ${item.dir} ${item.version} because MistWarp still has ${item.status} ${item.remoteVersion}; retry after`,
          new Date(item.retryAt).toISOString(),
        );
      }
    }

    if (!plan.pending.length && !plan.blocked.length) {
      log(
        `all local extensions are published or queued: ${plan.submitted.map((item) => `${item.dir}@${item.version}`).join(", ") || "none"}`,
      );
      log("work complete; worker exiting");
      return;
    }

    let madeProgress = false;
    let hitDailyLimit = false;

    for (const extension of plan.pending) {
      if (left <= 0) {
        if (resets > Date.now()) sleeps.push(resets + 60 * 1000);
        hitDailyLimit = true;
        log(
          `daily limit reached; resets at ${resets ? new Date(resets).toISOString() : "unknown"}`,
        );
        break;
      }

      log(`publishing ${extension.dir} ${extension.version} to MistWarp`);
      const result = runExtensions(["publish", extension.dir], 300000);
      const output = `${result.stdout}\n${result.stderr}`;
      const response = parsePublishJson(output);
      const lines = output.trim().split(/\r?\n/).slice(-6).join("\n");
      log(lines);

      if (result.status === 0 && response?.ok !== false) {
        madeProgress = true;

        if (response?.submissions && Number.isFinite(Number(response.submissions.left))) {
          left = Number(response.submissions.left);
        } else {
          left = Math.max(0, left - 1);
        }

        if (response?.submissions && Number.isFinite(Number(response.submissions.resets))) {
          resets = Number(response.submissions.resets);
        }

        log(`submitted ${extension.dir} ${extension.version}; submissions left=${left}`);
        continue;
      }

      const code = String(response?.code || response?.error || "").toLowerCase();
      const errorText = String(response?.error || output || "");

      if (code.includes("daily_limit") || errorText.includes("You can send 5 extensions")) {
        const resetAt =
          Number(response?.resets) ||
          Number(response?.retryAt) ||
          resets ||
          Date.now() + 24 * 60 * 60 * 1000;
        sleeps.push(resetAt + 60 * 1000);
        hitDailyLimit = true;
        left = 0;
        log(`daily limit for ${extension.dir}; resets at ${new Date(resetAt).toISOString()}`);
        break;
      }

      if (code.includes("in_review") || errorText.includes("still being reviewed")) {
        sleeps.push(Date.now() + 30 * 60 * 1000);
        log(`in review for ${extension.dir}; will retry later`);
        continue;
      }

      sleeps.push(Date.now() + 15 * 60 * 1000);
      log(`failed ${extension.dir}; will retry later`);
    }

    if (madeProgress && !hitDailyLimit) {
      if (firstLoop) firstLoop = false;
      await sleep(1000);
      continue;
    }

    firstLoop = false;

    const future = sleeps
      .filter((time) => Number.isFinite(time) && time > Date.now() + 1000)
      .sort((a, b) => a - b);

    const wakeAt = future[0] || Date.now() + 30 * 60 * 1000;
    const delay = Math.max(minDelayMs, Math.min(wakeAt - Date.now(), pollCapMs));
    log(`sleeping until ${new Date(Date.now() + delay).toISOString()}`);
    await sleep(delay);
  }
}

function startWorker() {
  mkdirSync(logDir, { recursive: true });

  const existing = readPid();
  if (pidAlive(existing)) {
    console.log(`already running pid=${existing}`);
    console.log(`log: ${logFile}`);
    return;
  }

  if (existsSync(pidFile)) {
    try {
      unlinkSync(pidFile);
    } catch {
      // Ignore stale pid cleanup errors.
    }
  }

  const child = spawn(process.execPath, [scriptPath, "--worker"], {
    cwd: root,
    detached: true,
    stdio: "ignore",
    env: process.env,
  });

  writeFileSync(pidFile, `${child.pid}\n`);
  child.unref();

  console.log(`started detached MistWarp publisher pid=${child.pid}`);
  console.log(`log: ${logFile}`);
}

function showStatus() {
  const pid = readPid();
  const alive = pidAlive(pid);

  console.log(alive ? `running pid=${pid}` : "not running");
  console.log(`log: ${logFile}`);

  if (!existsSync(logFile)) return;

  const lines = readFileSync(logFile, "utf8").trim().split(/\r?\n/);
  console.log("recent log:");
  console.log(lines.slice(-15).join("\n"));
}

function stopWorker() {
  const pid = readPid();

  if (!pidAlive(pid)) {
    if (existsSync(pidFile)) {
      try {
        unlinkSync(pidFile);
      } catch {
        // Ignore stale pid cleanup errors.
      }
    }
    console.log("not running");
    return;
  }

  try {
    process.kill(pid, "SIGTERM");
    console.log(`stopped pid=${pid}`);
  } catch (error) {
    console.error(`could not stop pid=${pid}: ${error?.message || error}`);
    process.exitCode = 1;
  }
}

const command = process.argv[2] || "start";

if (command === "--worker" || command === "worker") {
  workerMain().catch((error) => {
    log("worker crashed:", error?.stack || String(error));
    process.exit(1);
  });
} else if (command === "start") {
  startWorker();
} else if (command === "status") {
  showStatus();
} else if (command === "plan" || command === "--queue") {
  printPlan();
} else if (command === "stop") {
  stopWorker();
} else if (command === "run" || command === "foreground") {
  workerMain().catch((error) => {
    log("worker crashed:", error?.stack || String(error));
    process.exit(1);
  });
} else {
  console.error("Usage: node tools/mw-publish-wait.mjs [start|status|plan|stop|run]");
  process.exitCode = 2;
}
