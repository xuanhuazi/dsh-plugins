const PATTERNS = [
  ['private-key-block', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/],
  ['private-key-header', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/],
  ['openai-style-key', /\bsk-[A-Za-z0-9_-]{16,}\b/],
  ['aws-access-key', /\bAKIA[0-9A-Z]{16}\b/],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/i],
  ['credential-assignment', /\b(?:api[_-]?key|access[_-]?key|secret|password|passwd|pwd|token)\b\s*[:=：]\s*["']?[A-Za-z0-9_\-./+=]{8,}/i],
];

/** Return human-readable reasons when text appears to contain a credential value. */
export function detectSensitive(text) {
  const value = typeof text === 'string' ? text : String(text ?? '');
  const reasons = [];
  for (const [label, pattern] of PATTERNS) {
    if (pattern.test(value)) reasons.push(label);
  }
  return reasons;
}

export function assertSafeToStore(...texts) {
  const reasons = [];
  for (const text of texts) {
    for (const reason of detectSensitive(text)) if (!reasons.includes(reason)) reasons.push(reason);
  }
  if (reasons.length > 0) {
    const err = new Error(`内容疑似包含敏感凭据（${reasons.join('、')}），已拒绝保存。可以记录凭据的存放位置或获取方式，但不要记录实际值。`);
    err.code = 'SENSITIVE_CONTENT';
    throw err;
  }
}
