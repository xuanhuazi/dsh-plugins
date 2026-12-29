import path from 'node:path';
import { atomicWrite } from './paths.js';
import { listTopics } from './store.js';

const TYPE_ORDER = ['user', 'feedback', 'project', 'reference'];

export function truncateUtf8(text, maxBytes) {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return { text, truncated: false };
  let out = '';
  let used = 0;
  for (const ch of text) {
    const n = Buffer.byteLength(ch, 'utf8');
    if (used + n > maxBytes) break;
    out += ch;
    used += n;
  }
  return { text: out, truncated: true };
}

export function sliceBudget(text, maxLines, maxBytes) {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n');
  const trailingNewline = normalized.endsWith('\n');
  const lines = (trailingNewline ? normalized.slice(0, -1) : normalized).split('\n');
  const totalLines = lines.length;
  const totalBytes = Buffer.byteLength(normalized, 'utf8');
  let selected = lines.slice(0, Math.max(0, maxLines)).join('\n');
  let truncatedLines = totalLines > maxLines;
  let byteResult = truncateUtf8(selected, maxBytes);
  let truncated = truncatedLines || byteResult.truncated;
  let finalText = byteResult.text;
  if (!truncated && trailingNewline) finalText += '\n';
  return {
    text: finalText,
    truncated,
    lines: finalText ? finalText.replace(/\n$/, '').split('\n').length : 0,
    bytes: Buffer.byteLength(finalText, 'utf8'),
    totalLines,
    totalBytes,
    truncatedLines,
    truncatedBytes: byteResult.truncated,
  };
}

export function generateIndex(topics) {
  const sorted = [...topics].sort((a, b) => {
    const ta = TYPE_ORDER.indexOf(a.meta.type);
    const tb = TYPE_ORDER.indexOf(b.meta.type);
    if (ta !== tb) return ta - tb;
    return a.meta.name.localeCompare(b.meta.name);
  });
  let text = '# Memory Index\n';
  if (sorted.length > 0) {
    text += '\n';
    for (const t of sorted) {
      const rel = `topics/${path.basename(t.file)}`;
      const desc = String(t.meta.description).replace(/\s+/g, ' ').replace(/\]/g, ')');
      text += `- [${t.meta.name}](${rel}) — ${desc}\n`;
    }
  }
  return text;
}

export function indexBudgetStats(text, config) {
  const lines = text.replace(/\n$/, '').split('\n').length;
  const bytes = Buffer.byteLength(text, 'utf8');
  const lineRatio = lines / config.indexBudgetLines;
  const byteRatio = bytes / config.indexBudgetBytes;
  const ratio = Math.max(lineRatio, byteRatio);
  const truncated = lines > config.indexBudgetLines || bytes > config.indexBudgetBytes;
  const warnings = [];
  if (ratio >= config.indexWarnRatio) {
    warnings.push(`MEMORY.md 索引用量已达预算的 ${Math.round(ratio * 100)}%（${lines}/${config.indexBudgetLines} 行，${bytes}/${config.indexBudgetBytes} 字节），请合并或精简主题。`);
  }
  return { lines, bytes, budgetLines: config.indexBudgetLines, budgetBytes: config.indexBudgetBytes, ratio, truncated, warnings };
}

export async function rebuildScopeIndex(scopeDir, config) {
  const warnings = [];
  const topics = await listTopics(scopeDir, { warnings });
  const text = generateIndex(topics);
  const file = path.join(scopeDir, 'MEMORY.md');
  await atomicWrite(file, text);
  const stats = indexBudgetStats(text, config);
  return { file, text, stats, warnings: [...warnings, ...stats.warnings], topics };
}

export async function readIndexSlice(scopeDir, config) {
  let text;
  try { const fs = await import('node:fs/promises'); text = await fs.readFile(path.join(scopeDir, 'MEMORY.md'), 'utf8'); } catch { text = '# Memory Index\n'; }
  const slice = sliceBudget(text, config.indexBudgetLines, config.indexBudgetBytes);
  const stats = indexBudgetStats(text, config);
  return { ...slice, stats, warnings: stats.warnings, truncated: slice.truncated || stats.truncated };
}
