import path from 'node:path';

function summaryText(status) {
  const lines = [
    `DSH Memory：自动记忆 ${status.autoMemoryEnabled ? '已开启' : '已关闭'}`,
    `数据目录：${status.dataDir || ''}`,
  ];
  for (const s of status.scopes) {
    if (!s.available) lines.push(`- ${s.scope}: 不可用（${s.reason || '无工作目录'}）`);
    else {
      const st = status.indexStats[s.scope];
      lines.push(`- ${s.scope}: ${s.dir}${st ? `（索引 ${st.lines} 行 / ${st.bytes} 字节，预算 ${st.budgetLines} 行 / ${st.budgetBytes} 字节${st.truncated ? '，已超限' : ''}）` : ''}`);
    }
  }
  if (status.recentTopics && status.recentTopics.length) {
    lines.push('最近主题：');
    for (const t of status.recentTopics) lines.push(`- [${t.scope}/${t.type}] ${t.name} — ${t.description}`);
  }
  if (status.warnings && status.warnings.length) {
    lines.push('提示：');
    for (const w of status.warnings) lines.push(`- ${w}`);
  }
  lines.push('用法：/memory on | off | search <关键词> | path [user|project|local]');
  return lines.join('\n');
}

export function createMemoryCommand(service, { getRootDir, onAutoMemoryChanged }) {
  const handler = async (invocation) => {
    try {
      const sessionId = invocation && invocation.agent ? invocation.agent.id : undefined;
      const raw = String(invocation && invocation.rawInput || '').trim();
      const [cmd = '', ...rest] = raw.split(/\s+/);
      const sub = cmd.toLowerCase();
      if (!sub) {
        const status = await service.status(sessionId);
        status.dataDir = getRootDir();
        return { kind: 'success', text: summaryText(status) };
      }
      if (sub === 'on' || sub === 'off') {
        await service.setAutoMemory(sub === 'on');
        if (onAutoMemoryChanged) await onAutoMemoryChanged(sub === 'on');
        return { kind: 'success', text: `自动记忆已${sub === 'on' ? '开启' : '关闭'}（已写入 config.json，即时生效）。${sub === 'off' ? '索引与规则不再注入，记忆工具已隐藏；INSTRUCTIONS 仍生效，/memory 和界面仍可管理。' : ''}` };
      }
      if (sub === 'search') {
        const query = rest.join(' ').trim();
        if (!query) return { kind: 'error', text: '用法：/memory search <关键词>' };
        const { results, warnings } = await service.search(query, {}, sessionId);
        const lines = results.length ? results.map(r => `- [${r.scope}/${r.type}] ${r.name}（${r.score}）：${r.description}${r.snippet ? `\n  片段：${r.snippet}` : ''}`) : ['没有匹配的主题。'];
        if (warnings.length) lines.push(...warnings.map(w => `提示：${w}`));
        return { kind: 'success', text: lines.join('\n') };
      }
      if (sub === 'path') {
        const scope = (rest[0] || 'user').toLowerCase();
        const info = await service.requireScope(scope, sessionId);
        return { kind: 'success', text: `${scope}: ${info.dir}` };
      }
      return { kind: 'error', text: `未知子命令：${sub}。用法：/memory [on|off|search <关键词>|path [user|project|local]]` };
    } catch (e) {
      return { kind: 'error', text: `memory 命令失败：${e.message || e}` };
    }
  };
  return {
    name: 'memory',
    description: '管理 DSH 持久记忆：查看摘要、开关自动记忆、关键词搜索、查看作用域目录。',
    input: { hint: '[on|off|search <关键词>|path [user|project|local]]' },
    handler,
  };
}
