window.__ModuleLoader__.load({
  id: '@local/dsh-turn-suggestions',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-local-turn-suggestions'
    const STYLE_ID = 'dsh-turn-suggestions-style'

    const DICT = {
      zh: {
        label: '建议的下一步',
        hint: '按 Tab 或 → 接受为草稿',
      },
      en: {
        label: 'Suggested next prompt',
        hint: 'Press Tab or → to accept as an editable draft',
      },
    }

    const CSS = `
      [data-composer-card][data-dsh-ts-ghost="1"] [data-composer-placeholder] {
        color: transparent !important;
      }
      .dsh-ts-ghost-anchor {
        display: contents;
      }
      .dsh-ts-ghost {
        position: absolute;
        z-index: 2;
        margin: 0;
        padding: 0;
        font-family: var(--dsw-font-family);
        font-size: inherit;
        line-height: inherit;
        font-style: italic;
        color: var(--dsw-alias-label-caption);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        pointer-events: none;
        user-select: none;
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

    function GhostSuggestion({ useProjection, useInput, inputActions, t }) {
      const view = useProjection('turnSuggestionsV2')
      const legacyView = useProjection('turnSuggestions')
      const rawActive = view?.active ?? legacyView?.active ?? null
      const activeText = rawActive?.text
        ?? (Array.isArray(rawActive?.prompts) ? rawActive.prompts[0]?.text : undefined)
        ?? ''
      const active = rawActive ? { ...rawActive, text: activeText } : null
      const activeId = active?.id ?? null
      const suggestion = active?.text ?? ''

      const draft = useInput(state => state.draft)
      const attachmentCount = useInput(state => state.attachmentIds.length)
      const phase = useInput(state => state.phase)

      const [dismissedId, setDismissedId] = React.useState(null)
      const [geometry, setGeometry] = React.useState(null)
      const anchorRef = React.useRef(null)
      const liveRef = React.useRef({})

      React.useEffect(() => {
        if (activeId && (draft !== '' || attachmentCount > 0)) {
          setDismissedId(activeId)
        }
      }, [activeId, draft, attachmentCount])

      const visible = Boolean(
        activeId
        && suggestion
        && draft === ''
        && attachmentCount === 0
        && phase === 'plain'
        && dismissedId !== activeId,
      )

      liveRef.current = { visible, activeId, suggestion, setDraft: inputActions?.setDraft }

      React.useLayoutEffect(() => {
        const anchor = anchorRef.current
        const card = anchor?.closest?.('[data-composer-card]')
        if (!card) return undefined
        if (visible) card.setAttribute('data-dsh-ts-ghost', '1')
        else card.removeAttribute('data-dsh-ts-ghost')
        return () => { card.removeAttribute('data-dsh-ts-ghost') }
      }, [visible])

      React.useLayoutEffect(() => {
        if (!visible) {
          setGeometry(null)
          return undefined
        }
        const anchor = anchorRef.current
        const card = anchor?.closest?.('[data-composer-card]')
        if (!card) return undefined

        const measure = () => {
          const placeholder = card.querySelector('[data-composer-placeholder]')
          const editor = card.querySelector('[data-composer-input]')
          const target = placeholder ?? editor
          if (!target) return
          const cardRect = card.getBoundingClientRect()
          const rect = target.getBoundingClientRect()
          const next = placeholder
            ? { top: rect.top - cardRect.top, left: rect.left - cardRect.left, width: rect.width }
            : {
                top: rect.top - cardRect.top + 4,
                left: rect.left - cardRect.left + 14,
                width: Math.max(0, rect.width - 22),
              }
          setGeometry(prev => (
            prev
            && Math.abs(prev.top - next.top) < 0.5
            && Math.abs(prev.left - next.left) < 0.5
            && Math.abs(prev.width - next.width) < 0.5
              ? prev
              : next
          ))
        }

        measure()
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
        observer?.observe(card)
        window.addEventListener('resize', measure)
        const frame = requestAnimationFrame(measure)
        return () => {
          cancelAnimationFrame(frame)
          observer?.disconnect()
          window.removeEventListener('resize', measure)
        }
      }, [visible, activeId, suggestion])

      React.useEffect(() => {
        if (!visible) return undefined
        const anchor = anchorRef.current
        const card = anchor?.closest?.('[data-composer-card]')
        const editor = card?.querySelector('[data-composer-input]')
        if (!card || !editor) return undefined

        const onKeyDown = event => {
          const live = liveRef.current
          if (!live.visible) return
          if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
          if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
          if (event.key !== 'Tab' && event.key !== 'ArrowRight') return
          const target = event.target
          if (!(target === editor || (target instanceof Node && editor.contains(target)))) return

          event.preventDefault()
          event.stopPropagation()
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()

          const id = live.activeId
          const text = live.suggestion
          const setDraft = live.setDraft
          if (!id || !text || typeof setDraft !== 'function') return
          setDismissedId(id)
          setDraft(text)
        }

        card.addEventListener('keydown', onKeyDown, true)
        return () => { card.removeEventListener('keydown', onKeyDown, true) }
      }, [visible, activeId, suggestion, inputActions])

      return h('div', { ref: anchorRef, className: 'dsh-ts-ghost-anchor' },
        visible
          ? h('div', {
              className: 'dsh-ts-ghost',
              role: 'status',
              'aria-label': `${t('label')}: ${suggestion}. ${t('hint')}`,
              title: `${t('hint')}`,
              'data-turn-suggestion': activeId,
              style: geometry
                ? { top: geometry.top, left: geometry.left, width: geometry.width }
                : { visibility: 'hidden' },
            }, suggestion)
          : null)
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        try {
          ctx.locale.register(NS, DICT)
        } catch (error) {
          if (!String(error && error.message || error).includes('already has locale')) throw error
        }
        ensureStyle()
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay',
          id: '@local/dsh-turn-suggestions',
          order: 20,
          locale: NS,
        }, GhostSuggestion))
      },
    }
  },
})
