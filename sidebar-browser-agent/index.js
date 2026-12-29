/** Host half of the sidebar browser agent: registers the `browser` tool and bridges calls to the Electron renderer. */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const PORT_START = 37821;
const PORT_COUNT = 8;
const PORTS = Array.from({ length: PORT_COUNT }, (_, index) => PORT_START + index);
const ACTIONS = ['open', 'snapshot', 'click', 'fill', 'press', 'evaluate', 'screenshot', 'back', 'forward', 'reload', 'close'];
const DELIVERY_TIMEOUT_MS = 8000;

function corsHeaders(req) {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Private-Network': 'true',
    'Cache-Control': 'no-store',
  };
  if (req.headers['access-control-request-private-network']) headers['Access-Control-Allow-Private-Network'] = 'true';
  return headers;
}

function sendJson(res, status, value, req) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req) });
  res.end(body);
}

function readBody(req, limit = 40 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) { reject(new Error('request body too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

/** Create the loopback command bridge. */
function createBridge(token) {
  const pollers = [];
  const queue = [];
  const inflight = new Map();
  const lastSeen = new Map();
  let nextId = 1;
  let server;
  let port;

  function touch(session) {
    const key = session || '(unknown)';
    const now = Date.now();
    lastSeen.set(key, now);
    for (const [k, at] of lastSeen) {
      if (now - at > 30000) lastSeen.delete(k);
    }
  }

  function recentlySeen(session) {
    if (!session) return false;
    const at = lastSeen.get(session);
    return typeof at === 'number' && Date.now() - at < 20000;
  }

  function deliver(cmd) {
    let index = -1;
    if (cmd.sessionId !== undefined && cmd.sessionId !== null) {
      index = pollers.findIndex(p => p.session === cmd.sessionId);
    }
    if (index < 0 && pollers.length > 0) index = 0;
    if (index < 0) return false;
    const queueIndex = queue.indexOf(cmd);
    if (queueIndex >= 0) queue.splice(queueIndex, 1);
    const poll = pollers.splice(index, 1)[0];
    clearTimeout(poll.timer);
    if (cmd.deliveryTimer) { clearTimeout(cmd.deliveryTimer); cmd.deliveryTimer = undefined; }
    inflight.set(cmd.id, cmd);
    poll.res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(poll.req) });
    poll.res.end(JSON.stringify({ id: cmd.id, payload: cmd.payload, sessionId: cmd.sessionId }));
    return true;
  }

  function rejectQueued(cmd, error) {
    const index = queue.indexOf(cmd);
    if (index >= 0) queue.splice(index, 1);
    if (cmd.deliveryTimer) { clearTimeout(cmd.deliveryTimer); cmd.deliveryTimer = undefined; }
    cmd.reject(error);
  }

  function enqueue(payload, sessionId, signal, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (!port) { reject(new Error('右侧浏览器桥尚未就绪，请稍后重试。')); return; }
      const cmd = {
        id: nextId++, sessionId: sessionId === undefined || sessionId === null ? null : String(sessionId),
        payload, reject, resolve, deliveryTimer: undefined, overallTimer: undefined,
      };
      queue.push(cmd);
      if (!deliver(cmd)) {
        cmd.deliveryTimer = setTimeout(() => {
          const anyClient = [...lastSeen.keys()].some(key => key !== '(unknown)' && recentlySeen(key));
          rejectQueued(cmd, new Error(anyClient || recentlySeen(cmd.sessionId)
            ? '桌面窗口的右侧浏览器桥正忙或刚刷新，请稍后重试。'
            : '桌面窗口的右侧浏览器桥未连接。请确认浏览器自动化插件已启用，并在 DSH 窗口按 Ctrl+R 刷新后重试。'));
        }, DELIVERY_TIMEOUT_MS);
      }
      cmd.overallTimer = setTimeout(() => {
        if (inflight.get(cmd.id) === cmd) {
          inflight.delete(cmd.id);
          reject(new Error(`浏览器操作超时：${payload.action}`));
        }
      }, timeoutMs || 45000);
      const onAbort = () => {
        if (inflight.get(cmd.id) === cmd) {
          inflight.delete(cmd.id);
          clearTimeout(cmd.overallTimer);
          reject(new Error('浏览器操作已取消。'));
        } else {
          rejectQueued(cmd, new Error('浏览器操作已取消。'));
        }
      };
      if (signal) {
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }

  async function saveScreenshot(dataUrl) {
    const match = /^data:image\/png;base64,(.+)$/.exec(dataUrl || '');
    if (!match) throw new Error('截图数据格式无效。');
    const dir = path.join(os.homedir(), '.dsh', 'browser-agent', 'screenshots');
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `screenshot-${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
    await fs.writeFile(file, Buffer.from(match[1], 'base64'));
    return file;
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'OPTIONS') { res.writeHead(204, corsHeaders(req)); res.end(); return; }
    if (req.method === 'GET' && url.pathname === '/hello') { sendJson(res, 200, { ok: true, app: 'dsh-sidebar-browser-agent', version: 1 }, req); return; }
    if (req.method === 'GET' && url.pathname === '/poll') {
      if (url.searchParams.get('token') !== token) { sendJson(res, 403, { ok: false }, req); return; }
      const session = url.searchParams.get('session') || undefined;
      touch(session);
      const poll = { res, req, session, timer: undefined };
      poll.timer = setTimeout(() => {
        const i = pollers.indexOf(poll);
        if (i >= 0) pollers.splice(i, 1);
        if (!res.writableEnded) { res.writeHead(204, corsHeaders(req)); res.end(); }
      }, 15000);
      pollers.push(poll);
      let delivered = false;
      const candidates = [...queue].filter(cmd => cmd.sessionId === undefined || cmd.sessionId === null || cmd.sessionId === session);
      const cmd = candidates[0] || queue[0];
      if (cmd) {
          const qi = queue.indexOf(cmd);
          if (qi >= 0) queue.splice(qi, 1);
          const at = pollers.indexOf(poll);
          if (at >= 0) pollers.splice(at, 1);
          clearTimeout(poll.timer);
          if (cmd.deliveryTimer) clearTimeout(cmd.deliveryTimer);
          inflight.set(cmd.id, cmd);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req) });
          res.end(JSON.stringify({ id: cmd.id, payload: cmd.payload, sessionId: cmd.sessionId }));
          delivered = true;
      }
      if (delivered) return;
      req.on('close', () => {
        if (res.writableEnded) return;
        clearTimeout(poll.timer);
        const i = pollers.indexOf(poll);
        if (i >= 0) pollers.splice(i, 1);
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/result') {
      if (url.searchParams.get('token') !== token) { sendJson(res, 403, { ok: false }, req); return; }
      let body;
      try { body = await readBody(req); } catch (e) { sendJson(res, 400, { ok: false, error: String(e.message || e) }, req); return; }
      const cmd = inflight.get(body.id);
      if (!cmd) { sendJson(res, 200, { ok: true, ignored: true }, req); return; }
      inflight.delete(body.id);
      clearTimeout(cmd.overallTimer);
      try {
        if (body.ok === false) { cmd.reject(new Error(body.error || '浏览器操作失败。')); }
        else if (body.image) {
          const file = await saveScreenshot(body.image);
          cmd.resolve(`截图已保存：${file}`);
        } else { cmd.resolve(typeof body.text === 'string' ? body.text : JSON.stringify(body.data ?? '')); }
      } catch (e) { cmd.reject(e); }
      sendJson(res, 200, { ok: true }, req);
      return;
    }
    sendJson(res, 404, { ok: false, error: 'not found' }, req);
  }

  async function listen() {
    let lastError;
    for (let i = 0; i < PORT_COUNT; i++) {
      const candidate = PORT_START + i;
      try {
        await new Promise((resolve, reject) => {
          const s = http.createServer((req, res) => { void handle(req, res).catch(e => { try { sendJson(res, 500, { ok: false, error: String(e.message || e) }, req); } catch {} }); });
          s.once('error', reject);
          s.listen(candidate, '127.0.0.1', () => { s.removeListener('error', reject); resolve(); });
          server = s;
        });
        port = candidate;
        return candidate;
      } catch (e) { lastError = e; }
    }
    throw lastError || new Error('无法启动右侧浏览器桥。');
  }

  function close() {
    for (const poll of pollers.splice(0)) { clearTimeout(poll.timer); try { poll.res.destroy(); } catch {} }
    for (const cmd of queue.splice(0)) { clearTimeout(cmd.deliveryTimer); clearTimeout(cmd.overallTimer); try { cmd.reject(new Error('浏览器插件已停用。')); } catch {} }
    for (const [, cmd] of inflight) { clearTimeout(cmd.overallTimer); try { cmd.reject(new Error('浏览器插件已停用。')); } catch {} }
    inflight.clear();
    try { server?.close(); } catch {}
  }

  return { listen, close, enqueue, get ready() { return Boolean(port); }, get port() { return port; } };
}

function text(value) { return typeof value === 'string' ? value : JSON.stringify(value); }

export const inject = ['tools', 'connection'];

export function apply(ctx) {
  const token = crypto.randomBytes(32).toString('hex');
  const bridge = createBridge(token);
  let closed = false;
  const starting = bridge.listen().catch(e => { console.error('[sidebar-browser-agent] bridge failed', e); });
  ctx.effect(() => () => { closed = true; bridge.close(); }, 'sidebar-browser-agent: bridge');

  // The page authenticates with an ephemeral token obtained through DSH's
  // authenticated connection RPC; no shared bridge secret is committed to source.
  ctx.inject(['connection', 'webServer'], (scope) => {
    scope.connection.rpc.handle('/dsh-sidebar-browser-agent', async (endpoint) => {
      const action = String(endpoint || '').replace(/^dsh-sidebar-browser-agent\//, '');
      if (action === 'bridge') return { ok: true, value: { token, ports: PORTS } };
      return {
        ok: false,
        error: { code: 'UNKNOWN_ENDPOINT', message: `未知 sidebar-browser-agent 接口：${action}`, details: {} },
      };
    });
  });

  const tool = {
    name: 'browser',
    description: 'Automate the calling conversation\'s built-in DSH desktop right-sidebar browser tab (the same page the user sees). This is the default tool for debugging or viewing web pages; do not use external Chrome/Edge tooling. It works for any conversation, even one that is not currently displayed: it automatically retains that conversation\'s right sidebar, opens/reuses its own browser tab, and drives it in the background without changing the conversation currently displayed by the user. The conversation\'s existing browser tab is reused. Flow: open a URL, take a snapshot to get element refs, then click/fill/press by ref; snapshot again after navigation or DOM changes. Actions: open(url), snapshot, click(ref), fill(ref,text), press(key,ref?), evaluate(code), screenshot, back, forward, reload, close.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ACTIONS, description: 'Operation to perform in the right-sidebar browser.' },
        url: { type: 'string', description: 'For open: HTTP(S) URL to load. A missing scheme defaults to https://.' },
        ref: { type: 'string', description: 'Element ref from a previous snapshot, for example e3.' },
        text: { type: 'string', description: 'For fill: text to enter into the referenced field.' },
        key: { type: 'string', description: 'For press: key name such as Enter, Tab, Escape, ArrowDown or a single character.' },
        code: { type: 'string', description: 'For evaluate: JavaScript expression or statements executed in the page (main world). The result must be JSON-serializable.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: text(value) }],
    },
    async execute(args, exec) {
      if (closed) throw new Error('browser 插件已停用。');
      const action = args && args.action;
      if (!ACTIONS.includes(action)) throw new Error(`未知 browser action：${String(action)}`);
      if (action === 'open' && (typeof args.url !== 'string' || !args.url.trim())) throw new Error('open 需要 url 参数。');
      if (action === 'click' && typeof args.ref !== 'string') throw new Error('click 需要 ref 参数。');
      if (action === 'fill' && (typeof args.ref !== 'string' || typeof args.text !== 'string')) throw new Error('fill 需要 ref 和 text 参数。');
      if (action === 'press' && typeof args.key !== 'string') throw new Error('press 需要 key 参数。');
      if (action === 'evaluate' && typeof args.code !== 'string') throw new Error('evaluate 需要 code 参数。');
      await starting;
      if (!bridge.ready) throw new Error('右侧浏览器桥启动失败。');
      const sessionId = exec && exec.agent ? exec.agent.id : undefined;
      return bridge.enqueue({ action, args }, sessionId, exec && exec.signal, action === 'open' || action === 'screenshot' ? 90000 : 60000);
    },
  };

  ctx.effect(() => ctx.tools.register(tool), 'sidebar-browser-agent: browser tool');
}
