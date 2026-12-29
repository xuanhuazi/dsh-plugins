import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { createBackgroundChannel, createBackgroundGuidance, translateTypeText } from '../lib/background-channel.js'

function createHarness(onRequest) {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const requests = []
  const wrapper = createBackgroundChannel({
    stdin,
    stdout,
    done: new Promise(() => {}),
    close() {},
    async waitForClose() {},
  })
  const replies = []
  let input = ''
  let output = Buffer.alloc(0)
  stdin.on('data', (chunk) => {
    input += chunk.toString('utf8')
    let newline
    while ((newline = input.indexOf('\n')) >= 0) {
      const line = input.slice(0, newline)
      input = input.slice(newline + 1)
      if (!line) continue
      const frame = JSON.parse(line)
      requests.push(frame)
      if (frame.type === 'cancel') {
        onRequest?.cancel?.(frame)
        continue
      }
      if (onRequest) onRequest(frame, (response) => stdout.write(`${JSON.stringify({ id: frame.id, ...response })}\n`))
    }
  })
  wrapper.stdout.on('data', (chunk) => {
    output = Buffer.concat([output, chunk])
    let newline
    while ((newline = output.indexOf(10)) >= 0) {
      const line = output.subarray(0, newline).toString('utf8')
      output = output.subarray(newline + 1)
      if (line) replies.push(JSON.parse(line))
    }
  })
  return {
    wrapper, requests, replies,
    write(frame) { wrapper.stdin.write(`${JSON.stringify(frame)}\n`) },
    async waitFor(predicate, timeoutMs = 2000) {
      const start = Date.now()
      while (!predicate()) {
        if (Date.now() - start > timeoutMs) throw new Error('timed out waiting for test condition')
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
    },
  }
}

test('translates printable ASCII and control text into background key events', () => {
  assert.deepEqual(translateTypeText('Ab 1+2\r\n'), [
    { key: 'a', modifiers: ['shift'] },
    { key: 'b', modifiers: [] },
    { key: 'Space', modifiers: [] },
    { key: '1', modifiers: [] },
    { key: '=', modifiers: ['shift'] },
    { key: '2', modifiers: [] },
    { key: 'Enter', modifiers: [] },
  ])
  assert.deepEqual(translateTypeText('\t!?'), [
    { key: 'Tab', modifiers: [] },
    { key: '1', modifiers: ['shift'] },
    { key: '/', modifiers: ['shift'] },
  ])
})

test('rejects non-ASCII text before emitting any key event', () => {
  assert.throws(() => translateTypeText('你好'), (error) => error.code === 'BACKGROUND_TYPE_UNSUPPORTED')
})

test('passes ordinary background requests and replies through unchanged', async () => {
  const h = createHarness((frame, respond) => {
    if (frame.method === 'click') respond({ result: { dispatched: true } })
  })
  h.write({ id: 'click-1', method: 'click', params: { appHandle: 'a', windowId: '1', x: 5, y: 7 } })
  await h.waitFor(() => h.replies.length === 1)
  assert.equal(h.requests.length, 1)
  assert.deepEqual(h.requests[0], { id: 'click-1', method: 'click', params: { appHandle: 'a', windowId: '1', x: 5, y: 7 } })
  assert.deepEqual(h.replies[0], { id: 'click-1', result: { dispatched: true } })
})

test('blocks activate, show, launchApp, paste and scroll without reaching the helper', async () => {
  const h = createHarness()
  for (const method of ['activate', 'show', 'launchApp', 'paste', 'scroll']) {
    h.write({ id: `blocked-${method}`, method, params: { appHandle: 'a' } })
  }
  await h.waitFor(() => h.replies.length === 5)
  assert.equal(h.requests.length, 0)
  for (const method of ['activate', 'show', 'launchApp']) {
    const reply = h.replies.find((item) => item.id === `blocked-${method}`)
    assert.equal(reply.error.code, 'BACKGROUND_MODE_BLOCKED')
  }
  for (const method of ['paste', 'scroll']) {
    const reply = h.replies.find((item) => item.id === `blocked-${method}`)
    assert.equal(reply.error.code, 'BACKGROUND_MODE_UNSUPPORTED')
  }
})

test('blocks target-provider UIA mutations that can restore or activate the app', async () => {
  const h = createHarness()
  for (const method of ['invoke', 'setValue', 'performAction', 'selectText']) {
    h.write({ id: `blocked-${method}`, method, params: { appHandle: 'a', windowId: '1' } })
  }
  await h.waitFor(() => h.replies.length === 4)
  assert.equal(h.requests.length, 0)
  for (const method of ['invoke', 'setValue', 'performAction', 'selectText']) {
    const reply = h.replies.find((item) => item.id === `blocked-${method}`)
    assert.equal(reply.error.code, 'BACKGROUND_MODE_BLOCKED')
    assert.match(reply.error.message, /UI Automation provider/)
    assert.match(reply.error.message, /did not send it to the target application/)
  }
})

test('removes a false useSystemInput flag and rejects true before the helper', async () => {
  const h = createHarness((frame, respond) => respond({ result: { dispatched: true } }))
  h.write({ id: 'click-false', method: 'click', params: { appHandle: 'a', x: 1, useSystemInput: false } })
  h.write({ id: 'click-true', method: 'click', params: { appHandle: 'a', x: 1, useSystemInput: true } })
  await h.waitFor(() => h.replies.length === 2)
  assert.equal(h.requests.length, 1)
  assert.equal(h.requests[0].id, 'click-false')
  assert.equal(h.requests[0].params.useSystemInput, undefined)
  const rejected = h.replies.find((item) => item.id === 'click-true')
  assert.equal(rejected.error.code, 'BACKGROUND_MODE_BLOCKED')
  assert.match(rejected.error.message, /useSystemInput: true/)
})

test('surfaces an application-side foreground change after forwarded input', async () => {
  const h = createHarness((frame, respond) => {
    respond({ result: { dispatched: true, foregroundChanged: frame.id === 'click-raised' } })
  })
  h.write({ id: 'click-safe', method: 'click', params: { appHandle: 'a', x: 1 } })
  h.write({ id: 'click-raised', method: 'click', params: { appHandle: 'a', x: 2 } })
  await h.waitFor(() => h.replies.length === 2)
  assert.deepEqual(h.replies.find((item) => item.id === 'click-safe'), {
    id: 'click-safe', result: { dispatched: true, foregroundChanged: false },
  })
  const changed = h.replies.find((item) => item.id === 'click-raised')
  assert.equal(changed.error.code, 'BACKGROUND_FOCUS_CHANGED')
  assert.match(changed.error.message, /was dispatched/)
  assert.match(changed.error.message, /may have restored or activated itself/)
})

test('guidance no longer recommends operations that strict background mode blocks', () => {
  const guidance = createBackgroundGuidance('base')
  assert.match(guidance, /invoke, setValue, performAction and selectText are blocked/)
  assert.match(guidance, /useSystemInput: true are rejected/)
  assert.doesNotMatch(guidance, /Use accessibility first/)
  assert.doesNotMatch(guidance, /use setValue for non-ASCII/i)
})

test('translates typeText into sequential background pressKey requests', async () => {
  const h = createHarness((frame, respond) => {
    if (frame.method === 'pressKey') respond({ result: { dispatched: true } })
  })
  h.write({
    id: 'text-1', method: 'typeText',
    params: { appHandle: 'a', windowId: '7', text: 'A!', useSystemInput: true },
  })
  await h.waitFor(() => h.replies.length === 1)
  assert.equal(h.requests.length, 2)
  for (const request of h.requests) {
    assert.equal(request.method, 'pressKey')
    assert.match(request.id, /^bg-/)
    assert.equal(request.params.appHandle, 'a')
    assert.equal(request.params.windowId, '7')
    assert.equal(request.params.text, undefined)
    assert.equal(request.params.useSystemInput, undefined)
  }
  assert.deepEqual(h.requests.map((request) => [request.params.key, request.params.modifiers]), [
    ['a', ['shift']], ['1', ['shift']],
  ])
  assert.deepEqual(h.replies, [{ id: 'text-1', result: { dispatched: true } }])
})

test('rejects non-ASCII typeText without calling the helper', async () => {
  const h = createHarness()
  h.write({ id: 'text-cn', method: 'typeText', params: { appHandle: 'a', text: '你好' } })
  await h.waitFor(() => h.replies.length === 1)
  assert.equal(h.requests.length, 0)
  assert.equal(h.replies[0].error.code, 'BACKGROUND_TYPE_UNSUPPORTED')
})

test('maps cancellation onto the active synthetic request', async () => {
  let firstSubId
  const h = createHarness({
    cancel(frame) {
      assert.equal(frame.id, firstSubId)
      h.wrapper.stdout.write(`${JSON.stringify({ id: frame.id, error: { code: 'NATIVE_CANCELLED', message: 'cancelled' } })}\n`)
    },
  })
  h.write({ id: 'text-cancel', method: 'typeText', params: { appHandle: 'a', text: 'ab' } })
  await h.waitFor(() => h.requests.length === 1)
  firstSubId = h.requests[0].id
  h.write({ type: 'cancel', id: 'text-cancel' })
  await h.waitFor(() => h.replies.length === 1)
  assert.equal(h.requests.length, 1)
  assert.equal(h.replies[0].id, 'text-cancel')
  assert.equal(h.replies[0].error.code, 'NATIVE_CANCELLED')
})

test('reports when the target rejects a background key', async () => {
  const h = createHarness((frame, respond) => respond({ result: { dispatched: false } }))
  h.write({ id: 'text-reject', method: 'typeText', params: { appHandle: 'a', text: 'ab' } })
  await h.waitFor(() => h.replies.length === 1)
  assert.equal(h.requests.length, 1)
  assert.equal(h.replies[0].error.code, 'BACKGROUND_TYPE_NOT_DISPATCHED')
})
