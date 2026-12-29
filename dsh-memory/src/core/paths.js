import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
export const VALID_SCOPES = ['user', 'project', 'local'];
export const VALID_TYPES = ['user', 'feedback', 'project', 'reference'];

export function defaultRootDir() {
  return path.join(os.homedir(), '.dsh', 'dsh-memory');
}

export function normalizeName(input) {
  if (typeof input !== 'string') throw new Error('主题 name 必须是非空字符串。');
  const normalized = input.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '').replace(/_+/g, '_');
  if (!normalized || !/^[a-z0-9][a-z0-9_-]*$/.test(normalized)) throw new Error('主题 name 规范化后为空或不合法，请使用英文字母、数字、下划线或连字符。');
  if (normalized.length > 80) throw new Error('主题 name 过长（最多 80 个字符）。');
  return normalized;
}

export function normalizeCwd(cwd) {
  if (typeof cwd !== 'string' || !cwd.trim()) return undefined;
  let value = path.resolve(cwd.trim());
  if (process.platform === 'win32') {
    value = value.replace(/^([a-z]):/, (_, d) => `${d.toUpperCase()}:`);
  }
  return value;
}

export function shortKey(value) {
  return crypto.createHash('sha256').update(value.toLowerCase(), 'utf8').digest('hex').slice(0, 16);
}

export async function discoverRepoTarget(cwd) {
  const normalized = normalizeCwd(cwd);
  if (!normalized) throw new Error('当前会话没有工作目录，无法解析 project/local 作用域。');
  try {
    const { stdout } = await execFileAsync('git', ['-C', normalized, 'rev-parse', '--git-common-dir'], { timeout: 5000, windowsHide: true });
    const out = String(stdout).trim();
    if (out) {
      const resolved = path.resolve(normalized, out);
      let real = resolved;
      try { real = await fs.realpath(resolved); } catch {}
      return { kind: 'project', key: shortKey(normalizeCwd(real)), sourcePath: normalizeCwd(real) };
    }
  } catch {}
  try {
    const real = await fs.realpath(normalized);
    return { kind: 'project', key: shortKey(normalizeCwd(real)), sourcePath: normalizeCwd(real) };
  } catch {
    return { kind: 'project', key: shortKey(normalized), sourcePath: normalized };
  }
}

export async function resolveScope(rootDir, scope, cwd) {
  if (!VALID_SCOPES.includes(scope)) throw new Error(`未知作用域：${String(scope)}（可用：user、project、local）`);
  if (scope === 'user') return { scope, dir: path.join(rootDir, 'user'), key: 'user', available: true };
  const normalized = normalizeCwd(cwd);
  if (!normalized) return { scope, dir: undefined, key: undefined, available: false, reason: '当前会话没有可用的工作目录（session.header.cwd 缺失），无法解析此作用域。' };
  if (scope === 'local') {
    const key = shortKey(normalized);
    const dir = path.join(rootDir, 'local', key);
    return { scope, dir, key, available: true, sourcePath: normalized };
  }
  const repo = await discoverRepoTarget(normalized);
  return { scope, dir: path.join(rootDir, 'projects', repo.key), key: repo.key, available: true, sourcePath: repo.sourcePath };
}

export async function ensureScopeDirs(scopeDir) {
  await fs.mkdir(path.join(scopeDir, 'topics'), { recursive: true });
}

export async function ensureRootDirs(rootDir) {
  await fs.mkdir(rootDir, { recursive: true });
  await fs.mkdir(path.join(rootDir, 'index'), { recursive: true });
  await fs.mkdir(path.join(rootDir, '.trash'), { recursive: true });
}

export async function writeScopeMap(rootDir, entries) {
  await fs.mkdir(rootDir, { recursive: true });
  const dir = path.join(rootDir, 'index');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'scopes.json');
  let current = {};
  try { current = JSON.parse(await fs.readFile(file, 'utf8')) || {}; } catch {}
  for (const entry of entries) {
    if (!entry || !entry.key) continue;
    current[entry.key] = { scope: entry.scope, sourcePath: entry.sourcePath, updatedAt: new Date().toISOString() };
  }
  await atomicWrite(file, `${JSON.stringify(current, null, 2)}\n`);
}

export async function readScopeMap(rootDir) {
  try {
    const raw = await fs.readFile(path.join(rootDir, 'index', 'scopes.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function atomicWrite(file, text) {
  const dir = path.dirname(file);
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  try {
    await fs.writeFile(tmp, text, 'utf8');
    await fs.rename(tmp, file);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}

export function assertInsideBase(baseReal, target) {
  const base = path.resolve(baseReal);
  const abs = path.resolve(target);
  const rel = path.relative(base, abs);
  if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) return;
  const err = new Error('路径越界：只允许访问当前记忆作用域目录内的文件。');
  err.code = 'PATH_ESCAPE';
  throw err;
}

export async function resolveSafePath(baseDir, ...parts) {
  await fs.mkdir(baseDir, { recursive: true });
  const baseReal = await fs.realpath(baseDir);
  const candidate = path.resolve(baseReal, ...parts);
  assertInsideBase(baseReal, candidate);
  try {
    const real = await fs.realpath(candidate);
    assertInsideBase(baseReal, real);
    return real;
  } catch (e) {
    if (e && e.code === 'ENOENT') return candidate;
    throw e;
  }
}
