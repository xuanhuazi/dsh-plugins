export const MAX_RECAP_BYTES = 8192
export const MAX_ASK_BYTES = 4096
export const MAX_ACTION_LABEL_CHARS = 80
export const MAX_ACTION_MESSAGE_BYTES = 8192

const BYTE_ENCODER = new TextEncoder()

function byteLength(value) {
  return BYTE_ENCODER.encode(value).length
}

function trimmedRequiredString(value, field, maxBytes) {
  if (typeof value !== 'string') throw new Error(`wrap_up.${field} must be a string.`)
  const trimmed = value.trim()
  if (!trimmed) throw new Error(`wrap_up.${field} must not be empty.`)
  if (byteLength(trimmed) > maxBytes) {
    throw new Error(`wrap_up.${field} is too long (maximum ${maxBytes} UTF-8 bytes).`)
  }
  return trimmed
}

/**
 * Validate and normalize model-authored wrap_up arguments.
 * @param {unknown} raw tool arguments.
 * @returns {{recap: string, ask: string | null, actions: Array<{label: string, message: string}>}}
 */
export function normalizeWrapUpArgs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('wrap_up requires an argument object.')
  }

  const recap = trimmedRequiredString(raw.recap, 'recap', MAX_RECAP_BYTES)

  let ask = null
  if (raw.ask !== undefined && raw.ask !== null) {
    if (typeof raw.ask !== 'string') throw new Error('wrap_up.ask must be a string when provided.')
    const trimmed = raw.ask.trim()
    if (trimmed) {
      if (byteLength(trimmed) > MAX_ASK_BYTES) {
        throw new Error(`wrap_up.ask is too long (maximum ${MAX_ASK_BYTES} UTF-8 bytes).`)
      }
      ask = trimmed
    }
  }

  const actions = []
  if (raw.actions !== undefined && raw.actions !== null) {
    if (!Array.isArray(raw.actions)) throw new Error('wrap_up.actions must be an array when provided.')
    if (raw.actions.length > 2) throw new Error('wrap_up.actions supports at most 2 actions.')
    for (const [index, rawAction] of raw.actions.entries()) {
      if (!rawAction || typeof rawAction !== 'object' || Array.isArray(rawAction)) {
        throw new Error(`wrap_up.actions[${index}] must be an object.`)
      }
      if (typeof rawAction.label !== 'string') {
        throw new Error(`wrap_up.actions[${index}].label must be a string.`)
      }
      const label = rawAction.label.trim()
      if (!label) throw new Error(`wrap_up.actions[${index}].label must not be empty.`)
      if (Array.from(label).length > MAX_ACTION_LABEL_CHARS) {
        throw new Error(`wrap_up.actions[${index}].label must be at most ${MAX_ACTION_LABEL_CHARS} characters.`)
      }
      const message = trimmedRequiredString(rawAction.message, `actions[${index}].message`, MAX_ACTION_MESSAGE_BYTES)
      actions.push({ label, message })
    }
  }

  return { recap, ask, actions }
}

/**
 * Find the turn that is still open at the end of a Session event log.
 * @param events - Session events in commit order.
 * @returns the open turn number, or undefined when no turn is active.
 */
export function findActiveTurn(events) {
  let active
  for (const event of events ?? []) {
    const turn = event?.data?.turn
    if (event?.type === 'turn/start' && Number.isInteger(turn)) {
      active = turn
    } else if (event?.type === 'turn/end' && event.data?.turn === active) {
      active = undefined
    }
  }
  return active
}

/**
 * Normalize a persisted wrap-up plugin record for the session projection.
 * Malformed records are ignored so old or damaged history cannot break the UI.
 * @param {unknown} raw persisted record data.
 * @returns {{id: string, turn: number, recap: string, ask: string | null, actions: Array<{label: string, message: string}>} | null}
 */
export function normalizeWrapUpRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (!Number.isInteger(raw.turn) || raw.turn < 0) return null
  try {
    const normalized = normalizeWrapUpArgs({
      recap: raw.recap,
      ask: raw.ask ?? undefined,
      actions: raw.actions,
    })
    return { id: raw.id, turn: raw.turn, ...normalized }
  } catch {
    return null
  }
}
