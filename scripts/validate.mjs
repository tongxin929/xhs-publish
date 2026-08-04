import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const extensionDir = join(root, "extension");
const manifest = JSON.parse(readFileSync(join(extensionDir, "manifest.json"), "utf8"));

const requiredFiles = [
  "background.js",
  "content.js",
  "manifest.json",
  "options.css",
  "options.html",
  "options.js",
  "popup.css",
  "popup.html",
  "popup.js"
];

for (const file of requiredFiles) {
  statSync(join(extensionDir, file));
}

if (manifest.manifest_version !== 3) throw new Error("manifest_version must be 3");
if (!manifest.permissions?.includes("sidePanel")) throw new Error("sidePanel permission is required");
if (!manifest.side_panel?.default_path) throw new Error("side_panel.default_path is required");
if (manifest.action?.default_popup) throw new Error("default_popup must not be used with Side Panel mode");
if (manifest.host_permissions?.includes("<all_urls>")) throw new Error("<all_urls> is forbidden");

for (const file of ["background.js", "content.js", "options.js", "popup.js"]) {
  execFileSync(process.execPath, ["--check", join(extensionDir, file)], { stdio: "inherit" });
}

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(directory, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

const textExtensions = new Set([".js", ".mjs", ".cjs", ".json", ".html", ".css", ".md", ".yml", ".yaml"]);
const secretPatterns = [
  /ntn_[A-Za-z0-9_-]{20,}/,
  /secret_[A-Za-z0-9_-]{20,}/,
  /Authorization\s*:\s*["']Bearer\s+(?!\$|\{|<)[A-Za-z0-9_-]{20,}/i
];
for (const file of walk(root)) {
  const extension = file.slice(file.lastIndexOf("."));
  if (!textExtensions.has(extension)) continue;
  const text = readFileSync(file, "utf8");
  for (const pattern of secretPatterns) {
    if (pattern.test(text)) throw new Error(`Possible secret in ${relative(root, file)}`);
  }
}

const background = readFileSync(join(extensionDir, "background.js"), "utf8");
const options = readFileSync(join(extensionDir, "options.js"), "utf8");
if (!/databaseId:\s*""/.test(background) || !/databaseId:\s*""/.test(options)) {
  throw new Error("Public extension defaults must not include a Database ID");
}

console.log(`Validated extension ${manifest.version}: manifest, syntax, file set, empty personal defaults, and secret scan passed.`);
