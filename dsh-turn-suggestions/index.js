import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  SYSTEM_PROMPT,
  buildTranscript,
  parseSuggestion,
} from './lib/helpers.js?v=3'
import {
  TURN_SUGGESTIONS_PROJECTION_KEY,
  TURN_SUGGESTIONS_RECORD_TYPE,
  turnSuggestionsProjection,
} from './lib/projection.js?v=3'

async function loadBuiltin(name) {
  const roots = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    roots.push(path.join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai'))
    roots.push(path.join(process.resourcesPath, 'app', 'dsh', 'node_modules', '@deepseek-ai'))
  }
  for (const root of roots) {
    const file = path.join(root, name, 'lib', 'index.js')
    try {
      return await import(pathToFileURL(file).href)
    } catch (error) {
      if (error?.code !== 'ERR_MODULE_NOT_FOUND' && error?.code !== 'ENOENT') throw error
    }
  }
  throw new Error(`Unable to load built-in DSH package ${name}`)
}

const { AuxiliaryModel } = await loadBuiltin('dsh-auxiliary-model')
const { BlockAssembler, createUserMessage } = await loadBuiltin('dsh-llm')
const { appendPluginRecord } = await loadBuiltin('dsh-session-store')

export const name = 'turn-suggestions'
export const inject = ['llm', 'sessions', 'sessionProjections', 'auxiliaryModel']

const TASK_ID = 'turn-suggestions'
const REQUEST_TIMEOUT_MS = 30000
const MAX_OUTPUT_TOKENS = 512

export async function apply(ctx) {
  const slot = AuxiliaryModel.bindSlot(ctx, {
    id: TASK_ID,
    defaultModel: 'auxiliary',
    defaultEffort: 'lowest',
    notice: 'sessionLog',
    label: {
      en: 'Quick follow-up suggestions',
      zh: '对话快捷建议',
      ja: 'クイック提案',
      de: 'Schnelle Folgevorschläge',
      es: 'Sugerencias rápidas',
      fr: 'Suggestions rapides',
      pt: 'Sugestões rápidas',
      ru: 'Быстрые подсказки',
    },
  }, 'bundle')

  await ctx.sessionProjections.register(turnSuggestionsProjection)

  const states = new Map()
  let disposed = false

  const stateFor = (sessionId) => {
    let state = states.get(sessionId)
    if (!state) {
      state = { generation: 0, pendingTurn: null, controller: null }
      states.set(sessionId, state)
    }
    return state
  }

  const clearPending = (state) => {
    state.generation += 1
    state.pendingTurn = null
    if (state.controller) {
      const controller = state.controller
      state.controller = null
      controller.abort()
    }
  }

  const stillCurrent = (session, state, generation, turn, controller) => (
    !disposed
    && states.get(session.id) === state
    && state.generation === generation
    && state.pendingTurn === turn
    && state.controller === controller
    && controller.signal.aborted === false
  )

  const generate = async (session, state, turn, generation, controller) => {
    try {
      const events = await session.readEvents()
      const { transcript } = buildTranscript(events)
      if (!transcript || !stillCurrent(session, state, generation, turn, controller)) return

      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ])
      const config = typeof session.requestHeader === 'function'
        ? session.requestHeader()?.config
        : undefined
      const primary = config ? { provider: config.provider, model: config.model } : undefined
      const { route, configure } = await slot.resolve(primary, signal)
      const call = await ctx.llm.prepareCall({ ...route, maxTokens: MAX_OUTPUT_TOKENS }, signal, configure)
      const messages = [createUserMessage({
        content: [{ type: 'text', text: transcript }],
        source: { kind: 'turn-suggestions' },
      })]
      const assembler = new BlockAssembler()
      for await (const chunk of call.stream({
        ...call.config,
        messages,
        system: SYSTEM_PROMPT,
        sessionId: session.id,
        purpose: 'turn-suggestions',
        signal,
      })) {
        signal.throwIfAborted()
        assembler.push(chunk)
      }
      signal.throwIfAborted()
      const finish = assembler.finish
      if (!finish || finish.kind === 'error' || finish.kind === 'aborted') return
      const raw = assembler.blocks()
        .filter(block => block.type === 'text')
        .map(block => block.text)
        .join('\n')
      const text = parseSuggestion(raw)
      if (!text || !stillCurrent(session, state, generation, turn, controller)) return
      appendPluginRecord(session, TURN_SUGGESTIONS_RECORD_TYPE, {
        id: randomUUID(),
        turn,
        text,
      })
    } catch (error) {
      if (!controller.signal.aborted && !disposed) {
        try {
          ctx.logger?.warn?.(`turn-suggestions: ${error instanceof Error ? error.message : String(error)}`)
        } catch {
          // Auxiliary suggestions are best-effort and must not disturb the turn.
        }
      }
    }
  }

  ctx.on('session/event', (session, event) => {
    if (disposed) return
    if (event.type === 'user/message' && event.data?.source?.kind === 'user') {
      clearPending(stateFor(session.id))
      return
    }
    if (event.type === 'turn/start') {
      clearPending(stateFor(session.id))
      return
    }
    if (event.type !== 'turn/end') return

    const state = stateFor(session.id)
    clearPending(state)
    if (event.data?.reason?.kind !== 'completed') return
    if (session.header?.origin === 'subagent') return
    if (!Number.isInteger(event.data.turn)) return

    const generation = state.generation
    const turn = event.data.turn
    const controller = new AbortController()
    state.pendingTurn = turn
    state.controller = controller
    void generate(session, state, turn, generation, controller).finally(() => {
      if (state.controller === controller) state.controller = null
    })
  })

  ctx.on('session/disposed', (session) => {
    const state = states.get(session.id)
    if (!state) return
    clearPending(state)
    states.delete(session.id)
  })

  ctx.effect(() => () => {
    disposed = true
    for (const state of states.values()) clearPending(state)
    states.clear()
  }, 'turn-suggestions: cancel pending requests')
}
