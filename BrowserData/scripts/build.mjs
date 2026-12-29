import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const version = "0.1.2";
const read = (name) => readFileSync(join(root, "ext", name), "utf8");
const unwrap = (source) => {
  const text = source.replace(/\r\n/g, "\n");
  const marker = '"use strict";';
  const start = text.indexOf(marker);
  const end = text.lastIndexOf("})(Scratch);");
  if (start === -1 || end === -1) throw new Error("Extension source is missing its IIFE wrapper");
  return text.slice(start + marker.length, end).trim();
};

const indent = (text, spaces) =>
  text
    .split("\n")
    .map((line) => (line ? " ".repeat(spaces) + line : line))
    .join("\n");

const utils = read("utils.js");
const data = read("data.js");
const index = read("index.js");
const [utilsBody, dataBody, indexBody] = [utils, data, index].map(unwrap);
const single = [
  "(function (Scratch) {",
  '  "use strict";',
  "",
  indent(utilsBody, 2),
  "",
  "  {",
  indent(dataBody, 4),
  "  }",
  "",
  "  {",
  indent(indexBody, 4),
  "  }",
  "})(Scratch);",
  "",
].join("\n");

writeFileSync(join(root, `browserData-${version}.js`), single, "utf8");
const buildDir = join(resolve(root, ".."), "build", "browserData", version);
mkdirSync(buildDir, { recursive: true });
writeFileSync(join(buildDir, `browserData-v${version}.js`), single, "utf8");
writeFileSync(join(buildDir, "browserData-latest.js"), single, "utf8");

const htmlPath = join(root, "index.html");
let html = readFileSync(htmlPath, "utf8");
const markerPattern = /<!-- sources:start -->[\s\S]*?<!-- sources:end -->/;
if (!markerPattern.test(html)) throw new Error("index.html is missing the sources markers");
const json = JSON.stringify({ utils, data, index }).replace(/</g, "\\u003c");
const block = [
  "<!-- sources:start -->",
  `<script id="sources" type="application/json">${json}</script>`,
  "<!-- sources:end -->",
].join("\n");
html = html.replace(markerPattern, () => block);
writeFileSync(htmlPath, html, "utf8");

console.log(`Built browserData-${version}.js (${single.length} bytes) and embedded ${json.length} source bytes in index.html`);
