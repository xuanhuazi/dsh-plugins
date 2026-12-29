import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { findActiveTurn, normalizeWrapUpArgs } from './lib/helpers.js?v=2'
import {
  WRAP_UP_PROJECTION_KEY,
  WRAP_UP_RECORD_TYPE,
  wrapUpProjection,
} from './lib/projection.js'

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

const { appendPluginRecord } = await loadBuiltin('dsh-session-store')

export const name = 'wrap-up'
export const inject = ['tools', 'sessionProjections']

const TOOL_DESCRIPTION = [
  'Show a compact end-of-turn wrap-up box below your final answer.',
  'Use it only after you have already written the complete final answer to the user in normal assistant text; never use wrap_up as a substitute for the answer.',
  'Call it after finishing a substantive task or multi-step piece of work when there is a useful next step or decision for the user.',
  'Do not call it for trivial Q&A, failed or cancelled work, or subagent conversations.',
  'Calling wrap_up ends the current turn automatically: make it your final action and do not add text after it.',
  'Write recap in the user language as 1-3 concise sentences, ask as at most one short decision question, and actions as 1-2 concrete next-step buttons whose message is sent verbatim as the next user prompt when clicked. Put the primary action first.',
].join(' ')

function renderResult(_args, value) {
  return [{ type: 'text', text: String(value) }]
}

export async function apply(ctx) {
  await ctx.sessionProjections.register(wrapUpProjection)

  const tool = {
    name: 'wrap_up',
    description: TOOL_DESCRIPTION,
    parameters: {
      type: 'object',
      properties: {
        recap: {
          type: 'string',
          minLength: 1,
          description: 'Required. 1-3 concise plain-text sentences summarizing what was just done and the useful conclusion. Written in the user language; maximum 8192 UTF-8 bytes.',
        },
        ask: {
          type: 'string',
          description: 'Optional. At most one short, concrete decision question for the user. Omit when there is nothing to decide.',
        },
        actions: {
          type: 'array',
          maxItems: 2,
          description: 'Optional. 1-2 next-step buttons. The first action is the primary button. Usually include actions when ask presents a choice; each message is sent verbatim as the user next prompt.',
          items: {
            type: 'object',
            properties: {
              label: {
                type: 'string',
                minLength: 1,
                description: 'Short button label in the user language (maximum 80 characters).',
              },
              message: {
                type: 'string',
                minLength: 1,
                description: 'Complete next user prompt to send when this button is clicked (maximum 8192 UTF-8 bytes).',
              },
            },
            required: ['label', 'message'],
            additionalProperties: false,
          },
        },
      },
      required: ['recap'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: renderResult,
    },
    async execute(args, exec) {
      if (exec.signal?.aborted) throw new Error('wrap_up was cancelled.')
      const session = exec.agent?.session
      if (!session) throw new Error('wrap_up requires an active agent session.')
      if (session.header?.origin === 'subagent') {
        throw new Error('wrap_up is only available in the main user conversation.')
      }
      const events = await session.readEvents()
      const turn = findActiveTurn(events)
      if (!Number.isInteger(turn) || turn < 0) throw new Error('wrap_up requires an active turn.')
      const normalized = normalizeWrapUpArgs(args)
      appendPluginRecord(session, WRAP_UP_RECORD_TYPE, {
        id: randomUUID(),
        turn,
        recap: normalized.recap,
        ask: normalized.ask,
        actions: normalized.actions,
      })
      exec.concludeTurn()
      return 'The wrap-up box is now shown to the user. This turn has ended automatically; do not add text after this tool call.'
    },
  }

  ctx.effect(() => ctx.tools.register(tool), `${name}: wrap_up tool (${WRAP_UP_PROJECTION_KEY})`)
}
