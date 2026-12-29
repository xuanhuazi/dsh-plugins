import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULT_CONFIG, loadConfig, saveConfig, validateConfigPatch } from './config.js';
import { defaultRootDir, resolveScope, normalizeCwd, shortKey, writeScopeMap, readScopeMap, VALID_TYPES, normalizeName } from './paths.js';
import { listTopics, readTopicFile, saveTopic, deleteTopic, readInstruction, writeInstruction, readOptionalFile, parseTopic, validateTopicMeta } from './store.js';
import { rebuildScopeIndex, readIndexSlice, sliceBudget, generateIndex, indexBudgetStats } from './indexer.js';
import { rankTopics, tokenize } from './search.js';
import { assertSafeToStore } from './guard.js';
import { buildPromptSections } from './prompt.js';

const SCOPE_ORDER = ['user', 'project', 'local'];
const TARGET_KEY = /^[a-f0-9]{16}$/;

function uniqueWarnings(...lists) {
  const out = [];
  for (const list of lists) for (const w of list || []) if (!out.includes(w)) out.push(w);
  return out;
}

function projectRootOf(sourcePath) {
  if (!sourcePath) return undefined;
  const normalized = normalizeCwd(sourcePath);
  if (path.basename(normalized).toLowerCase() === '.git') return path.dirname(normalized);
  return normalized;
}

export class MemoryService {
  constructor({ rootDir = defaultRootDir(), getCwd = () => undefined } = {}) {
    this.rootDir = rootDir;
    this.getCwd = getCwd;
  }

  async config() { return loadConfig(this.rootDir); }

  cwdOf(sessionId) {
    try { return normalizeCwd(this.getCwd(sessionId)); } catch { return undefined; }
  }

  async resolve(scope, sessionId, targetKey) {
    if (scope !== 'user' && targetKey) {
      if (!['project', 'local'].includes(scope)) throw new Error(`未知作用域：${String(scope)}`);
      const key = String(targetKey);
      if (!TARGET_KEY.test(key)) throw new Error('无效的作用域键。');
      const folder = scope === 'project' ? 'projects' : 'local';
      const dir = path.join(this.rootDir, folder, key);
      const map = await readScopeMap(this.rootDir);
      const mapped = map[key];
      const sourcePath = mapped && mapped.scope === scope ? mapped.sourcePath : undefined;
      try { await fsp.access(path.join(dir, 'topics')); }
      catch { return { scope, dir, key, sourcePath, available: false, reason: '未找到该作用域的本地记忆目录。' }; }
      return {
        scope, dir, key, available: true, sourcePath,
        cwd: scope === 'project' ? projectRootOf(sourcePath) : sourcePath,
      };
    }
    const cwd = this.cwdOf(sessionId);
    const info = await resolveScope(this.rootDir, scope, cwd);
    return { ...info, cwd };
  }

  async requireScope(scope, sessionId, targetKey) {
    const info = await this.resolve(scope, sessionId, targetKey);
    if (!info.available && scope === 'local' && info.dir) {
      // Local overrides are optional: the first visit or save creates the directory lazily.
      await fsp.mkdir(path.join(info.dir, 'topics'), { recursive: true });
      info.available = true;
    }
    if (!info.available) { const err = new Error(info.reason || '无法解析作用域。'); err.code = 'SCOPE_UNAVAILABLE'; throw err; }
    if (info.key && info.sourcePath) await writeScopeMap(this.rootDir, [info]).catch(() => {});
    return info;
  }

  async scopesFor(sessionId) {
    const out = [];
    for (const scope of SCOPE_ORDER) out.push(await this.resolve(scope, sessionId));
    return out;
  }

  async status(sessionId) {
    const { config, warnings } = await this.config();
    const scopes = [];
    const indexStats = {};
    const recentTopics = [];
    const allWarnings = [...warnings];
    for (const info of await this.scopesFor(sessionId)) {
      if (!info.available) {
        scopes.push({ scope: info.scope, available: false, reason: info.reason });
        continue;
      }
      const rebuilt = await rebuildScopeIndex(info.dir, config);
      indexStats[info.scope] = rebuilt.stats;
      for (const w of rebuilt.warnings) if (!allWarnings.includes(w)) allWarnings.push(w);
      scopes.push({ scope: info.scope, available: true, dir: info.dir, key: info.key, sourcePath: info.sourcePath });
      for (const topic of rebuilt.topics) recentTopics.push({
        scope: info.scope, name: topic.meta.name, description: topic.meta.description,
        type: topic.meta.type, modified: topic.meta.modified, mtimeMs: topic.mtimeMs,
      });
    }
    recentTopics.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name));
    return {
      dataDir: this.rootDir,
      autoMemoryEnabled: config.autoMemoryEnabled,
      config,
      scopes,
      budgets: {
        indexLines: config.indexBudgetLines, indexBytes: config.indexBudgetBytes,
        instructionBytes: config.instructionBudgetBytes, maxTopicBytes: config.maxTopicBytes,
      },
      indexStats,
      recentTopics: recentTopics.slice(0, 3),
      warnings: allWarnings,
    };
  }

  async catalog(sessionId) {
    const { config, warnings } = await this.config();
    const allWarnings = [...warnings];
    const root = this.rootDir;
    const map = await readScopeMap(root);
    const scopes = [];
    const budgets = {
      indexLines: config.indexBudgetLines, indexBytes: config.indexBudgetBytes,
      instructionBytes: config.instructionBudgetBytes, maxTopicBytes: config.maxTopicBytes,
    };
    const addScope = async (scope, key, dir, sourcePath) => {
      const ownWarnings = [];
      let topicsCount = 0;
      let indexStats = {};
      try {
        const rebuilt = await rebuildScopeIndex(dir, config);
        topicsCount = rebuilt.topics.length;
        indexStats = rebuilt.stats;
    ownWarnings.push(...uniqueWarnings(rebuilt.warnings, rebuilt.stats.warnings));
      } catch (e) { ownWarnings.push(String((e && e.message) || e)); }
      for (const w of ownWarnings) if (!allWarnings.includes(w)) allWarnings.push(w);
      scopes.push({
        scope, key, dir, sourcePath: sourcePath || undefined,
        displayPath: scope === 'user' ? '' : (sourcePath ? (scope === 'project' ? projectRootOf(sourcePath) : normalizeCwd(sourcePath)) : key),
        available: true, topicsCount, indexStats, warnings: ownWarnings,
      });
    };
    const listDirs = async (folder) => {
      try {
        return (await fsp.readdir(path.join(root, folder), { withFileTypes: true }))
          .filter(d => d.isDirectory()).map(d => d.name);
      } catch { return []; }
    };
    await addScope('user', 'user', path.join(root, 'user'), undefined);
    scopes[0].displayPath = '跨项目共享';
    const projectKeys = new Set(await listDirs('projects'));
    const localKeys = new Set(await listDirs('local'));
    let current;
    if (sessionId) {
      current = { cwd: this.cwdOf(sessionId) };
      try {
        const p = await this.resolve('project', sessionId);
        if (p.available) { projectKeys.add(p.key); current.projectKey = p.key; await writeScopeMap(root, [p]); }
      } catch {}
      try {
        const l = await this.resolve('local', sessionId);
        if (l.available) { localKeys.add(l.key); current.localKey = l.key; await writeScopeMap(root, [l]); }
      } catch {}
      Object.assign(map, await readScopeMap(root));
    }
    for (const key of [...projectKeys].sort()) {
      const mapped = map[key];
      const sourcePath = mapped && mapped.scope === 'project' ? mapped.sourcePath : undefined;
      await addScope('project', key, path.join(root, 'projects', key), sourcePath);
    }
    for (const key of [...localKeys].sort((a, b) => String(map[a]?.sourcePath || a).localeCompare(String(map[b]?.sourcePath || b)))) {
      const mapped = map[key];
      const sourcePath = mapped && mapped.scope === 'local' ? mapped.sourcePath : undefined;
      await addScope('local', key, path.join(root, 'local', key), sourcePath);
    }
    const projects = scopes.filter(s => s.scope === 'project');
    const locals = scopes.filter(s => s.scope === 'local');
    projects.sort((a, b) => String(a.displayPath).localeCompare(String(b.displayPath)));
    return {
      dataDir: root,
      autoMemoryEnabled: config.autoMemoryEnabled,
      config,
      budgets,
      scopes: [scopes[0], ...projects, ...locals],
      counts: { user: scopes[0].topicsCount, projects: projects.length, locals: locals.length },
      warnings: [...warnings],
      ...(current ? { current } : {}),
    };
  }

  async list(scope, sessionId, targetKey) {
    const { config } = await this.config();
    const info = await this.requireScope(scope, sessionId, targetKey);
    const rebuilt = await rebuildScopeIndex(info.dir, config);
    let instructionFiles = [];
    if (scope === 'user' || scope === 'local') {
      const file = await readInstruction(info.dir);
      instructionFiles.push({ name: 'INSTRUCTIONS.md', editable: true, exists: file.exists, content: file.content, path: file.path, bytes: file.bytes });
    } else {
      const base = info.cwd;
      if (base) {
        for (const name of ['AGENTS.md', 'CLAUDE.md']) {
          const file = await readOptionalFile(path.join(base, name));
          instructionFiles.push({ name, editable: false, exists: file.exists, content: file.content, path: file.path, bytes: file.bytes, managedBy: 'DSH built-in' });
        }
      }
    }
    return {
      scope, available: true, dir: info.dir, key: info.key, scopeSourcePath: info.sourcePath,
      topics: rebuilt.topics.map(t => ({
        name: t.meta.name, description: t.meta.description, type: t.meta.type,
        modified: t.meta.modified, path: t.file, size: t.size,
      })),
      instructionFiles,
      indexStats: rebuilt.stats,
      warnings: uniqueWarnings(rebuilt.warnings, rebuilt.stats.warnings),
      config,
    };
  }

  async findTopic(info, name, warnings = []) {
    const normalized = normalizeName(name);
    const topics = await listTopics(info.dir, { warnings });
    return topics.find(t => t.meta.name === normalized);
  }

  async read(scope, name, sessionId, targetKey) {
    const info = await this.requireScope(scope, sessionId, targetKey);
    const warnings = [];
    const topic = await this.findTopic(info, name, warnings);
    if (!topic) throw new Error(`主题 ${normalizeName(name)} 在 ${scope} 作用域中不存在。`);
    return { scope, meta: topic.meta, content: topic.content, raw: topic.raw, path: topic.file, warnings };
  }

  async save(scope, input, sessionId, targetKey) {
    const { config } = await this.config();
    const info = await this.requireScope(scope, sessionId, targetKey);
    assertSafeToStore(input?.description ?? '', input?.content ?? '');
    const saved = await saveTopic(info.dir, input, config);
    const rebuilt = await rebuildScopeIndex(info.dir, config);
    return {
      ok: true, scope, path: saved.path, created: saved.created, meta: {
        name: saved.name, description: saved.description, type: saved.type, modified: saved.modified,
      }, bytes: saved.bytes, indexStats: rebuilt.stats,
      warnings: uniqueWarnings(saved.warnings, rebuilt.warnings, rebuilt.stats.warnings),
    };
  }

  async delete(scope, name, sessionId, targetKey) {
    const { config } = await this.config();
    const info = await this.requireScope(scope, sessionId, targetKey);
    const deleted = await deleteTopic(this.rootDir, info.dir, `${scope}-${info.key || 'default'}`, name);
    const rebuilt = await rebuildScopeIndex(info.dir, config);
    return { ok: true, scope, name: deleted.name, trashPath: deleted.trashPath, indexStats: rebuilt.stats, warnings: uniqueWarnings(deleted.warnings, rebuilt.warnings, rebuilt.stats.warnings) };
  }

  async search(query, options = {}, sessionId) {
    const { config, warnings } = await this.config();
    const scope = options.scope || 'all';
    if (!['all', ...SCOPE_ORDER].includes(scope)) throw new Error('scope 必须是 all、user、project、local 之一。');
    if (options.type && !VALID_TYPES.includes(options.type)) throw new Error(`type 必须是 ${VALID_TYPES.join(' / ')} 之一。`);
    const limit = Math.min(100, Math.max(1, Number(options.limit) || config.searchResultLimit));
    const all = [];
    const allWarnings = [...warnings];
    for (const info of await this.scopesFor(sessionId)) {
      if (scope !== 'all' && info.scope !== scope) continue;
      if (!info.available) { if (scope !== 'all') allWarnings.push(info.reason); continue; }
      const tw = [];
      const topics = await listTopics(info.dir, { warnings: tw });
      for (const w of tw) allWarnings.push(`${scope}:${w}`);
      for (const topic of topics) all.push({ ...topic, scope: info.scope });
    }
    const results = rankTopics(all, query, { scope: 'all', type: options.type, limit });
    await this.writeSearchCache(all).catch(() => {});
    return { results, warnings: allWarnings };
  }

  async writeSearchCache(topics) {
    await fsp.mkdir(path.join(this.rootDir, 'index'), { recursive: true });
    const entries = topics.map(t => ({
      scope: t.scope, name: t.meta.name, type: t.meta.type, description: t.meta.description,
      mtimeMs: t.mtimeMs, size: t.size, tokens: tokenize(`${t.meta.name} ${t.meta.description} ${t.content}`),
    }));
    await fsp.writeFile(path.join(this.rootDir, 'index', 'search.json'), JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), entries }), 'utf8');
  }

  async readInstructionFile(scope, sessionId, targetKey) {
    const info = await this.requireScope(scope, sessionId, targetKey);
    if (scope === 'project') throw new Error('project 作用域的规则由 DSH 内置的 AGENTS.md/CLAUDE.md 管理，插件不写入。');
    return readInstruction(info.dir);
  }

  async writeInstruction(scope, content, sessionId, targetKey) {
    if (scope === 'project') throw new Error('project 作用域的规则由 DSH 内置的 AGENTS.md/CLAUDE.md 管理，插件不可写入。');
    assertSafeToStore(content);
    const info = await this.requireScope(scope, sessionId, targetKey);
    return writeInstruction(info.dir, content);
  }

  async updateConfig(patch) {
    return saveConfig(this.rootDir, patch);
  }

  async setAutoMemory(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('enabled 必须是布尔值。');
    return saveConfig(this.rootDir, { autoMemoryEnabled: enabled });
  }

  async rebuildIndex(scope, sessionId, targetKey) {
    const { config, warnings } = await this.config();
    const out = { ok: true, stats: {}, warnings: [...warnings] };
    const list = scope ? [scope] : SCOPE_ORDER;
    for (const s of list) {
      if (!SCOPE_ORDER.includes(s)) throw new Error(`未知作用域：${s}`);
      const info = await this.resolve(s, sessionId, targetKey);
      if (!info.available) { if (scope) throw new Error(info.reason); continue; }
      const rebuilt = await rebuildScopeIndex(info.dir, config);
      out.stats[s] = rebuilt.stats;
      for (const w of [...rebuilt.warnings, ...rebuilt.stats.warnings]) if (!out.warnings.includes(w)) out.warnings.push(w);
    }
    return out;
  }

  async promptFor(sessionId) {
    const { config, warnings } = await this.config();
    const scopes = [];
    for (const info of await this.scopesFor(sessionId)) {
      if (!info.available) { scopes.push({ scope: info.scope, available: false }); continue; }
      const entry = { scope: info.scope, available: true };
      if (info.scope === 'user' || info.scope === 'local') {
        const f = await readInstruction(info.dir);
        entry.instructions = f.exists ? f.content : '';
      }
      if (config.autoMemoryEnabled) {
        await rebuildScopeIndex(info.dir, config);
        const slice = await readIndexSlice(info.dir, config);
        entry.indexText = slice.text;
        for (const w of [...slice.warnings]) if (!warnings.includes(w)) warnings.push(`${info.scope}: ${w}`);
      }
      scopes.push(entry);
    }
    return { text: buildPromptSections({ config, scopes, warnings }), config, warnings };
  }

  /** Synchronous prompt rendering for DSH systemPrompt callbacks. */
  promptSync(sessionId) {
    let config = { ...DEFAULT_CONFIG };
    const warnings = [];
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(this.rootDir, 'config.json'), 'utf8'));
      const checked = validateConfigPatch(raw);
      config = { ...config, ...checked };
    } catch (e) {
      if (e && e.code !== 'ENOENT') warnings.push(`config.json 无法解析，已回退默认配置：${e.message || e}`);
    }
    const cwd = this.cwdOf(sessionId);
    const entries = new Map();
    const scopeInfo = (scope) => {
      if (entries.has(scope)) return entries.get(scope);
      let info;
      if (scope === 'user') info = { scope, available: true, dir: path.join(this.rootDir, 'user') };
      else if (!cwd) info = { scope, available: false };
      else if (scope === 'local') info = { scope, available: true, dir: path.join(this.rootDir, 'local', shortKey(cwd)), cwd };
      else {
        let repoPath = cwd;
        try {
          const out = execFileSync('git', ['-C', cwd, 'rev-parse', '--git-common-dir'], { encoding: 'utf8', timeout: 3000, windowsHide: true }).trim();
          if (out) {
            let resolved = path.resolve(cwd, out);
            try { resolved = fs.realpathSync(resolved); } catch {}
            repoPath = normalizeCwd(resolved);
          }
        } catch { try { repoPath = normalizeCwd(fs.realpathSync(cwd)); } catch {} }
        info = { scope, available: true, dir: path.join(this.rootDir, 'projects', shortKey(repoPath)), cwd, sourcePath: repoPath };
      }
      entries.set(scope, info);
      return info;
    };
    const scopes = [];
    for (const scope of SCOPE_ORDER) {
      const info = scopeInfo(scope);
      if (!info.available) { scopes.push({ scope, available: false }); continue; }
      const entry = { scope, available: true };
      if (scope === 'user' || scope === 'local') {
        try { entry.instructions = fs.readFileSync(path.join(info.dir, 'INSTRUCTIONS.md'), 'utf8'); } catch { entry.instructions = ''; }
      }
      if (config.autoMemoryEnabled) {
        const topicDir = path.join(info.dir, 'topics');
        const topics = [];
        try {
          for (const file of fs.readdirSync(topicDir).filter(n => n.endsWith('.md') && !n.startsWith('.')).sort()) {
            const abs = path.join(topicDir, file);
            try {
              const raw = fs.readFileSync(abs, 'utf8');
              const parsed = parseTopic(raw);
              const stat = fs.statSync(abs);
              topics.push({ meta: validateTopicMeta(parsed.meta, stat.mtime.toISOString()), content: parsed.content, raw, file: abs, size: Buffer.byteLength(raw, 'utf8'), mtimeMs: stat.mtimeMs });
            } catch {}
          }
        } catch {}
        const indexText = generateIndex(topics);
        const slice = sliceBudget(indexText, config.indexBudgetLines, config.indexBudgetBytes);
        const stats = indexBudgetStats(indexText, config);
        for (const w of [...stats.warnings, ...(slice.truncated ? [`${scope} 索引超过预算，注入时已截断。`] : [])]) if (!warnings.includes(w)) warnings.push(w);
        entry.indexText = slice.text;
        try {
          fs.mkdirSync(info.dir, { recursive: true });
          fs.writeFileSync(path.join(info.dir, 'MEMORY.md'), indexText, 'utf8');
        } catch {}
      }
      scopes.push(entry);
    }
    return { text: buildPromptSections({ config, scopes, warnings }), config, warnings };
  }
}

export function createMemoryService(options) { return new MemoryService(options); }
