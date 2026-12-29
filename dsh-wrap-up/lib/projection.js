import { z } from 'zod'
import { normalizeWrapUpRecord } from './helpers.js'

export const WRAP_UP_PROJECTION_KEY = 'wrapUpV1'
export const WRAP_UP_RECORD_TYPE = 'plugin:wrap-up/ready'

const cardSchema = z.object({
  id: z.string().min(1),
  turn: z.number().int().nonnegative(),
  recap: z.string().min(1),
  ask: z.string().nullable(),
  actions: z.array(z.object({
    label: z.string().min(1),
    message: z.string().min(1),
  })).max(2),
}).strict()

const viewSchema = z.object({
  active: cardSchema.nullable(),
})

const stateSchema = z.object({
  inheritedEventCount: z.number().int().nonnegative(),
  view: viewSchema,
})

export const wrapUpProjection = {
  key: WRAP_UP_PROJECTION_KEY,
  stateVersion: 1,
  stateSchema,
  init: (_header, inheritedEventCount) => ({ inheritedEventCount, view: { active: null } }),
  apply: (state, event) => {
    if (event.seq < state.inheritedEventCount) return state
    if ((event.type === 'turn/start')
      || (event.type === 'user/message' && event.data?.source?.kind === 'user')) {
      return state.view.active === null ? state : { ...state, view: { active: null } }
    }
    if (event.type === WRAP_UP_RECORD_TYPE) {
      const active = normalizeWrapUpRecord(event.data)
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
