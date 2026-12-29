const STOPWORDS = new Set(['the','and','for','with','that','this','from','are','was','were','will','your','you','not','but','can','into','about','have','has','had','的','了','和','是','在','我','你','他','她','它','也','就','都','而','及','与']);

export function tokenize(text) {
  const value = String(text ?? '').toLowerCase();
  const tokens = new Set();
  for (const word of value.match(/[a-z0-9_]+/g) || []) {
    if (word.length >= 2 && !STOPWORDS.has(word)) tokens.add(word);
  }
  for (const run of value.match(/[\u3400-\u9fff]+/g) || []) {
    if (run.length === 1) { if (!STOPWORDS.has(run)) tokens.add(run); continue; }
    for (let i = 0; i < run.length - 1; i++) tokens.add(run.slice(i, i + 2));
  }
  return [...tokens];
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let index = 0;
  while (count < 5) {
    const at = haystack.indexOf(needle, index);
    if (at < 0) break;
    count++;
    index = at + needle.length;
  }
  return count;
}

function makeSnippet(body, terms, max = 400) {
  const flat = String(body ?? '').replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  const lower = flat.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const found = lower.indexOf(term);
    if (found >= 0 && (at < 0 || found < at)) at = found;
  }
  const start = Math.max(0, at < 0 ? 0 : at - 80);
  const piece = flat.slice(start, start + max);
  return `${start > 0 ? '…' : ''}${piece}${start + max < flat.length ? '…' : ''}`;
}

export function rankTopics(topics, query, { scope = 'all', type, limit = 10 } = {}) {
  const rawQuery = String(query ?? '').trim().toLowerCase();
  if (!rawQuery) return [];
  const terms = tokenize(rawQuery);
  const now = Date.now();
  const results = [];
  for (const topic of topics) {
    if (scope && scope !== 'all' && topic.scope !== scope) continue;
    if (type && topic.meta.type !== type) continue;
    const name = topic.meta.name.toLowerCase();
    const description = topic.meta.description.toLowerCase();
    const body = String(topic.content ?? '').toLowerCase();
    let score = 0;
    if (name.includes(rawQuery)) score += 10;
    if (description.includes(rawQuery)) score += 6;
    if (body.includes(rawQuery)) score += 3;
    for (const term of terms) {
      if (name.includes(term)) score += 7;
      if (description.includes(term)) score += 4;
      score += Math.min(4, countOccurrences(body, term)) * 1.5;
    }
    if (score <= 0) continue;
    const modifiedMs = Date.parse(topic.meta.modified) || topic.mtimeMs || 0;
    const ageDays = Math.max(0, (now - modifiedMs) / 86400000);
    score += 0.5 / (1 + ageDays / 30);
    results.push({
      scope: topic.scope,
      name: topic.meta.name,
      description: topic.meta.description,
      type: topic.meta.type,
      path: topic.file,
      modified: topic.meta.modified,
      mtimeMs: topic.mtimeMs,
      snippet: makeSnippet(topic.content, terms.length ? terms : [rawQuery]),
      score: Math.round(score * 100) / 100,
    });
  }
  results.sort((a, b) => b.score - a.score || b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name));
  return results.slice(0, Math.max(0, limit));
}
