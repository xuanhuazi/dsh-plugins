import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createMemoryService } from '../src/core/memory.js';
import { createMemoryTools } from '../src/host/tools.js';
import { createMemoryCommand } from '../src/host/commands.js';
import { createMemoryApiHandler } from '../src/host/api.js';

async function setup() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-mem-host-'));
  const root = path.join(base, 'data');
  const cwd = path.join(base, 'work');
  await fs.mkdir(cwd, { recursive: true });
  const service = createMemoryService({ rootDir: root, getCwd: () => cwd });
  return { base, root, cwd, service };
}

test('host tools: save/search/read/delete with agent session id', async () => {
  const { base, service } = await setup();
  try {
    const tools = Object.fromEntries(createMemoryTools(service).map(t => [t.name, t]));
    assert.deepEqual(Object.keys(tools).sort(), ['memory_delete', 'memory_read', 'memory_save', 'memory_search']);
    const exec = { agent: { id: 'session-test' } };
    const saved = JSON.parse(await tools.memory_save.execute({ scope: 'project', type: 'project', name: 'Arch Note', description: '架构决策', content: '使用本地插件架构，不引入外部服务。' }, exec));
    assert.equal(saved.ok, true);
    assert.equal(saved.meta.name, 'arch_note');
    assert.equal(saved.created, true);
    const search = JSON.parse(await tools.memory_search.execute({ query: '架构决策' }, exec));
    assert.equal(search.results.length, 1);
    assert.equal(search.results[0].scope, 'project');
    const raw = await tools.memory_read.execute({ scope: 'project', name: 'arch_note' }, exec);
    assert.ok(raw.includes('name: arch_note'));
    assert.equal(tools.memory_read.output.render({}, raw)[0].type, 'text');
    const updated = JSON.parse(await tools.memory_save.execute({ scope: 'project', type: 'feedback', name: 'arch_note', description: '更新后的摘要', content: '可修改已有主题，也可新增和删除。' }, exec));
    assert.equal(updated.ok, true);
    assert.equal(updated.created, false);
    const rawUpdated = await tools.memory_read.execute({ scope: 'project', name: 'arch_note' }, exec);
    assert.ok(rawUpdated.includes('可修改已有主题'));
    assert.ok(rawUpdated.includes('type: feedback'));
    const deleted = JSON.parse(await tools.memory_delete.execute({ scope: 'project', name: 'arch_note' }, exec));
    assert.equal(deleted.ok, true);
    await assert.rejects(() => tools.memory_save.execute({ scope: 'project', type: 'project', name: 'bad', description: 'bad', content: 'api_key = abcdefghijklmnop' }, exec), /敏感/);
    await assert.rejects(() => tools.memory_search.execute({ query: '' }, exec), /非空/);
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});

test('host /memory command: status, search, path, on/off and errors', async () => {
  const { base, root, service } = await setup();
  try {
    let changed = [];
    const cmd = createMemoryCommand(service, { getRootDir: () => root, onAutoMemoryChanged: async (v) => changed.push(v) });
    assert.equal(cmd.name, 'memory');
    const inv = { agent: { id: 'session-cmd' } };
    await service.save('user', { name: 'cmd_topic', type: 'reference', description: '命令测试', content: 'unique needle zzz' }, 'session-cmd');
    const status = await cmd.handler({ ...inv, rawInput: '' });
    assert.equal(status.kind, 'success');
    assert.ok(status.text.includes(root));
    assert.ok(status.text.includes('cmd_topic'));
    const search = await cmd.handler({ ...inv, rawInput: 'search needletoken' });
    assert.ok(search.text.includes('没有匹配'));
    const searchOk = await cmd.handler({ ...inv, rawInput: 'search zzz' });
    assert.ok(searchOk.text.includes('cmd_topic'));
    const pathRes = await cmd.handler({ ...inv, rawInput: 'path user' });
    assert.equal(pathRes.kind, 'success');
    assert.ok(pathRes.text.includes(path.join(root, 'user')));
    const off = await cmd.handler({ ...inv, rawInput: 'off' });
    assert.equal(off.kind, 'success');
    assert.deepEqual(changed, [false]);
    assert.equal((await service.status('session-cmd')).autoMemoryEnabled, false);
    const on = await cmd.handler({ ...inv, rawInput: 'on' });
    assert.equal(on.kind, 'success');
    assert.deepEqual(changed, [false, true]);
    const bad = await cmd.handler({ ...inv, rawInput: 'wat' });
    assert.equal(bad.kind, 'error');
    const searchEmpty = await cmd.handler({ ...inv, rawInput: 'search' });
    assert.equal(searchEmpty.kind, 'error');
    const badPath = await cmd.handler({ ...inv, rawInput: 'path nowhere' });
    assert.equal(badPath.kind, 'error');
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});

test('host API handler: envelopes, CRUD and auto-memory callback', async () => {
  const { base, service } = await setup();
  try {
    const changed = [];
    const handle = createMemoryApiHandler(service, { onAutoMemoryChanged: async (v) => changed.push(v) });
    const save = await handle('dsh-memory/save', { scope: 'user', sessionId: 's-api', topic: { name: 'api note', type: 'reference', description: '接口测试', content: 'api body' } });
    assert.equal(save.ok, true);
    assert.equal(save.value.meta.name, 'api_note');
    const list = await handle('dsh-memory/list', { scope: 'user', sessionId: 's-api' });
    assert.equal(list.ok, true);
    assert.equal(list.value.topics.length, 1);
    assert.ok(Array.isArray(list.value.instructionFiles));
    const read = await handle('dsh-memory/read', { scope: 'user', name: 'api_note', sessionId: 's-api' });
    assert.equal(read.ok, true);
    assert.ok(read.value.raw.includes('api_note'));
    const search = await handle('dsh-memory/search', { query: 'api', sessionId: 's-api' });
    assert.equal(search.ok, true);
    assert.equal(search.value.results.length, 1);
    const status = await handle('dsh-memory/status', { sessionId: 's-api' });
    assert.equal(status.ok, true);
    assert.equal(status.value.autoMemoryEnabled, true);
    const off = await handle('dsh-memory/setAutoMemory', { enabled: false });
    assert.equal(off.ok, true);
    assert.deepEqual(changed, [false]);
    const cfg = await handle('dsh-memory/updateConfig', { patch: { indexBudgetLines: 100 } });
    assert.equal(cfg.ok, true);
    assert.equal(cfg.value.config.indexBudgetLines, 100);
    const rebuild = await handle('dsh-memory/rebuildIndex', { scope: 'user', sessionId: 's-api' });
    assert.equal(rebuild.ok, true);
    assert.ok(rebuild.value.stats.user);
    const instrRead = await handle('dsh-memory/readInstruction', { scope: 'user', sessionId: 's-api' });
    assert.equal(instrRead.ok, true);
    assert.equal(instrRead.value.exists, false);
    const instrWrite = await handle('dsh-memory/writeInstruction', { scope: 'user', content: 'inst', sessionId: 's-api' });
    assert.equal(instrWrite.ok, true);
    const del = await handle('dsh-memory/delete', { scope: 'user', name: 'api_note', sessionId: 's-api' });
    assert.equal(del.ok, true);
    const unknown = await handle('dsh-memory/nope', {});
    assert.equal(unknown.ok, false);
    assert.equal(unknown.error.code, 'UNKNOWN_ENDPOINT');
    const err = await handle('dsh-memory/read', { scope: 'user', name: 'missing', sessionId: 's-api' });
    assert.equal(err.ok, false);
    assert.equal(typeof err.error.message, 'string');
  } finally { await fs.rm(base, { recursive: true, force: true }); }
});
