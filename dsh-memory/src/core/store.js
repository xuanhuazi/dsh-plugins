import fs from 'node:fs/promises';
import path from 'node:path';
import { atomicWrite, normalizeName, resolveSafePath, VALID_TYPES } from './paths.js';

const locks = new Map();

export async function withLock(key, fn) {
  const previous = locks.get(key) || Promise.resolve();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const chained = previous.then(() => gate);
  locks.set(key, chained);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === chained) locks.delete(key);
  }
}

function yamlScalar(value) {
  const text = String(value ?? '');
  if (/^[A-Za-z0-9_][A-Za-z0-9 _.,/()\-]*$/.test(text) && !/^(true|false|null|yes|no|~)$/i.test(text) && !/^\d+(\.\d+)?$/.test(text)) return text;
  return JSON.stringify(text);
}

function parseScalar(raw) {
  let text = raw.trim();
  if (text.startsWith('"')) {
    try { return JSON.parse(text); } catch { text = text.slice(1, -1); }
  }
  if (text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
  return text;
}

export function serializeTopic({ name, description, type, modified, content }) {
  return `---\nname: ${name}\ndescription: ${yamlScalar(description)}\ntype: ${type}\nmodified: ${modified}\n---\n\n${content}\n`;
}

export function parseTopic(raw) {
  const text = String(raw ?? '').replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) throw new Error('缺少 YAML frontmatter。');
  const end = text.indexOf('\n---', 4);
  if (end < 0) throw new Error('frontmatter 未闭合。');
  const header = text.slice(4, end);
  const meta = {};
  for (const line of header.split('\n')) {
    if (!line.trim()) continue;
    const colon = line.indexOf(':');
    if (colon < 0) throw new Error(`frontmatter 行格式错误：${line}`);
    const key = line.slice(0, colon).trim();
    if (!['name', 'description', 'type', 'modified'].includes(key)) continue;
    meta[key] = parseScalar(line.slice(colon + 1));
  }
  const after = text.slice(end + 4);
  // serializeTopic writes one blank line between frontmatter and body.
  const content = after.replace(/^\n/, '').replace(/^\n/, '').replace(/\n$/, '');
  return { meta, content };
}

export function validateTopicMeta(meta, fallbackModified) {
  if (!meta || typeof meta !== 'object') throw new Error('缺少主题元数据。');
  const name = normalizeName(meta.name);
  const description = String(meta.description ?? '').replace(/\s+/g, ' ').trim();
  if (!description) throw new Error('description 必须是非空的一行摘要。');
  if (!VALID_TYPES.includes(meta.type)) throw new Error(`type 必须是 ${VALID_TYPES.join(' / ')} 之一。`);
  let modified = typeof meta.modified === 'string' ? meta.modified : '';
  if (!modified || Number.isNaN(Date.parse(modified))) modified = fallbackModified || new Date().toISOString();
  else modified = new Date(modified).toISOString();
  return { name, description, type: meta.type, modified };
}

export async function readTopicFile(file, warnings = []) {
  const raw = await fs.readFile(file, 'utf8');
  const stat = await fs.stat(file);
  const parsed = parseTopic(raw);
  const meta = validateTopicMeta(parsed.meta, stat.mtime.toISOString());
  return { meta, content: parsed.content, raw, file, size: Buffer.byteLength(raw, 'utf8'), mtimeMs: stat.mtimeMs };
}

export async function listTopics(scopeDir, { warnings = [] } = {}) {
  const topicsDir = path.join(scopeDir, 'topics');
  let names;
  try { names = await fs.readdir(topicsDir); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const files = names.filter(n => n.endsWith('.md') && !n.startsWith('.')).sort((a, b) => a.localeCompare(b));
  const topics = [];
  const seen = new Set();
  for (const file of files) {
    const abs = path.join(topicsDir, file);
    try {
      const topic = await readTopicFile(abs, warnings);
      if (seen.has(topic.meta.name)) {
        warnings.push(`主题 ${file} 的 name=${topic.meta.name} 与已有主题重复，已跳过。`);
        continue;
      }
      seen.add(topic.meta.name);
      topics.push(topic);
    } catch (e) {
      warnings.push(`主题文件 ${file} 无法解析，已跳过：${e.message || e}`);
    }
  }
  topics.sort((a, b) => a.meta.name.localeCompare(b.meta.name));
  return topics;
}

export async function saveTopic(scopeDir, input, config) {
  const name = normalizeName(input.name);
  const type = input.type;
  if (!VALID_TYPES.includes(type)) throw new Error(`type 必须是 ${VALID_TYPES.join(' / ')} 之一。`);
  const description = String(input.description ?? '').replace(/\s+/g, ' ').trim();
  if (!description) throw new Error('description 必须是非空的一行摘要。');
  if (description.length > 500) throw new Error('description 过长（最多 500 个字符）。');
  if (typeof input.content !== 'string') throw new Error('content 必须是字符串。');
  const modified = new Date().toISOString();
  const raw = serializeTopic({ name, description, type, modified, content: input.content.replace(/\r\n/g, '\n') });
  const bytes = Buffer.byteLength(raw, 'utf8');
  if (bytes > config.maxTopicBytes) {
    const err = new Error(`主题编码后 ${bytes} 字节，超过 maxTopicBytes=${config.maxTopicBytes}，已拒绝写入。请精简或拆分主题。`);
    err.code = 'TOPIC_TOO_LARGE';
    throw err;
  }
  const topicsDir = path.join(scopeDir, 'topics');
  await fs.mkdir(topicsDir, { recursive: true });
  return withLock(path.join(scopeDir, '__topics__'), async () => {
    const warnings = [];
    const existing = await listTopics(scopeDir, { warnings });
    const found = existing.find(t => t.meta.name === name);
    let file;
    if (input.create === true && found) throw new Error(`主题 ${name} 已存在；如需更新请不要传 create=true。`);
    if (input.create === false && !found) throw new Error(`主题 ${name} 不存在；如需新建请不要传 create=false。`);
    if (found) file = found.file;
    else file = await resolveSafePath(scopeDir, 'topics', `${name}.md`);
    await atomicWrite(file, raw);
    return { name, description, type, modified, path: file, bytes, created: !found, warnings };
  });
}

export async function deleteTopic(rootDir, scopeDir, scopeLabel, inputName) {
  const name = normalizeName(inputName);
  return withLock(path.join(scopeDir, '__topics__'), async () => {
    const warnings = [];
    const topics = await listTopics(scopeDir, { warnings });
    const found = topics.find(t => t.meta.name === name);
    if (!found) throw new Error(`主题 ${name} 不存在。`);
    const trashDir = path.join(rootDir, '.trash', scopeLabel);
    await fs.mkdir(trashDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    let dest = path.join(trashDir, `${stamp}-${name}.md`);
    for (let i = 2; i < 1000; i++) {
      try { await fs.access(dest); dest = path.join(trashDir, `${stamp}-${name}-${i}.md`); } catch { break; }
    }
    try { await fs.rename(found.file, dest); }
    catch { await fs.copyFile(found.file, dest); await fs.unlink(found.file); }
    return { ok: true, name, originalPath: found.file, trashPath: dest, warnings };
  });
}

export function instructionPath(scopeDir) {
  return path.join(scopeDir, 'INSTRUCTIONS.md');
}

export async function readInstruction(scopeDir) {
  const file = instructionPath(scopeDir);
  try {
    const content = await fs.readFile(file, 'utf8');
    const stat = await fs.stat(file);
    return { exists: true, content, path: file, bytes: Buffer.byteLength(content, 'utf8'), mtimeMs: stat.mtimeMs };
  } catch (e) {
    if (e.code === 'ENOENT') return { exists: false, content: '', path: file, bytes: 0, mtimeMs: 0 };
    throw e;
  }
}

export async function writeInstruction(scopeDir, content) {
  if (typeof content !== 'string') throw new Error('INSTRUCTIONS 内容必须是字符串。');
  const raw = content.replace(/\r\n/g, '\n');
  if (Buffer.byteLength(raw, 'utf8') > 1024 * 1024) throw new Error('INSTRUCTIONS 文件过大（最多 1MB）。');
  const file = instructionPath(scopeDir);
  await withLock(file, async () => { await atomicWrite(file, raw); });
  return { path: file, bytes: Buffer.byteLength(raw, 'utf8') };
}

export async function readOptionalFile(file) {
  try {
    const content = await fs.readFile(file, 'utf8');
    return { exists: true, content, path: file, bytes: Buffer.byteLength(content, 'utf8') };
  } catch (e) {
    if (e.code === 'ENOENT') return { exists: false, content: '', path: file, bytes: 0 };
    throw e;
  }
}
