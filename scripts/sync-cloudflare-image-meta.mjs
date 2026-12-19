import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const check = args.includes("--check");
const requestedPath = args.find((arg) => !arg.startsWith("--"));

function latestPluginPath() {
  const root = path.join(repoRoot, "plugins/tasks/donaldxdonald_cloudflare-ai");
  const versions = fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d+\.\d+\.\d+$/.test(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => {
      const a = left.split(".").map(Number);
      const b = right.split(".").map(Number);
      return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    });
  if (versions.length === 0) throw new Error("No Cloudflare AI plugin version directory found");
  return path.join(root, versions.at(-1), "plugin.js");
}

const pluginPath = requestedPath ? path.resolve(requestedPath) : latestPluginPath();
const source = fs.readFileSync(pluginPath, "utf8");

function literalFor(sourceText, name) {
  const marker = `const ${name} = `;
  const start = sourceText.indexOf(marker);
  if (start < 0) throw new Error(`Missing ${name} declaration`);
  const valueStart = start + marker.length;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = valueStart; index < sourceText.length; index += 1) {
    const character = sourceText[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === "[" || character === "{") depth += 1;
    if (character === "]" || character === "}") {
      depth -= 1;
      if (depth === 0) return JSON.parse(sourceText.slice(valueStart, index + 1));
    }
  }
  throw new Error(`Could not parse ${name} as a JSON-compatible literal`);
}

const capabilities = literalFor(source, "IMAGE_CAPABILITY_LIST");
const usageProfiles = literalFor(source, "IMAGE_USAGE_PROFILES");

if (!Array.isArray(capabilities) || capabilities.length === 0) {
  throw new Error("IMAGE_CAPABILITY_LIST must be a non-empty array");
}
if (!usageProfiles || typeof usageProfiles !== "object" || Array.isArray(usageProfiles)) {
  throw new Error("IMAGE_USAGE_PROFILES must be an object");
}

const seen = new Set();
for (const capability of capabilities) {
  if (!capability || typeof capability !== "object" || Array.isArray(capability)) {
    throw new Error("Every image capability must be an object");
  }
  if (typeof capability.id !== "string" || !capability.id) {
    throw new Error("Every image capability needs an id");
  }
  if (seen.has(capability.id)) throw new Error(`Duplicate image capability: ${capability.id}`);
  seen.add(capability.id);
  if (capability.protocol !== "openai_image") {
    throw new Error(`Unsupported image protocol for ${capability.id}: ${capability.protocol}`);
  }
  if (!["json", "multipart"].includes(capability.encoding)) {
    throw new Error(`Unsupported image encoding for ${capability.id}: ${capability.encoding}`);
  }
  if (!Array.isArray(capability.requestFields) || capability.requestFields.some((field) => typeof field !== "string")) {
    throw new Error(`Image requestFields must be a string array for ${capability.id}`);
  }
  if (
    !capability.prompt ||
    (capability.prompt.maxLength !== null &&
      (!Number.isInteger(capability.prompt.maxLength) || capability.prompt.maxLength < 1))
  ) {
    throw new Error(`Image prompt.maxLength is invalid for ${capability.id}`);
  }
  if (!capability.steps || !["range", "fixed"].includes(capability.steps.mode)) {
    throw new Error(`Image steps configuration is invalid for ${capability.id}`);
  }
  if (capability.size !== null) {
    const size = capability.size;
    if (
      !size ||
      !Number.isInteger(size.min) ||
      !Number.isInteger(size.max) ||
      !Number.isInteger(size.width) ||
      !Number.isInteger(size.height) ||
      size.min > size.max ||
      size.width < size.min ||
      size.width > size.max ||
      size.height < size.min ||
      size.height > size.max
    ) {
      throw new Error(`Image size configuration is invalid for ${capability.id}`);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(usageProfiles, capability.usage)) {
    throw new Error(`Unknown usage profile ${capability.usage} for ${capability.id}`);
  }
  if (capability.response !== "base64_image") {
    throw new Error(`Unsupported image response handler for ${capability.id}: ${capability.response}`);
  }
}

const modelsContent = capabilities
  .map((capability) => `    ${JSON.stringify(capability.id)},`)
  .join("\n");
const protocolModelsContent = capabilities
  .filter((capability) => capability.protocol === "openai_image")
  .map((capability) => `        ${JSON.stringify(capability.id)},`)
  .join("\n");

const groupedUsage = new Map();
for (const capability of capabilities) {
  if (!groupedUsage.has(capability.usage)) groupedUsage.set(capability.usage, []);
  groupedUsage.get(capability.usage).push(capability.id);
}
const profiles = [...groupedUsage].map(([name, models]) => ({
  models,
  schema: usageProfiles[name].schema,
  examples: usageProfiles[name].examples,
}));
const usageContent = profiles
  .map((profile) => JSON.stringify(profile, null, 2).split("\n").map((line) => `    ${line}`).join("\n") + ",")
  .join("\n");

function replaceGenerated(sourceText, beginMarker, endMarker, content) {
  const begin = sourceText.indexOf(beginMarker);
  if (begin < 0) throw new Error(`Missing generated marker: ${beginMarker}`);
  const contentStart = sourceText.indexOf("\n", begin);
  if (contentStart < 0) throw new Error(`Malformed generated marker: ${beginMarker}`);
  const end = sourceText.indexOf(endMarker, contentStart);
  if (end < 0) throw new Error(`Missing generated marker: ${endMarker}`);
  const endLineEnd = sourceText.indexOf("\n", end);
  const beginLineStart = sourceText.lastIndexOf("\n", begin) + 1;
  const indent = sourceText.slice(beginLineStart, begin);
  const endLine = sourceText.slice(end, endLineEnd < 0 ? sourceText.length : endLineEnd);
  const tail = endLineEnd < 0 ? "\n" : sourceText.slice(endLineEnd);
  return sourceText.slice(0, contentStart + 1) + content + "\n" + indent + endLine + tail;
}

let updated = source;
updated = replaceGenerated(updated, "// BEGIN GENERATED IMAGE MODELS", "// END GENERATED IMAGE MODELS", modelsContent);
updated = replaceGenerated(updated, "// BEGIN GENERATED OPENAI_IMAGE MODELS", "// END GENERATED OPENAI_IMAGE MODELS", protocolModelsContent);
updated = replaceGenerated(updated, "// BEGIN GENERATED IMAGE USAGE PROFILES", "// END GENERATED IMAGE USAGE PROFILES", usageContent);

if (check) {
  if (updated !== source) {
    console.error(`${path.relative(repoRoot, pluginPath)} is out of sync with the image capability table`);
    process.exit(1);
  }
  console.log(`${path.relative(repoRoot, pluginPath)} image meta is up to date`);
} else {
  fs.writeFileSync(pluginPath, updated);
  console.log(`Updated ${path.relative(repoRoot, pluginPath)}`);
}
