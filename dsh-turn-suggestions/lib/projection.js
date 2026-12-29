import { z } from 'zod'

export const TURN_SUGGESTIONS_PROJECTION_KEY = 'turnSuggestionsV2'
export const TURN_SUGGESTIONS_RECORD_TYPE = 'plugin:turn-suggestions/ready'

const promptSchema = z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1).max(200),
}).strict()

const legacySuggestionsSchema = z.object({
  id: z.string().min(1),
  turn: z.number().int().nonnegative(),
  prompts: z.array(promptSchema).min(1).max(4),
}).strict()

export const activeSuggestionsSchema = z.object({
  id: z.string().min(1),
  turn: z.number().int().nonnegative(),
  text: z.string().trim().min(1).max(200),
}).strict()

function normalizeActive(data) {
  const current = activeSuggestionsSchema.safeParse(data)
  if (current.success) return current.data
  const legacy = legacySuggestionsSchema.safeParse(data)
  if (!legacy.success) return null
  const first = legacy.data.prompts[0]
  return { id: legacy.data.id, turn: legacy.data.turn, text: first.text }
}

const viewSchema = z.object({
  active: activeSuggestionsSchema.nullable(),
})

const stateSchema = z.object({
  inheritedEventCount: z.number().int().nonnegative(),
  view: viewSchema,
})

export const turnSuggestionsProjection = {
  key: TURN_SUGGESTIONS_PROJECTION_KEY,
  stateVersion: 2,
  stateSchema,
  init: (_header, inheritedEventCount) => ({ inheritedEventCount, view: { active: null } }),
  apply: (state, event) => {
    if (event.seq < state.inheritedEventCount) return state
    if ((event.type === 'turn/start')
      || (event.type === 'user/message' && event.data?.source?.kind === 'user')) {
      return state.view.active === null ? state : { ...state, view: { active: null } }
    }
    if (event.type === TURN_SUGGESTIONS_RECORD_TYPE) {
      const active = normalizeActive(event.data)
      if (!active) return state
      return { ...state, view: { active } }
    }
    return state
  },
  wire: {
    summary: false,
    viewSchema,
    view: state => state.view,
  },
}
