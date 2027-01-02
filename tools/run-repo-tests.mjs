// Repository-wide test runner: runs MoreMaths suites and all extension tests.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const testsDir = `${root}tests`;
const files = fs
  .readdirSync(testsDir)
  .filter((file) => file.endsWith(".test.mjs"))
  .sort();

let failed = false;
const run = (command, args) => {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) failed = true;
  return result.status || 0;
};

run("npm", ["run", "build"]);
run("npm", ["run", "test:moremaths"]);
run("npm", ["run", "test:moremaths:vm"]);
run("npm", ["run", "test:moremaths:fuzz"]);
run("npm", ["run", "test:moremaths:timing"]);
for (const file of files) {
  run(process.execPath, [`tests/${file}`]);
}

console.log(failed ? "REPOSITORY TESTS FAILED" : "REPOSITORY TESTS PASSED");
process.exit(failed ? 1 : 0);
