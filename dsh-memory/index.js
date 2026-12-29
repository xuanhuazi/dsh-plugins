import { createMemoryService } from './src/core/memory.js';
import { createMemoryTools } from './src/host/tools.js';
import { createMemoryCommand } from './src/host/commands.js';
import { createMemoryApiHandler } from './src/host/api.js';

export const inject = ['tools', 'commands', 'systemPrompt', 'connection', 'sessions'];

function sessionIdOf(context) {
  if (!context) return undefined;
  if (context.session && context.session.id) return context.session.id;
  if (context.sessionId) return context.sessionId;
  return undefined;
}

export function apply(ctx) {
  const service = createMemoryService({
    getCwd: (sessionId) => {
      try {
        const sessions = ctx.sessions || (ctx.get ? ctx.get('sessions') : undefined);
        const session = sessions && sessions.get ? sessions.get(sessionId) : undefined;
        return session && session.header ? session.header.cwd : undefined;
      } catch { return undefined; }
    },
  });

  let toolDisposer;
  let toolsEnabled;

  const reconcileTools = async (enabled) => {
    const next = Boolean(enabled);
    if (toolsEnabled === next) return;
    toolsEnabled = next;
    if (!next) {
      const d = toolDisposer;
      toolDisposer = undefined;
      if (d) await Promise.resolve(d());
      return;
    }
    const disposers = [];
    for (const tool of createMemoryTools(service)) disposers.push(ctx.tools.register(tool));
    toolDisposer = async () => { for (const d of disposers.reverse()) await Promise.resolve(d()); };
  };

  ctx.effect(() => async () => {
    if (toolDisposer) { try { await toolDisposer(); } catch {} toolDisposer = undefined; }
  }, 'dsh-memory: tool registration');

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'dsh-memory',
    order: 45,
    text(context) {
      try {
        const rendered = service.promptSync(sessionIdOf(context));
        void reconcileTools(rendered.config.autoMemoryEnabled).catch(() => {});
        return rendered.text;
      } catch {
        return '';
      }
    },
  }), 'dsh-memory: system prompt');

  ctx.effect(() => ctx.commands.register(createMemoryCommand(service, {
    getRootDir: () => service.rootDir,
    onAutoMemoryChanged: (enabled) => reconcileTools(enabled),
  })), 'dsh-memory: /memory command');

  // Connection RPC needs the WebServer route carrier; the WebServer row may
  // activate after this plugin, so wait for both services before registering.
  ctx.inject(['connection', 'webServer'], (scope) => {
    scope.connection.rpc.handle('/dsh-memory', createMemoryApiHandler(service, {
      onAutoMemoryChanged: (enabled) => reconcileTools(enabled),
    }));
  });

  service.config().then(({ config }) => reconcileTools(config.autoMemoryEnabled)).catch(() => {});
}
