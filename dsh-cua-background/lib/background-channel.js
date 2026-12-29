import { randomUUID } from 'node:crypto'
import { PassThrough, Writable } from 'node:stream'

const BLOCKED_METHODS = new Map([
  ['activate', 'activate would bring a window to the foreground'],
  ['show', 'show may restore or reveal a window in the foreground'],
  ['launchApp', 'launchApp may bring the launched application to the foreground'],
])

// These operations are executed by the target application's own UI Automation
// provider. The helper cannot keep that provider from restoring a minimized
// window, focusing a sibling window, or activating the application as a side
// effect. They are therefore not safe in strict background mode.
const BLOCKED_UIA_METHODS = new Map([
  ['invoke', 'invoke runs inside the target application UI Automation provider and may restore or activate its window'],
  ['setValue', 'setValue runs inside the target application UI Automation provider and may restore or activate its window'],
  ['performAction', 'performAction runs inside the target application UI Automation provider and may restore or activate its window'],
  ['selectText', 'selectText runs inside the target application UI Automation provider and may restore or activate its window'],
])

const UNSAFE_FORWARDED_METHODS = new Set([
  'mouseMove', 'toggleMouse', 'click', 'drag', 'pressKey', 'sendKeyEvent',
  'typeText', 'screenshot', 'getState', 'listActions', 'getActionSchema',
])

const SHIFTED = new Map([
  ['~', '`'], ['!', '1'], ['@', '2'], ['#', '3'], ['$', '4'], ['%', '5'],
  ['^', '6'], ['&', '7'], ['*', '8'], ['(', '9'], [')', '0'], ['_', '-'],
  ['+', '='], ['{', '['], ['}', ']'], ['|', '\\'], [':', ';'], ['"', "'"],
  ['<', ','], ['>', '.'], ['?', '/'],
])
const UNSHIFTED = new Set('`-=[]\\;\',./')
const DIGIT_OR_LETTER = /^[0-9a-zA-Z]$/

/** Convert ASCII text to background pressKey operations without touching the system input queue. */
export function translateTypeText(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n')
  const result = []
  for (const ch of normalized) {
    if (ch === '\n') { result.push({ key: 'Enter', modifiers: [] }); continue }
    if (ch === '\t') { result.push({ key: 'Tab', modifiers: [] }); continue }
    if (ch === ' ') { result.push({ key: 'Space', modifiers: [] }); continue }
    if (DIGIT_OR_LETTER.test(ch)) {
      result.push(/[A-Z]/.test(ch)
        ? { key: ch.toLowerCase(), modifiers: ['shift'] }
        : { key: ch, modifiers: [] })
      continue
    }
    if (UNSHIFTED.has(ch)) { result.push({ key: ch, modifiers: [] }); continue }
    if (SHIFTED.has(ch)) { result.push({ key: SHIFTED.get(ch), modifiers: ['shift'] }); continue }
    const code = ch.codePointAt(0)
    throw backgroundError(
      'BACKGROUND_TYPE_UNSUPPORTED',
      `Background typeText only supports printable ASCII plus Tab and newline; character U+${code.toString(16).toUpperCase().padStart(4, '0')} was rejected before any input. Strict background mode cannot enter non-ASCII text; ask the user to type it or use the foreground provider.`,
    )
  }
  return result
}

function backgroundError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function asWireError(error) {
  return {
    code: typeof error?.code === 'string' ? error.code : 'BACKGROUND_MODE_ERROR',
    message: typeof error?.message === 'string' ? error.message : String(error),
  }
}

export function createBackgroundGuidance(baseGuidance) {
  return `${baseGuidance}

## DSH background computer-use mode (Windows)

This DSH profile replaces the standard Windows CUA provider with a strict background-only provider. It never activates, raises, reveals, launches, moves the system pointer, or sends system keyboard input. Work only with applications that are already running and select the exact window returned by listWindows.

- Read-only accessibility is available: getState, listActions and getActionSchema.
- invoke, setValue, performAction and selectText are blocked with BACKGROUND_MODE_BLOCKED. They run inside the target application UI Automation provider, which can restore a minimized window or activate/focus the application even when the CUA helper itself never calls activate or show.
- mouseMove, click, toggleMouse, drag, pressKey and sendKeyEvent are posted to the selected window. Some UWP, WPF, WinUI and Chromium controls ignore posted pointer or keyboard messages; if an action is not effective, inspect state again and ask the user instead of trying to bring the window forward.
- activate, show and launchApp are blocked with BACKGROUND_MODE_BLOCKED. getApp can reach an already running application, but it cannot launch a stopped one in this mode.
- paste and scroll are blocked with BACKGROUND_MODE_UNSUPPORTED because the legacy Windows helper routes both through the system input queue. Use background keyboard keys for navigation where supported.
- typeText accepts printable ASCII, Tab and newlines; it is translated into background pressKey events. Non-ASCII text is rejected before any input. For Chinese or other Unicode input, ask the user to type it or use the foreground provider.
- Requests with useSystemInput: true are rejected with BACKGROUND_MODE_BLOCKED before reaching the helper.
- If the foreground window changes while a posted input action runs, the call returns BACKGROUND_FOCUS_CHANGED. That action already ran and the target application may have activated itself; stop and ask the user to review it before continuing.
- Do not claim that a blocked operation succeeded. Report the background-mode limitation and the safest accessible alternative.`
}

/**
 * Wrap an existing Windows NativeChannel. Requests that the legacy helper only
 * implements through foreground/system input are blocked or translated.
 */
export function createBackgroundChannel(inner) {
  const stdout = new PassThrough()
  const pending = new Map()
  const forwarded = new Map()
  const activeOps = new Map()
  let inputBuffer = Buffer.alloc(0)
  let outputBuffer = Buffer.alloc(0)

  const isSubId = (id) => typeof id === 'string' && id.startsWith('bg-')
  const writeRawToInner = (buffer, callback) => {
    try {
      inner.stdin.write(buffer, callback)
    } catch (error) {
      callback?.(error)
      if (!callback) inner.stdin.destroy(error)
    }
  }
  const forwardFrame = (frame) => {
    const line = Buffer.isBuffer(frame) ? frame : Buffer.from(`${JSON.stringify(frame)}\n`, 'utf8')
    writeRawToInner(line, (error) => {
      if (error) stdin.destroy(error)
    })
  }
  const reply = (frame) => {
    if (!stdout.destroyed) stdout.write(`${JSON.stringify(frame)}\n`)
  }
  const replyError = (id, error) => reply({ id, error: asWireError(error) })
  const failPending = (error) => {
    for (const { reject } of pending.values()) reject(error)
    pending.clear()
    forwarded.clear()
  }

  inner.stdout.on('data', (chunk) => {
    outputBuffer = Buffer.concat([outputBuffer, Buffer.from(chunk)])
    let newline
    while ((newline = outputBuffer.indexOf(10)) >= 0) {
      const line = outputBuffer.subarray(0, newline + 1)
      outputBuffer = outputBuffer.subarray(newline + 1)
      let frame
      try { frame = JSON.parse(line.toString('utf8')) } catch { frame = undefined }
      if (frame && frame.type === 'diagnostic' && isSubId(frame.requestId)) continue
      if (frame && frame.type === 'prepare' && isSubId(frame.requestId)) continue
      if (frame && isSubId(frame.id) && pending.has(frame.id)) {
        const entry = pending.get(frame.id)
        pending.delete(frame.id)
        if (frame.error) entry.reject(backgroundError(frame.error.code ?? 'NATIVE_ERROR', frame.error.message ?? 'Native operation failed'))
        else entry.resolve(frame.result)
        continue
      }
      if (frame && forwarded.has(frame.id)) {
        const method = forwarded.get(frame.id)
        forwarded.delete(frame.id)
        if (frame.result && frame.result.foregroundChanged === true) {
          replyError(frame.id, backgroundError(
            'BACKGROUND_FOCUS_CHANGED',
            `${method} was dispatched, but the foreground window changed while it was running. The target application may have restored or activated itself. Stop sending input to this window and ask the user to review it before continuing; background mode cannot undo an application-side activation.`,
          ))
          continue
        }
      }
      if (!stdout.destroyed) stdout.write(line)
    }
  })
  inner.stdout.on('error', (error) => stdout.destroy(error))
  inner.stdout.on('end', () => {
    failPending(backgroundError('NATIVE_EOF', 'Native connection ended'))
    if (!stdout.writableEnded) stdout.end()
  })
  inner.stdout.on('close', () => {
    failPending(backgroundError('NATIVE_EOF', 'Native connection closed'))
    if (!stdout.writableEnded) stdout.end()
  })

  function sendSub(op, method, params) {
    if (op.cancelled) return Promise.reject(backgroundError('NATIVE_CANCELLED', 'Operation cancelled'))
    const id = `bg-${randomUUID()}`
    op.currentSubId = id
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      writeRawToInner(`${JSON.stringify({ id, method, params })}\n`, (error) => {
        if (!error) return
        if (pending.delete(id)) reject(error)
      })
    }).finally(() => {
      if (op.currentSubId === id) op.currentSubId = undefined
    })
  }

  function startTypeText(frame) {
    const op = { originalId: frame.id, cancelled: false, currentSubId: undefined }
    activeOps.set(frame.id, op)
    let steps
    try {
      steps = translateTypeText(frame.params?.text)
    } catch (error) {
      activeOps.delete(frame.id)
      replyError(frame.id, error)
      return
    }
    void (async () => {
      let replied = false
      const finish = (fn) => { if (!replied) { replied = true; fn() } }
      try {
        for (const step of steps) {
          if (op.cancelled) { finish(() => replyError(frame.id, backgroundError('NATIVE_CANCELLED', 'Operation cancelled'))); return }
          const { text: _text, useSystemInput: _system, prepare: _prepare, ...base } = frame.params ?? {}
          const params = { ...base, key: step.key, ...(step.modifiers.length ? { modifiers: [...step.modifiers] } : {}) }
          const sub = await sendSub(op, 'pressKey', params)
          if (op.cancelled) { finish(() => replyError(frame.id, backgroundError('NATIVE_CANCELLED', 'Operation cancelled'))); return }
          if (sub && typeof sub === 'object' && sub.dispatched === false) {
            throw backgroundError('BACKGROUND_TYPE_NOT_DISPATCHED', `The target window did not accept background key "${step.key}". Some earlier characters may already have been sent; inspect state before retrying.`)
          }
        }
        finish(() => reply({ id: frame.id, result: { dispatched: true } }))
      } catch (error) {
        if (op.cancelled) finish(() => replyError(frame.id, backgroundError('NATIVE_CANCELLED', 'Operation cancelled')))
        else finish(() => replyError(frame.id, error))
      } finally {
        activeOps.delete(frame.id)
      }
    })()
  }

  function handleClientFrame(buffer) {
    let frame
    try { frame = JSON.parse(buffer.toString('utf8')) } catch { forwardFrame(buffer); return }
    if (frame && (frame.type === 'cancel' || frame.type === 'dispatch')) {
      const op = activeOps.get(frame.id)
      if (op) {
        if (frame.type === 'cancel') {
          op.cancelled = true
          if (op.currentSubId) forwardFrame({ type: 'cancel', id: op.currentSubId })
        }
        return
      }
      forwardFrame(frame)
      return
    }
    const method = frame?.method
    if (BLOCKED_METHODS.has(method)) {
      replyError(frame.id, backgroundError('BACKGROUND_MODE_BLOCKED',
        `${method} is disabled in DSH background computer-use mode because ${BLOCKED_METHODS.get(method)}. The desktop was not changed; use an already running window or ask the user to open the application.`))
      return
    }
    if (BLOCKED_UIA_METHODS.has(method)) {
      replyError(frame.id, backgroundError('BACKGROUND_MODE_BLOCKED',
        `${method} is disabled in strict DSH background computer-use mode because ${BLOCKED_UIA_METHODS.get(method)}. The helper did not send it to the target application. Use background mouse/keyboard window messages on an on-screen window, or ask the user to perform this UI action.`))
      return
    }
    if (method === 'paste') {
      replyError(frame.id, backgroundError('BACKGROUND_MODE_UNSUPPORTED',
        'paste is disabled in DSH background computer-use mode because the Windows helper uses the system clipboard/input route. Strict background mode cannot write arbitrary non-ASCII/control text; ask the user to paste it or use the foreground provider.'))
      return
    }
    if (method === 'scroll') {
      replyError(frame.id, backgroundError('BACKGROUND_MODE_UNSUPPORTED',
        'scroll is disabled in DSH background computer-use mode because the Windows helper sends system mouse-wheel input. Use background pressKey window messages such as PageDown/PageUp/Home/End where the target handles them; inspect state to confirm, or ask the user.'))
      return
    }
    if (method === 'typeText') { startTypeText(frame); return }
    if (frame?.params && Object.prototype.hasOwnProperty.call(frame.params, 'useSystemInput')) {
      if (frame.params.useSystemInput === true) {
        replyError(frame.id, backgroundError('BACKGROUND_MODE_BLOCKED',
          `${method} requested useSystemInput: true. DSH background computer-use mode rejects system input before reaching the helper; the desktop was not changed. Use the background input route without useSystemInput or ask the user.`))
        return
      }
      const { useSystemInput: _systemInput, ...params } = frame.params
      frame = { ...frame, params }
    }
    if (UNSAFE_FORWARDED_METHODS.has(method) && frame && frame.id !== undefined) {
      forwarded.set(frame.id, method)
    }
    forwardFrame(frame)
  }

  const stdin = new Writable({
    write(chunk, _encoding, callback) {
      try {
        inputBuffer = Buffer.concat([inputBuffer, Buffer.from(chunk)])
        let newline
        while ((newline = inputBuffer.indexOf(10)) >= 0) {
          const line = inputBuffer.subarray(0, newline)
          inputBuffer = inputBuffer.subarray(newline + 1)
          if (line.length > 0) handleClientFrame(line)
        }
        callback()
      } catch (error) {
        callback(error)
      }
    },
  })

  return {
    stdin,
    stdout,
    get done() { return inner.done },
    close() { try { inner.close() } catch {} },
    waitForClose() { return inner.waitForClose() },
  }
}
