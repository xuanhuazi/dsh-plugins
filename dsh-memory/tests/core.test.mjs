import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createMemoryService } from '../src/core/memory.js';
import { DEFAULT_CONFIG, loadConfig, saveConfig, validateConfigPatch } from '../src/core/config.js';
import { resolveScope, normalizeName, resolveSafePath, defaultRootDir } from '../src/core/paths.js';
import { sliceBudget, generateIndex, indexBudgetStats } from '../src/core/indexer.js';
import { tokenize, rankTopics } from '../src/core/search.js';
import { detectSensitive, assertSafeToStore } from '../src/core/guard.js';
import { parseTopic, serializeTopic } from '../src/core/store.js';

async function tempDir(prefix) { return await fs.mkdtemp(path.join(os.tmpdir(), prefix)); }

test('config defaults, invalid fallback and validation', async () => {
  const root = await tempDir('dsh-mem-cfg-');
  try {
    const fresh = await loadConfig(root);
    assert.deepEqual(fresh.config, DEFAULT_CONFIG);
    await fs.writeFile(path.join(root, 'config.json'), '{ bad json');
    const bad = await loadConfig(root);
    assert.deepEqual(bad.config, DEFAULT_CONFIG);
    assert.ok(bad.warnings.length > 0);
    await saveConfig(root, { autoMemoryEnabled: false, searchResultLimit: 3 });
    const saved = await loadConfig(root);
    assert.equal(saved.config.autoMemoryEnabled, false);
    assert.equal(saved.config.searchResultLimit, 3);
    assert.throws(() => validateConfigPatch({ searchResultLimit: 0 }));
    assert.throws(() => validateConfigPatch({ unknownKey: 1 }));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('scope resolution: user stable, project shares git common dir, local isolated, non-git fallback', async () => {
  const base = await tempDir('dsh-mem-scope-');
  const root = path.join(base, 'data');
  const repo = path.join(base, 'repo');
  try {
    await fs.mkdir(path.join(repo, 'a'), { recursive: true });
    await fs.mkdir(path.join(repo, 'b'), { recursive: true });
    let gitOk = true;
    try { execFileSync('git', ['init', '-q', repo]); } catch { gitOk = false; }
    if (gitOk) {
      const a = await resolveScope(root, 'project', path.join(repo, 'a'));
      const b = await resolveScope(root, 'project', path.join(repo, 'b'));
      assert.equal(a.key, b.key);
      const la = await resolveScope(root, 'local', path.join(repo, 'a'));
      const lb = await resolveScope(root, 'local', path.join(repo, 'b'));
      assert.notEqual(la.key, lb.key);
    }
    const u = await resolveScope(root, 'user');
    assert.equal(u.available, true);
    assert.equal(path.basename(u.dir), 'user');
    const missing = await resolveScope(root, 'project', undefined);
    assert.equal(missing.available, false);
    assert.ok(missing.reason);
    const plain = await resolveScope(root, 'project', base);
    assert.equal(plain.available, true);
    assert.ok(plain.key);
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});

test('names and paths are normalized and traversal is rejected', async () => {
  assert.equal(normalizeName(' Testing Preference '), 'testing_preference');
  assert.equal(normalizeName('../evil'), 'evil');
  assert.throws(() => normalizeName('../../'));
  const base = await tempDir('dsh-mem-path-');
  try {
    const inside = await resolveSafePath(base, 'topics', 'ok.md');
    assert.ok(inside.startsWith(await fs.realpath(base)));
    await assert.rejects(() => resolveSafePath(base, '..', 'outside.md'));
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});

test('frontmatter roundtrip and malformed file handling', () => {
  const raw = serializeTopic({ name: 'n', description: 'desc: with colon', type: 'reference', modified: '2026-01-01T00:00:00.000Z', content: 'Body\nline2' });
  const parsed = parseTopic(raw);
  assert.equal(parsed.meta.name, 'n');
  assert.equal(parsed.meta.description, 'desc: with colon');
  assert.equal(parsed.content, 'Body\nline2');
  assert.throws(() => parseTopic('no frontmatter'));
});

test('index generation, deterministic ordering and budget truncation', () => {
  const topics = [
    { meta: { name: 'z_role', description: 'role', type: 'user' }, file: 'C:/x/topics/z_role.md' },
    { meta: { name: 'a_arch', description: 'arch', type: 'project' }, file: 'C:/x/topics/a_arch.md' },
    { meta: { name: 'b_fix', description: 'fix', type: 'feedback' }, file: 'C:/x/topics/b_fix.md' },
  ];
  const idx = generateIndex(topics);
  assert.ok(idx.startsWith('# Memory Index'));
  assert.ok(idx.indexOf('z_role') < idx.indexOf('b_fix'));
  assert.ok(idx.indexOf('b_fix') < idx.indexOf('a_arch'));
  assert.ok(idx.includes('(topics/z_role.md)'));
  const lines = Array.from({ length: 25 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
  const cut = sliceBudget(lines, 20, 100000);
  assert.equal(cut.truncated, true);
  assert.equal(cut.lines, 20);
  const bytes = sliceBudget('一二三四五六七八九十', 100, 6);
  assert.equal(bytes.truncated, true);
  assert.ok(Buffer.byteLength(bytes.text, 'utf8') <= 6);
  assert.equal(sliceBudget('a\nb\n', 2, 100).truncated, false);
  const stats = indexBudgetStats('x\n'.repeat(9), { ...DEFAULT_CONFIG, indexBudgetLines: 10, indexWarnRatio: 0.8 });
  assert.equal(stats.truncated, false);
  assert.ok(stats.warnings.length > 0);
});

test('guard rejects credential values and allows safe guidance', () => {
  assert.ok(detectSensitive('password = supersecret123').length > 0);
  assert.ok(detectSensitive('Bearer abcdefghijklmnop').length > 0);
  assert.ok(detectSensitive('sk-abcdefghijklmnopqrstuvwxyz').length > 0);
  assert.ok(detectSensitive('AKIAABCDEFGHIJKLMNOP').length > 0);
  assert.equal(detectSensitive('凭据存放位置：backend/.env，由管理员维护').length, 0);
  assert.throws(() => assertSafeToStore('token=abcdefgh12345678'), /敏感/);
});

test('memory service CRUD, index rebuild, search and prompt injection', async () => {
  const base = await tempDir('dsh-mem-svc-');
  const root = path.join(base, 'data');
  const cwd = path.join(base, 'work');
  await fs.mkdir(cwd, { recursive: true });
  const service = createMemoryService({ rootDir: root, getCwd: () => cwd });
  try {
    const saved = await service.save('user', { name: 'Testing Preference', type: 'feedback', description: '用户偏好先跑失败测试再改实现', content: '先写/运行失败测试，再修改实现；禁止只跑 happy path。' }, 's1');
    assert.equal(saved.meta.name, 'testing_preference');
    assert.equal(saved.created, true);
    assert.ok(saved.indexStats.lines >= 2);
    const again = await service.save('user', { name: 'testing_preference', type: 'feedback', description: '更新后的摘要', content: '更新正文 English keyword zanzibar' }, 's1');
    assert.equal(again.created, false);
    const files = await fs.readdir(path.join(root, 'user', 'topics'));
    assert.deepEqual(files, ['testing_preference.md']);
    const idx = await fs.readFile(path.join(root, 'user', 'MEMORY.md'), 'utf8');
    assert.ok(idx.includes('testing_preference'));
    assert.ok(idx.includes('更新后的摘要'));
    const rd = await service.read('user', 'testing_preference', 's1');
    assert.ok(rd.raw.startsWith('---\n'));
    assert.ok(rd.content.includes('zanzibar'));
    const search = await service.search('zanzibar', {}, 's1');
    assert.equal(search.results.length, 1);
    assert.equal(search.results[0].name, 'testing_preference');
    assert.ok(search.results[0].snippet.includes('zanzibar'));
    const zh = await service.search('失败测试', {}, 's1');
    assert.equal(zh.results.length, 0); // updated body no longer contains that Chinese phrase
    await service.save('user', { name: 'zh_topic', type: 'project', description: '中文测试', content: '这里讨论数据库迁移和备份策略' }, 's1');
    const zh2 = await service.search('数据库迁移', { scope: 'user' }, 's1');
    assert.equal(zh2.results[0].name, 'zh_topic');
    const limited = await service.search('数据库', { limit: 1 }, 's1');
    assert.ok(limited.results.length <= 1);

    await service.writeInstruction('user', 'Always answer concisely.', 's1');
    const on = service.promptSync('s1');
    assert.ok(on.text.includes('Always answer concisely.'));
    assert.ok(on.text.includes('[DSH MEMORY — user index]'));
    assert.ok(on.text.includes('testing_preference'));
    assert.ok(on.text.includes('[DSH MEMORY — rules]'));
    assert.ok(on.text.includes('Memory is fully editable'));
    assert.ok(!on.text.includes('updated body') && !on.text.includes('zanzibar'));
    await service.setAutoMemory(false);
    const off = service.promptSync('s1');
    assert.ok(off.text.includes('Always answer concisely.'));
    assert.ok(!off.text.includes('[DSH MEMORY — user index]'));
    assert.ok(!off.text.includes('[DSH MEMORY — rules]'));
    assert.equal((await service.config()).config.autoMemoryEnabled, false);
    await service.setAutoMemory(true);

    const list = await service.list('user', 's1');
    assert.equal(list.topics.length, 2);
    assert.equal(list.instructionFiles[0].name, 'INSTRUCTIONS.md');
    const status = await service.status('s1');
    assert.equal(status.autoMemoryEnabled, true);
    assert.ok(status.indexStats.user);
    assert.ok(status.recentTopics.length >= 2);

    const del = await service.delete('user', 'testing_preference', 's1');
    assert.equal(del.ok, true);
    await assert.rejects(() => service.read('user', 'testing_preference', 's1'));
    const trashFiles = await fs.readdir(path.join(root, '.trash', 'user-user'));
    assert.ok(trashFiles.some(n => n.endsWith('-testing_preference.md')));
    assert.ok(!(await fs.readFile(path.join(root, 'user', 'MEMORY.md'), 'utf8')).includes('testing_preference'));

    await assert.rejects(() => service.save('user', { name: 'secret_topic', type: 'reference', description: 'bad', content: 'password = verysecret123' }, 's1'), /敏感/);
    await service.updateConfig({ maxTopicBytes: 256 });
    await assert.rejects(() => service.save('user', { name: 'too_big', type: 'reference', description: 'big', content: 'x'.repeat(500) }, 's1'), /maxTopicBytes/);
    await service.updateConfig({ maxTopicBytes: 16384 });
    const rebuilt = await service.rebuildIndex('user', 's1');
    assert.ok(rebuilt.stats.user);
    const unavailable = await service.list('project', 's-missing');
    assert.equal(unavailable.available, true);
    const noCwdService = createMemoryService({ rootDir: root, getCwd: () => undefined });
    await assert.rejects(() => noCwdService.list('project', 'x'), /工作目录/);
    const noCwdStatus = await noCwdService.status('x');
    assert.equal(noCwdStatus.scopes.find(s => s.scope === 'project').available, false);
    assert.equal(noCwdStatus.scopes.find(s => s.scope === 'user').available, true);
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});

test('search tokenizer handles English tokens, stopwords and Chinese bigrams', () => {
  const tokens = tokenize('The database 数据库迁移和备份');
  assert.ok(tokens.includes('database'));
  assert.ok(!tokens.includes('the') && !tokens.includes('and'));
  assert.ok(tokens.includes('数据') && tokens.includes('据库'));
  assert.equal(rankTopics([], '', {}).length, 0);
});
