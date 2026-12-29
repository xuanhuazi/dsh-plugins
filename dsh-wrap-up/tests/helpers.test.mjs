import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_ACTION_LABEL_CHARS,
  MAX_RECAP_BYTES,
  findActiveTurn,
  normalizeWrapUpArgs,
  normalizeWrapUpRecord,
} from '../lib/helpers.js'

test('normalizes recap, optional ask and one or two actions', () => {
  const result = normalizeWrapUpArgs({
    recap: '  已完成实现并验证。  ',
    ask: '  是否现在发布？ ',
    actions: [
      { label: ' 发布 ', message: ' 现在发布。 ' },
      { label: '先不发布', message: ' 先看结果。 ' },
    ],
  })
  assert.deepEqual(result, {
    recap: '已完成实现并验证。',
    ask: '是否现在发布？',
    actions: [
      { label: '发布', message: '现在发布。' },
      { label: '先不发布', message: '先看结果。' },
    ],
  })
})

test('optional fields normalize to null and empty actions', () => {
  assert.deepEqual(normalizeWrapUpArgs({ recap: ' done ' }), {
    recap: 'done',
    ask: null,
    actions: [],
  })
  assert.deepEqual(normalizeWrapUpArgs({ recap: 'done', ask: '   ', actions: [] }), {
    recap: 'done',
    ask: null,
    actions: [],
  })
})

test('rejects missing or overlong recap and too many actions', () => {
  assert.throws(() => normalizeWrapUpArgs(null), /argument object/)
  assert.throws(() => normalizeWrapUpArgs({}), /recap must be a string/)
  assert.throws(() => normalizeWrapUpArgs({ recap: '   ' }), /must not be empty/)
  assert.throws(() => normalizeWrapUpArgs({ recap: 'a'.repeat(MAX_RECAP_BYTES + 1) }), /too long/)
  assert.throws(() => normalizeWrapUpArgs({
    recap: 'ok',
    actions: [
      { label: 'a', message: '1' },
      { label: 'b', message: '2' },
      { label: 'c', message: '3' },
    ],
  }), /at most 2/)
})

test('rejects invalid action fields and long labels', () => {
  assert.throws(() => normalizeWrapUpArgs({ recap: 'ok', actions: 'bad' }), /must be an array/)
  assert.throws(() => normalizeWrapUpArgs({
    recap: 'ok',
    actions: [{ label: '', message: 'x' }],
  }), /label must not be empty/)
  assert.throws(() => normalizeWrapUpArgs({
    recap: 'ok',
    actions: [{ label: 'a'.repeat(MAX_ACTION_LABEL_CHARS + 1), message: 'x' }],
  }), /at most 80 characters/)
  assert.throws(() => normalizeWrapUpArgs({
    recap: 'ok',
    actions: [{ label: 'a', message: '   ' }],
  }), /message must not be empty/)
})

test('persisted record normalization keeps id and turn and ignores malformed data', () => {
  assert.deepEqual(normalizeWrapUpRecord({
    id: 'abc',
    turn: 3,
    recap: 'done',
    ask: null,
    actions: [],
  }), {
    id: 'abc',
    turn: 3,
    recap: 'done',
    ask: null,
    actions: [],
  })
  assert.equal(normalizeWrapUpRecord({ id: '', turn: 3, recap: 'done' }), null)
  assert.equal(normalizeWrapUpRecord({ id: 'abc', turn: -1, recap: 'done' }), null)
  assert.equal(normalizeWrapUpRecord({ id: 'abc', turn: 1, recap: '   ' }), null)
})

test('finds the turn still open at the end of the event log', () => {
  assert.equal(findActiveTurn([]), undefined)
  assert.equal(findActiveTurn([
    { type: 'turn/start', data: { turn: 1 } },
    { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    { type: 'turn/start', data: { turn: 2 } },
    { type: 'tool/call', data: { turn: 2, step: 1 } },
  ]), 2)
  assert.equal(findActiveTurn([
    { type: 'turn/start', data: { turn: 1 } },
    { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
  ]), undefined)
})
