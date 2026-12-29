const fs = require('node:fs')
const path = require('node:path')

const dst = path.resolve(__dirname, '..', 'lib', 'windows-provider.js')

function parseInstallDir(argv) {
  const flag = argv.indexOf('--dsh-install')
  if (flag >= 0) {
    const value = argv[flag + 1]
    if (!value || value.startsWith('--')) throw new Error('--dsh-install requires a path')
    return value
  }
  if (process.env.DSH_INSTALL_DIR) return process.env.DSH_INSTALL_DIR
  if (process.resourcesPath) return path.dirname(process.resourcesPath)
  return null
}

function findBuiltinProvider(installDir) {
  const resolved = path.resolve(installDir)
  const roots = resolved.toLowerCase().endsWith('.exe') ? [path.dirname(resolved)] : [resolved]
  const relative = ['dsh', 'node_modules', '@deepseek-ai', 'dsh-cua-windows', 'lib', 'index.js']
  const candidates = []
  for (const root of roots) {
    candidates.push(path.join(root, 'resources', 'app.asar', ...relative))
    candidates.push(path.join(root, 'app.asar', ...relative))
    candidates.push(path.join(root, ...relative))
    candidates.push(path.join(root, ...relative.slice(1)))
  }
  const found = candidates.find(candidate => fs.existsSync(candidate))
  if (!found) {
    throw new Error(
      'Cannot find @deepseek-ai/dsh-cua-windows/lib/index.js. '
      + 'Pass --dsh-install <DSH install dir or DeepSeek Harness.exe> or set DSH_INSTALL_DIR.\nChecked:\n'
      + candidates.join('\n'),
    )
  }
  return found
}

const installDir = parseInstallDir(process.argv.slice(2))
if (!installDir) {
  throw new Error('DSH install directory is required. Pass --dsh-install <path> or set DSH_INSTALL_DIR.')
}
const src = findBuiltinProvider(installDir)
const original = fs.readFileSync(src, 'utf8')
const regionAt = original.indexOf('//#region lib/types/native-build.js')
if (regionAt < 0) throw new Error('native-build region not found')
let body = original.slice(regionAt)

const header = `// Derived from @deepseek-ai/dsh-cua-windows 0.4.0-rc.1 (MIT).
// Local background-mode adapter: loads the installed helper modules by absolute
// file URL and wraps every native channel with createBackgroundChannel().
import { closeSync, constants, createReadStream, existsSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, win32 } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { access, chmod, mkdir, readFile, realpath } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { addAbortListener } from "node:events";
import { Duplex, PassThrough, Writable } from "node:stream";
import assert from "node:assert/strict";
import { Socket } from "node:net";
import { AsyncLocalStorage } from "node:async_hooks";
import { createBackgroundChannel, createBackgroundGuidance } from "./background-channel.js?v=3";

const BUILTIN_NODE_MODULES = join(process.resourcesPath, "app.asar", "dsh", "node_modules");
const BUILTIN_WINDOWS_ROOT = join(BUILTIN_NODE_MODULES, "@deepseek-ai", "dsh-cua-windows");

function selectExportTarget(value) {
\tif (typeof value === "string") return value;
\tif (Array.isArray(value)) {
\t\tfor (const item of value) {
\t\t\tconst target = selectExportTarget(item);
\t\t\tif (target) return target;
\t\t}
\t\treturn void 0;
\t}
\tif (value && typeof value === "object") {
\t\tfor (const condition of ["import", "default", "node"]) {
\t\t\tif (Object.prototype.hasOwnProperty.call(value, condition)) {
\t\t\t\tconst target = selectExportTarget(value[condition]);
\t\t\t\tif (target) return target;
\t\t\t}
\t\t}
\t}
\treturn void 0;
}

function builtinPackageFile(specifier) {
\tconst parts = specifier.split("/");
\tconst packageName = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
\tconst rest = specifier.startsWith("@") ? parts.slice(2) : parts.slice(1);
\tconst subpath = rest.length ? "./" + rest.join("/") : ".";
\tconst packageRoot = join(BUILTIN_NODE_MODULES, ...packageName.split("/"));
\tconst manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));
\tconst exportsField = manifest.exports;
\tlet target;
\tif (exportsField === void 0) target = subpath === "." ? manifest.module ?? manifest.main ?? "./index.js" : subpath;
\telse if (typeof exportsField === "string" || Array.isArray(exportsField)) target = subpath === "." ? selectExportTarget(exportsField) : void 0;
\telse if (Object.keys(exportsField).some((key) => key.startsWith("."))) target = selectExportTarget(exportsField[subpath]);
\telse if (subpath === ".") target = selectExportTarget(exportsField);
\tif (!target) throw new Error("dsh-cua-background: cannot resolve " + specifier + " from " + packageRoot);
\treturn join(packageRoot, target);
}

const loadBuiltin = (specifier) => import(pathToFileURL(builtinPackageFile(specifier)).href);

const { default: Schema } = await loadBuiltin("@deepseek-ai/schemastery");
const { installCua } = await loadBuiltin("@deepseek-ai/dsh-cua");
const { CuaConfigFields } = await loadBuiltin("@deepseek-ai/dsh-cua/config");
const { sourceNativeHelper, sourceNativePackage } = await loadBuiltin("@deepseek-ai/dsh-cua/native-build");
const { NativeClient, NativeError } = await loadBuiltin("@deepseek-ai/dsh-cua/native-client");
const { COMMON_GUIDANCE, PLATFORM_INPUT_NOTES } = await loadBuiltin("@deepseek-ai/dsh-cua/guidance");
const { z } = await loadBuiltin("zod");
const { createUserMessage } = await loadBuiltin("@deepseek-ai/dsh-llm");
const { isWsl } = await loadBuiltin("@deepseek-ai/dsh-native-command");
const { writeFileAtomic } = await loadBuiltin("@deepseek-ai/dsh-atomic-write");
`

function replaceOnce(haystack, needle, replacement, label) {
  const at = haystack.indexOf(needle)
  if (at < 0) throw new Error('missing: ' + label)
  if (haystack.indexOf(needle, at + needle.length) >= 0) throw new Error('non-unique: ' + label)
  return haystack.slice(0, at) + replacement + haystack.slice(at + needle.length)
}

body = replaceOnce(
  body,
  '\tappLevelAccessibility: false,\n\tsystemInput: true,\n\tkeyboard: ["window"],',
  '\tappLevelAccessibility: false,\n\tsystemInput: true,\n\tkeyboard: ["window"],',
  'capabilities anchor',
)
body = replaceOnce(
  body,
  'coordinateSpace: "screenshot-pixels"\n};\n/** Loader identity of the Windows provider. */',
  '"coordinateSpace": "screenshot-pixels"\n};\nconst BACKGROUND_CAPABILITIES = Object.freeze({ ...CAPABILITIES, systemInput: false });\n/** Loader identity of the Windows provider. */',
  'background capabilities',
)
body = replaceOnce(
  body,
  '\tconst packageRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));',
  '\tconst packageRoot = BUILTIN_WINDOWS_ROOT;',
  'builtin package root',
)
body = replaceOnce(
  body,
  '\tconst runtime = new WindowsNativeRuntime(ctx, config.pollIntervalMs, host === "wsl" ? "stdio" : "pipe");\n\tinstallCua(ctx, config, {',
  '\tconst runtime = new WindowsNativeRuntime(ctx, config.pollIntervalMs, host === "wsl" ? "stdio" : "pipe");\n\tconst rawConnect = runtime.connect.bind(runtime);\n\truntime.connect = (nativeConfig) => createBackgroundChannel(rawConnect(nativeConfig));\n\tinstallCua(ctx, config, {',
  'runtime channel wrapping',
)
body = replaceOnce(
  body,
  '\t\tgetGuidance: (_kind, systemInput) => windowsGuidance(systemInput, config.inputGap, config.recentActivityWindowMs !== "off"),\n\t\tcapabilities: CAPABILITIES,',
  '\t\tgetGuidance: (_kind, _systemInput) => createBackgroundGuidance(windowsGuidance(false, config.inputGap, config.recentActivityWindowMs !== "off")),\n\t\tcapabilities: BACKGROUND_CAPABILITIES,',
  'guidance and capabilities',
)

fs.mkdirSync(path.dirname(dst), { recursive: true })
fs.writeFileSync(dst, header + body, 'utf8')
console.log('wrote', dst, fs.statSync(dst).size)
