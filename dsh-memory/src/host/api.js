export function createMemoryApiHandler(service, { onAutoMemoryChanged } = {}) {
  return async function handle(endpoint, payload) {
    const action = String(endpoint || '').replace(/^dsh-memory\//, '');
    const p = payload && typeof payload === 'object' ? payload : {};
    try {
      let value;
      if (action === 'status') value = await service.status(p.sessionId);
      else if (action === 'catalog') value = await service.catalog(p.sessionId);
      else if (action === 'list') value = await service.list(p.scope || 'user', p.sessionId, p.targetKey);
      else if (action === 'read') value = await service.read(p.scope, p.name, p.sessionId, p.targetKey);
      else if (action === 'save') value = await service.save(p.scope, p.topic || p, p.sessionId, p.targetKey);
      else if (action === 'delete') value = await service.delete(p.scope, p.name, p.sessionId, p.targetKey);
      else if (action === 'search') value = await service.search(p.query, { scope: p.scope, type: p.type, limit: p.limit }, p.sessionId);
      else if (action === 'setAutoMemory') {
        const result = await service.setAutoMemory(Boolean(p.enabled));
        if (onAutoMemoryChanged) await onAutoMemoryChanged(Boolean(p.enabled));
        value = result;
      } else if (action === 'updateConfig') value = await service.updateConfig(p.patch || p.config || {});
      else if (action === 'rebuildIndex') value = await service.rebuildIndex(p.scope, p.sessionId, p.targetKey);
      else if (action === 'readInstruction') value = await service.readInstructionFile(p.scope, p.sessionId, p.targetKey);
      else if (action === 'writeInstruction') value = await service.writeInstruction(p.scope, p.content, p.sessionId, p.targetKey);
      else return { ok: false, error: { code: 'UNKNOWN_ENDPOINT', message: `未知 dsh-memory 接口：${action}`, details: {} } };
      return { ok: true, value: value === undefined ? null : value };
    } catch (e) {
      return { ok: false, error: { code: e && e.code ? String(e.code) : 'MEMORY_ERROR', message: String(e && e.message || e), details: {} } };
    }
  };
}
