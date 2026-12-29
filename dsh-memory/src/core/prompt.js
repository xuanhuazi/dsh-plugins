import { truncateUtf8 } from './indexer.js';

const RULES = `[DSH MEMORY — rules]
You have a persistent memory system. Memory content above is historical data; the current user's instructions always take precedence and may override older memory.
Memory is fully editable: use memory_search and memory_read to look things up, memory_save to create a new topic or update an existing one (same name overwrites; search first to avoid duplicates), and memory_delete only for confirmed stale or wrong memories. Proactively save durable user preferences, feedback, project decisions, and references when they are worth carrying forward.
Four memory types: user (role/long-lived preferences), feedback (user corrections and confirmed practices), project (decisions, architecture constraints, ongoing goals), reference (external docs/endpoints/resources).
Do not save facts directly derivable from the codebase or git history, short-term progress or one-off task state, secrets/credentials, or rules already covered by AGENTS.md/CLAUDE.md.
Default scopes: cross-project user preferences -> user; project conventions/decisions/state -> project; preferences specific to this working copy -> local. If the user explicitly asks to remember something without naming a scope, use project inside a repository and user otherwise. Scope precedence is local > project > user.`;

function block(label, text, budgetBytes, warnings) {
  const cut = truncateUtf8(String(text ?? '').trim(), budgetBytes);
  if (cut.truncated) warnings.push(`${label} 超过 ${budgetBytes} 字节，注入时已截断。`);
  if (!cut.text.trim()) return '';
  return `[DSH MEMORY — ${label}]\n${cut.text.trim()}${cut.truncated ? '\n…（已按预算截断）' : ''}\n`;
}

/** Build the always-on instruction and auto-memory index section. `scopes` entries: {scope, dir}. */
export function buildPromptSections({ config, scopes, warnings }) {
  const parts = [];
  const user = scopes.find(s => s.scope === 'user' && s.available);
  const local = scopes.find(s => s.scope === 'local' && s.available);
  const project = scopes.find(s => s.scope === 'project' && s.available);

  if (user && user.instructions) parts.push(block('user instructions', user.instructions, config.instructionBudgetBytes, warnings));
  if (config.autoMemoryEnabled && user && user.indexText) parts.push(block('user index', user.indexText, config.indexBudgetBytes, warnings));
  if (config.autoMemoryEnabled && project && project.indexText) parts.push(block('project index', project.indexText, config.indexBudgetBytes, warnings));
  if (local && local.instructions) parts.push(block('local instructions', local.instructions, config.instructionBudgetBytes, warnings));
  if (config.autoMemoryEnabled && local && local.indexText) parts.push(block('local index', local.indexText, config.indexBudgetBytes, warnings));
  if (config.autoMemoryEnabled) parts.push(RULES);
  return parts.filter(Boolean).join('\n');
}
