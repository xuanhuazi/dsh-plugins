import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTranscript,
  parseSuggestion,
} from '../lib/helpers.js'

const user = (text, kind = 'user') => ({
  type: 'user/message',
  data: { message: { content: [{ type: 'text', text }] }, source: { kind } },
})
const assistant = (text) => ({
  type: 'assistant/message',
  data: { message: { content: [{ type: 'text', text }] } },
})

test('buildTranscript keeps latest human/assistant exchange and ignores synthetic inputs', () => {
  const result = buildTranscript([
    user('old question'),
    assistant('old answer'),
    user('injected', 'action-cards'),
    user('latest question'),
    assistant('draft'),
    assistant('final answer'),
  ])
  assert.match(result.transcript, /latest question/)
  assert.match(result.transcript, /final answer/)
  assert.doesNotMatch(result.transcript, /injected/)
  assert.equal(result.latestUser, 'latest question')
  assert.equal(result.latestAssistant, 'final answer')
})

test('buildTranscript returns empty when latest exchange has no assistant text', () => {
  const result = buildTranscript([user('hi'), assistant('ok'), user('again')])
  assert.equal(result.transcript, '')
})

test('parseSuggestion accepts a single object, fenced output, legacy arrays and wrappers', () => {
  assert.equal(parseSuggestion('{"text":"继续完成测试"}'), '继续完成测试')
  assert.equal(
    parseSuggestion('Here you go:\n```json\n{"text":"Run the test suite"}\n```'),
    'Run the test suite',
  )
  assert.equal(
    parseSuggestion('{"suggestions":[{"text":"Commit changes"},{"text":"Update docs"}]}'),
    'Commit changes',
  )
  assert.equal(parseSuggestion('[{"text":"First legacy prompt"}]'), 'First legacy prompt')
})

test('parseSuggestion strips numbering and rejects malformed or multi-line suggestions', () => {
  assert.equal(parseSuggestion('{"text":"1. Run tests"}'), 'Run tests')
  assert.equal(parseSuggestion('{"text":"line one\\nline two"}'), '')
  assert.equal(parseSuggestion('{"text":""}'), '')
  assert.equal(parseSuggestion('not json'), '')
})
