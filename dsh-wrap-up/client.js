window.__ModuleLoader__.load({
  id: '@local/dsh-wrap-up',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-local-wrap-up'
    const STYLE_ID = 'dsh-wrap-up-style'

    const DICT = {
      zh: {
        title: '下一步',
        sending: '发送中…',
        sendFailed: '发送失败，请稍后重试。',
      },
      en: {
        title: 'Next step',
        sending: 'Sending…',
        sendFailed: 'Could not send. Please try again.',
      },
    }

    const CSS = `
      .dsh-wu-card {
        box-sizing: border-box;
        max-width: 100%;
        margin-top: 14px;
        padding: 15px 17px 16px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 14px;
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        font-family: var(--dsw-font-family);
      }
      .dsh-wu-head {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 8px;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        font-weight: 600;
        line-height: 1.4;
      }
      .dsh-wu-icon {
        display: inline-flex;
        width: 14px;
        height: 14px;
        flex: none;
      }
      .dsh-wu-recap {
        margin: 0;
        color: var(--dsw-alias-label-secondary);
        font-size: 13px;
        line-height: 1.6;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .dsh-wu-ask {
        margin: 10px 0 0;
        color: var(--dsw-alias-label-primary);
        font-size: 14px;
        font-weight: 600;
        line-height: 1.5;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .dsh-wu-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 14px;
      }
      .dsh-wu-btn {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 7px 14px;
        border-radius: 8px;
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        line-height: 1.35;
        cursor: pointer;
        transition: background-color .15s ease, border-color .15s ease, opacity .15s ease;
      }
      .dsh-wu-btn.primary {
        border: 1px solid var(--dsw-alias-label-primary);
        background: var(--dsw-alias-label-primary);
        color: var(--dsw-alias-bg-layer-1);
      }
      .dsh-wu-btn.primary:hover:not(:disabled) { opacity: .88; }
      .dsh-wu-btn.secondary {
        border: 1px solid var(--dsw-alias-border-l2);
        background: transparent;
        color: var(--dsw-alias-label-primary);
      }
      .dsh-wu-btn.secondary:hover:not(:disabled) {
        background: var(--dsw-alias-interactive-bg-hover);
      }
      .dsh-wu-btn:focus-visible {
        outline: 2px solid var(--dsw-alias-label-secondary);
        outline-offset: 2px;
      }
      .dsh-wu-btn:disabled {
        opacity: .55;
        cursor: default;
      }
      .dsh-wu-spinner {
        width: 11px;
        height: 11px;
        border: 2px solid currentColor;
        border-right-color: transparent;
        border-radius: 50%;
        animation: dsh-wu-spin .7s linear infinite;
      }
      .dsh-wu-error {
        margin: 10px 0 0;
        color: var(--dsw-alias-state-error-primary);
        font-size: 12px;
        line-height: 1.4;
      }
      @keyframes dsh-wu-spin { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) {
        .dsh-wu-spinner { animation: none; }
        .dsh-wu-btn { transition: none; }
      }
    `

    function ensureStyle() {
      let node = document.getElementById(STYLE_ID)
      if (!node) {
        node = document.createElement('style')
        node.id = STYLE_ID
        document.head.appendChild(node)
      }
      if (node.textContent !== CSS) node.textContent = CSS
    }

    function SparkIcon() {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        fill: 'none',
        'aria-hidden': 'true',
      },
      h('path', { d: 'M8 1.5 9.55 6.45 14.5 8 9.55 9.55 8 14.5 6.45 9.55 1.5 8 6.45 6.45Z', fill: 'currentColor' }),
      h('path', { d: 'M13 11.5v3M11.5 13h3', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))
    }

    function WrapUpCard({ turn, useProjection, t, send }) {
      const view = useProjection('wrapUpV1')
      const card = view?.active ?? null
      const cardId = card?.id ?? ''
      const [sending, setSending] = React.useState(null)
      const [sentId, setSentId] = React.useState(null)
      const [failedIndex, setFailedIndex] = React.useState(null)

      React.useEffect(() => {
        setSending(null)
        setSentId(null)
        setFailedIndex(null)
      }, [cardId])

      if (!card || !turn || turn.end === undefined
        || turn.end.data?.reason?.kind !== 'completed'
        || turn.turn !== card.turn
        || sentId === card.id) return null

      const actions = Array.isArray(card.actions) ? card.actions : []
      const click = async (index) => {
        if (sending !== null || sentId === card.id) return
        const action = actions[index]
        if (!action) return
        setSending(index)
        setFailedIndex(null)
        try {
          await send(action.message)
          setSentId(card.id)
          setSending(null)
        } catch {
          setFailedIndex(index)
          setSending(null)
        }
      }

      return h('section', {
        className: 'dsh-wu-card',
        'aria-label': t('title'),
        'data-wrap-up': card.id,
      },
      h('div', { className: 'dsh-wu-head' },
        h('span', { className: 'dsh-wu-icon' }, h(SparkIcon)),
        h('span', null, t('title'))),
      h('p', { className: 'dsh-wu-recap' }, card.recap),
      card.ask ? h('p', { className: 'dsh-wu-ask' }, card.ask) : null,
      actions.length > 0 ? h('div', { className: 'dsh-wu-actions' },
        actions.map((action, index) => h('button', {
          key: index,
          type: 'button',
          className: `dsh-wu-btn ${index === 0 ? 'primary' : 'secondary'}`,
          disabled: sending !== null,
          'aria-busy': sending === index ? 'true' : undefined,
          onClick: () => { void click(index) },
        },
        h('span', null, sending === index ? t('sending') : action.label),
        sending === index ? h('span', { className: 'dsh-wu-spinner', 'aria-hidden': 'true' }) : null))) : null,
      failedIndex !== null ? h('p', { className: 'dsh-wu-error', role: 'alert' }, t('sendFailed')) : null)
    }

    return {
      inject: ['slots', 'locale', 'sessions'],
      apply(ctx) {
        try {
          ctx.locale.register(NS, DICT)
        } catch (error) {
          if (!String(error && error.message || error).includes('already has locale')) throw error
        }
        ensureStyle()
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: '@local/dsh-wrap-up',
          order: 30,
          locale: NS,
          inject: (sessionId) => ({
            send: async (text) => {
              const binding = ctx.sessions.binding(sessionId)
              if (!binding) throw new Error('wrap-up: session is not mounted')
              const result = await binding.session.prompt([{ type: 'text', text }], 'queue')
              if (!result?.ok) {
                throw new Error(`wrap-up: prompt failed: ${result?.error?.message ?? 'unknown error'}`)
              }
            },
          }),
        }, WrapUpCard))
      },
    }
  },
})
