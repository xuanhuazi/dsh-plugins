import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function loadClient() {
  let definition
  const styles = new Map()
  const document = {
    head: { appendChild(node) { styles.set(node.id, node) } },
    getElementById(id) { return styles.get(id) ?? null },
    createElement(tag) { return { tag, id: '', textContent: '' } },
  }
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(value) { definition = value } } },
    document,
  })
  assert.equal(definition?.id, '@local/dsh-wrap-up')
  return { definition, styles }
}

function createReact() {
  let hooks = []
  let cursor = 0
  let render
  const same = (a, b) => Array.isArray(a) && Array.isArray(b)
    && a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children }
    },
    useState(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = { value: initial }
      const slot = hooks[index]
      const setValue = (next) => {
        slot.value = typeof next === 'function' ? next(slot.value) : next
      }
      return [slot.value, setValue]
    },
    useEffect(effect, deps) {
      const index = cursor++
      if (!(index in hooks)) {
        hooks[index] = { deps }
        effect()
        return
      }
      const slot = hooks[index]
      if (!same(slot.deps, deps)) {
        slot.deps = deps
        effect()
      }
    },
  }
  return {
    React,
    mount(Component) {
      render = (props) => {
        cursor = 0
        return Component(props)
      }
      return props => render(props)
    },
  }
}

function findAll(node, predicate, found = []) {
  if (!node || typeof node !== 'object') return found
  if (predicate(node)) found.push(node)
  for (const child of node.children ?? []) {
    if (Array.isArray(child)) {
      for (const grandchild of child) findAll(grandchild, predicate, found)
    } else findAll(child, predicate, found)
  }
  return found
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

async function setup(sendImpl) {
  const { definition, styles } = loadClient()
  const { React, mount } = createReact()
  const sent = []
  const session = {
    async prompt(content, mode) {
      sent.push({ content, mode })
      return sendImpl ? await sendImpl(content, mode) : { ok: true }
    },
  }
  const modal = { props: null }
  let slotRegistration
  const prompts = []
  const ctx = {
    slots: {
      inject(name, callback) {
        assert.equal(name, 'conversation.chat.turnTail')
        callback()
      },
      register(meta, Component) {
        slotRegistration = { meta, Component }
        return () => {}
      },
    },
    locale: {
      register(namespace, dict) {
        assert.equal(namespace, 'dsh-local-wrap-up')
        assert.ok(dict.zh && dict.en)
      },
      bind(namespace) {
        assert.equal(namespace, 'dsh-local-wrap-up')
        return key => `t:${key}`
      },
    },
    sessions: {
      binding(sessionId) {
        assert.equal(sessionId, 'session-test')
        return { session, prompt: (...args) => session.prompt(...args) }
      },
    },
  }

  const plugin = definition.factory(name => {
    assert.equal(name, 'react')
    return React
  })
  plugin.apply(ctx)
  assert.equal(styles.has('dsh-wrap-up-style'), true)
  assert.match(styles.get('dsh-wrap-up-style').textContent, /\.dsh-wu-card/)
  assert.equal(slotRegistration.meta.id, '@local/dsh-wrap-up')
  assert.equal(slotRegistration.meta.order, 30)
  const props = slotRegistration.meta.inject('session-test')
  modal.props = props
  const render = mount(slotRegistration.Component)
  return { render, props, sent, session, prompts }
}

const card = {
  id: 'card-1',
  turn: 4,
  recap: '已完成实现，测试通过。',
  ask: '现在发布吗？',
  actions: [
    { label: '发布', message: '现在发布。' },
    { label: '先看 diff', message: '先看完整 diff。' },
  ],
}

const completedTurn = {
  turn: 4,
  end: { data: { reason: { kind: 'completed' } } },
}

function view(active) {
  return () => ({ active })
}

test('renders recap, ask, two actions and marks the first action primary', async () => {
  const { render, props } = await setup()
  const tree = render({ turn: completedTurn, useProjection: view(card), t: key => key, send: () => Promise.resolve() })
  assert.ok(tree)
  assert.equal(tree.props['data-wrap-up'], 'card-1')
  const text = findAll(tree, node => node.type === 'p').map(node => node.children.join(''))
  assert.equal(text[0], card.recap)
  assert.equal(text[1], card.ask)
  const buttons = findAll(tree, node => node.type === 'button')
  assert.equal(buttons.length, 2)
  assert.match(buttons[0].props.className, /\bprimary\b/)
  assert.match(buttons[1].props.className, /\bsecondary\b/)
})

test('hides on missing, mismatched, failed or already-sent suggestions', async () => {
  const { render } = await setup()
  const base = { turn: completedTurn, t: key => key, send: () => Promise.resolve() }
  assert.equal(render({ ...base, useProjection: view(null) }), null)
  assert.equal(render({ ...base, useProjection: view({ ...card, turn: 5 }) }), null)
  assert.equal(render({ ...base, turn: { ...completedTurn, end: { data: { reason: { kind: 'aborted' } } } }, useProjection: view(card) }), null)
  assert.equal(render({ ...base, turn: { turn: 4 }, useProjection: view(card) }), null)
})

test('sends action.message verbatim, shows progress and hides after success', async () => {
  let resolve
  const pending = new Promise(done => { resolve = done })
  const { render, props } = await setup(async () => await pending)
  const tree = render({ turn: completedTurn, useProjection: view(card), t: key => key, send: props.send })
  const [first] = findAll(tree, node => node.type === 'button')
  first.props.onClick()
  await flush()
  const busy = render({ turn: completedTurn, useProjection: view(card), t: key => key, send: props.send })
  const busyButtons = findAll(busy, node => node.type === 'button')
  assert.equal(busyButtons[0].props.disabled, true)
  assert.equal(busyButtons[0].props['aria-busy'], 'true')
  assert.equal(busyButtons[0].children[0].children.join(''), 'sending')
  resolve({ ok: true })
  await flush()
  const after = render({ turn: completedTurn, useProjection: view(card), t: key => key, send: props.send })
  assert.equal(after, null)
})

test('sends the clicked action message through session.prompt(queue)', async () => {
  const { render, props, sent } = await setup()
  const tree = render({ turn: completedTurn, useProjection: view(card), t: key => key, send: props.send })
  const buttons = findAll(tree, node => node.type === 'button')
  buttons[1].props.onClick()
  await flush()
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [
    { content: [{ type: 'text', text: '先看完整 diff。' }], mode: 'queue' },
  ])
})

test('shows an inline alert and re-enables buttons when sending fails', async () => {
  const { render, props } = await setup(async () => ({ ok: false, error: { message: 'offline' } }))
  const tree = render({ turn: completedTurn, useProjection: view(card), t: key => key, send: props.send })
  const [first] = findAll(tree, node => node.type === 'button')
  first.props.onClick()
  await flush()
  const after = render({ turn: completedTurn, useProjection: view(card), t: key => key, send: props.send })
  const alert = findAll(after, node => node.props.role === 'alert')
  assert.equal(alert.length, 1)
  assert.equal(alert[0].children[0], 'sendFailed')
  const buttons = findAll(after, node => node.type === 'button')
  assert.ok(buttons.every(button => button.props.disabled === false))
})
