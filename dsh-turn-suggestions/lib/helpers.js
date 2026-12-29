export const MAX_SUGGESTIONS = 4
export const MAX_SUGGESTION_CHARS = 160

const MAX_HISTORY_SEGMENTS = 4
const MAX_USER_CHARS = 2400
const MAX_ASSISTANT_CHARS = 4200
const MAX_TRANSCRIPT_CHARS = 14000

export const SYSTEM_PROMPT = [
  'You suggest ONE next prompt for the empty composer of a coding assistant, after a completed response (Claude Code prompt-suggestion style).',
  'Return ONLY a JSON object in the form {"text":"..."} with exactly one suggestion.',
  'The text is shown as gray ghost text in the empty input. The user accepts it with Tab or Right Arrow, can edit it, then sends it with Enter.',
  'Rules:',
  '- Write in the same language as the latest user message.',
  '- Pick the single most useful, likely next prompt based on the latest exchange and its concrete details; make it specific, not generic.',
  '- Prefer a natural next step: continue a proposed task, verify or test a change, fix a specific issue, review the result, or answer a question the assistant asked.',
  '- It must read as a complete user message that is ready to accept and edit.',
  '- Do not repeat a prompt the user already sent, and do not offer options or multiple suggestions.',
  '- Keep it concise and self-contained (roughly 8-28 Chinese characters or 4-12 English words, hard maximum 80 characters).',
  '- One line only. No numbering, markdown, quotes, emoji, or extra commentary.',
  'Output valid JSON only.',
].join('\n')

export function extractText(content) {
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
    .trim()
}

export function clipText(text, maxChars) {
  const value = String(text ?? '').trim()
  if (value.length <= maxChars) return value
  const marker = '\n…\n'
  if (maxChars <= marker.length + 2) return value.slice(0, Math.max(0, maxChars))
  const available = maxChars - marker.length
  const head = Math.ceil(available * 0.68)
  const tail = available - head
  return `${value.slice(0, head).trimEnd()}${marker}${value.slice(-tail).trimStart()}`
}

/** Build a bounded transcript from durable session events, keeping the latest user/assistant exchange. */
export function buildTranscript(events, options = {}) {
  const maxChars = options.maxChars ?? MAX_TRANSCRIPT_CHARS
  const segments = []
  for (const event of events ?? []) {
    if (!event || typeof event !== 'object') continue
    if (event.type === 'user/message') {
      const data = event.data
      if (data?.source?.kind !== 'user') continue
      const text = extractText(data.message?.content ?? data.content)
      if (!text) continue
      segments.push({ user: text, assistant: '' })
    } else if (event.type === 'assistant/message') {
      const data = event.data
      if (data?.interrupted === true) continue
      const text = extractText(data.message?.content)
      if (!text || segments.length === 0) continue
      segments[segments.length - 1].assistant = text
    }
  }
  const latest = segments[segments.length - 1]
  if (!latest || !latest.user || !latest.assistant) {
    return { transcript: '', latestUser: '', latestAssistant: '' }
  }
  const parts = []
  for (const segment of segments.slice(-MAX_HISTORY_SEGMENTS)) {
    parts.push(`[用户]\n${clipText(segment.user, MAX_USER_CHARS)}`)
    if (segment.assistant) parts.push(`[助手]\n${clipText(segment.assistant, MAX_ASSISTANT_CHARS)}`)
  }
  const latestBlock = parts.slice(-2).join('\n\n')
  let transcript = parts.join('\n\n')
  if (transcript.length > maxChars) {
    const history = parts.slice(0, -2).join('\n\n')
    if (latestBlock.length >= maxChars) {
      transcript = clipText(latestBlock, maxChars)
    } else {
      const room = Math.max(0, maxChars - latestBlock.length - 2)
      transcript = history && room > 0
        ? `${clipText(history, room)}\n\n${latestBlock}`
        : latestBlock
    }
  }
  return {
    transcript,
    latestUser: clipText(latest.user, MAX_USER_CHARS),
    latestAssistant: clipText(latest.assistant, MAX_ASSISTANT_CHARS),
  }
}

function coerceCandidate(item) {
  if (typeof item === 'string') return item
  if (!item || typeof item !== 'object') return ''
  for (const key of ['text', 'prompt', 'label', 'suggestion', 'title']) {
    if (typeof item[key] === 'string') return item[key]
  }
  return ''
}

function extractList(data) {
  if (Array.isArray(data)) return data
  if (typeof data === 'string') return [data]
  if (!data || typeof data !== 'object') return []
  for (const key of ['suggestions', 'prompts', 'items', 'quickReplies', 'replies']) {
    if (Array.isArray(data[key])) return data[key]
  }
  if (coerceCandidate(data)) return [data]
  return []
}

/** Parse a model reply into one ready-to-edit prompt string; malformed output yields ''. */
export function parseSuggestion(raw) {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim().replace(/^\uFEFF/, '')
  if (!trimmed) return ''
  const candidates = [trimmed]
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) candidates.unshift(fence[1].trim())
  const arrayStart = trimmed.indexOf('[')
  const arrayEnd = trimmed.lastIndexOf(']')
  if (arrayStart >= 0 && arrayEnd > arrayStart) candidates.push(trimmed.slice(arrayStart, arrayEnd + 1))
  const objectStart = trimmed.indexOf('{')
  const objectEnd = trimmed.lastIndexOf('}')
  if (objectStart >= 0 && objectEnd > objectStart) candidates.push(trimmed.slice(objectStart, objectEnd + 1))
  let list = []
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate)
      const found = extractList(parsed)
      if (found.length > 0) {
        list = found
        break
      }
    } catch {
      // Try the next candidate.
    }
  }
  if (list.length === 0) return ''
  for (const item of list) {
    const candidate = String(coerceCandidate(item))
    if (candidate.includes('\n') || candidate.includes('\r')) continue
    let value = candidate
      .replace(/^[\s#>*\-\u2022]+/u, '')
      .replace(/^\d+[.)、:：]\s*/u, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith('“') && value.endsWith('”')))) {
      value = value.slice(1, -1).trim()
    }
    if (!value || value.length > MAX_SUGGESTION_CHARS) continue
    return value
  }
  return ''
}
