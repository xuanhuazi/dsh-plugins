window.__ModuleLoader__.load({
  id: '@local/dsh-session-stats-cards',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'dsh-local-session-stats-cards';

    const DICT = {
      zh: {
        'common.empty': '暂无数据',
        'context.title': '上下文占用',
        'context.used': '已用 {used} / 窗口 {window}',
        'context.barLabel': '上下文占用',
        'context.legendSystem': '系统',
        'context.legendTools': '工具',
        'context.legendMessages': '消息',
        'combined.title': '性能与用量',
        'speed.title': '生成速度',
        'speed.value': '{tps} tok/s',
        'speed.detail': '解码 {tokens} tok · {seconds}',
        'usage.title': 'Token 用量',
        'usage.value': '{total} tok',
        'usage.detail': '输入 {input} · 输出 {output}',
        'cache.title': '缓存命中',
        'cache.value': '{percent}%',
        'cache.detail': '缓存读取 {tokens} tok',
        'tok.thousand': '{value}K',
        'tok.million': '{value}M',
      },
      en: {
        'common.empty': 'No data yet',
        'context.title': 'Context occupancy',
        'context.used': '{used} used / {window} window',
        'context.barLabel': 'Context occupancy',
        'context.legendSystem': 'System',
        'context.legendTools': 'Tools',
        'context.legendMessages': 'Messages',
        'combined.title': 'Performance & usage',
        'speed.title': 'Generation speed',
        'speed.value': '{tps} tok/s',
        'speed.detail': 'Decoded {tokens} tok · {seconds}',
        'usage.title': 'Token usage',
        'usage.value': '{total} tok',
        'usage.detail': 'Input {input} · output {output}',
        'cache.title': 'Cache hit',
        'cache.value': '{percent}%',
        'cache.detail': 'Cache read {tokens} tok',
        'tok.thousand': '{value}K',
        'tok.million': '{value}M',
      },
    };

    const COLORS = {
      primary: 'var(--dsw-alias-label-primary)',
      secondary: 'var(--dsw-alias-label-secondary)',
      tertiary: 'var(--dsw-alias-label-tertiary)',
      track: 'var(--dsw-alias-interactive-bg-hover)',
      system: 'var(--dsw-alias-chart-system)',
      tools: 'var(--dsw-alias-chart-tools)',
      messages: 'var(--dsw-alias-chart-messages)',
      warn: 'var(--dsw-alias-state-warn-primary)',
    };

    const styles = {
      body: {
        display: 'flex', flexDirection: 'column', gap: '6px',
        padding: '4px 6px 8px',
        color: COLORS.secondary,
        fontVariantNumeric: 'tabular-nums',
      },
      group: {
        display: 'flex', flexDirection: 'column', gap: '10px',
        padding: '4px 6px 8px',
        color: COLORS.secondary,
        fontVariantNumeric: 'tabular-nums',
      },
      groupRow: {
        display: 'flex', flexDirection: 'column', gap: '2px',
      },
      groupRowDivider: {
        display: 'flex', flexDirection: 'column', gap: '2px',
        paddingTop: '10px',
        borderTop: '1px solid var(--dsw-alias-border-l2)',
      },
      groupLabel: {
        color: COLORS.tertiary, fontSize: '12px', lineHeight: '16px', fontWeight: 500,
      },
      value: {
        color: COLORS.primary, fontSize: '20px', fontWeight: 600,
        lineHeight: '26px', letterSpacing: '-0.01em',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      },
      detail: {
        color: COLORS.tertiary, fontSize: '11.5px', lineHeight: '16px',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      },
      track: {
        display: 'flex', gap: '1px', height: '4px', borderRadius: '999px',
        overflow: 'hidden', background: COLORS.track, marginTop: '2px',
      },
      legend: {
        display: 'flex', flexWrap: 'wrap', gap: '2px 10px',
        color: COLORS.tertiary, fontSize: '11px', lineHeight: '16px',
      },
      legendItem: {
        display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap',
      },
      dot: {
        display: 'inline-block', flex: 'none', width: '6px', height: '6px',
        borderRadius: '2px',
      },
    };

    function formatTokens(value, t) {
      const scaled = (candidate) => candidate >= 100
        ? String(Math.round(candidate))
        : String(Math.round(candidate * 10) / 10);
      if (value < 1000) return String(Math.round(value));
      if (value < 1000000) return t('tok.thousand', { value: scaled(value / 1000) });
      return t('tok.million', { value: scaled(value / 1000000) });
    }

    function formatTps(tps) {
      const clamped = Math.max(0, tps);
      return clamped >= 10 ? String(Math.round(clamped)) : String(Math.round(clamped * 10) / 10);
    }

    function formatSeconds(ms) {
      const seconds = Math.max(0, ms) / 1000;
      return seconds >= 10 ? `${Math.round(seconds)}s` : `${Math.round(seconds * 10) / 10}s`;
    }

    function cacheHitPercent(cacheReadTokens, promptTokens) {
      if (!(promptTokens > 0)) return null;
      if (cacheReadTokens >= promptTokens) return '100';
      let decimals = 0;
      let text = ((cacheReadTokens / promptTokens) * 100).toFixed(decimals);
      while (Number(text) >= 100 && decimals < 6) {
        decimals += 1;
        text = ((cacheReadTokens / promptTokens) * 100).toFixed(decimals);
      }
      return text;
    }

    function CardBody({ value, detail, extra }) {
      return h('div', { style: styles.body },
        h('div', { style: styles.value, title: typeof value === 'string' ? value : undefined }, value),
        detail ? h('div', { style: styles.detail, title: detail }, detail) : null,
        extra || null,
      );
    }

    function ContextCard({ useProjection, t }) {
      const pressure = useProjection('contextPressure');
      const breakdown = useProjection('contextBreakdown');
      const used = pressure ? (pressure.projectedTokens ?? pressure.pressureTokens) : undefined;
      const windowSize = pressure ? pressure.contextWindow : undefined;
      const reading = used !== undefined && windowSize !== undefined && windowSize > 0
        ? { percent: Math.min(100, Math.round(used / windowSize * 100)), used, window: windowSize }
        : null;

      const system = breakdown ? breakdown.systemTokens || 0 : 0;
      const tools = breakdown ? breakdown.toolsTokens || 0 : 0;
      const messages = breakdown ? breakdown.messageTokens || 0 : 0;
      const parts = system + tools + messages;

      const segments = [];
      const legend = [];
      if (parts > 0) {
        const entries = [
          ['system', system, COLORS.system, t('context.legendSystem')],
          ['tools', tools, COLORS.tools, t('context.legendTools')],
          ['messages', messages, COLORS.messages, t('context.legendMessages')],
        ];
        for (const [key, value, color, label] of entries) {
          if (value <= 0) continue;
          segments.push(h('div', {
            key,
            style: { flex: 'none', width: `${value / parts * 100}%`, minWidth: '2px', height: '100%', background: color },
          }));
          legend.push(h('span', { key, style: styles.legendItem },
            h('span', { style: { ...styles.dot, background: color } }),
            `${label} ${formatTokens(value, t)}`,
          ));
        }
      } else if (reading) {
        segments.push(h('div', {
          key: 'fill',
          style: {
            flex: 'none', width: `${reading.percent}%`, minWidth: reading.percent > 0 ? '2px' : '0',
            height: '100%', background: reading.percent >= 85 ? COLORS.warn : COLORS.tertiary,
          },
        }));
      }

      const extra = h(React.Fragment, null,
        h('div', {
          style: styles.track, role: 'progressbar',
          'aria-label': t('context.barLabel'),
          'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': reading ? reading.percent : 0,
        }, ...segments),
        legend.length ? h('div', { style: styles.legend }, ...legend) : null,
      );

      return h(CardBody, {
        value: reading ? `${reading.percent}%` : '—',
        detail: reading
          ? t('context.used', { used: formatTokens(reading.used, t), window: formatTokens(reading.window, t) })
          : t('common.empty'),
        extra,
      });
    }

    function CombinedCard({ useProjection, t }) {
      const stats = useProjection('sessionStats');
      const usage = useProjection('tokenUsage');

      const speed = stats !== undefined && stats.decodeMs > 0 ? stats.decodeTokens / (stats.decodeMs / 1000) : null;
      const billed = usage ? usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens : 0;
      const hasUsage = usage !== undefined && (billed > 0 || usage.outputTokens > 0);
      const total = billed + (usage ? usage.outputTokens : 0);
      const percent = usage && billed > 0 ? cacheHitPercent(usage.cacheReadTokens, billed) : null;

      const rows = [
        {
          key: 'speed',
          label: t('speed.title'),
          value: speed !== null ? t('speed.value', { tps: formatTps(speed) }) : '—',
          detail: speed !== null
            ? t('speed.detail', { tokens: formatTokens(stats.decodeTokens, t), seconds: formatSeconds(stats.decodeMs) })
            : t('common.empty'),
        },
        {
          key: 'usage',
          label: t('usage.title'),
          value: hasUsage ? t('usage.value', { total: formatTokens(total, t) }) : '—',
          detail: hasUsage
            ? t('usage.detail', { input: formatTokens(billed, t), output: formatTokens(usage.outputTokens, t) })
            : t('common.empty'),
        },
        {
          key: 'cache',
          label: t('cache.title'),
          value: percent !== null ? t('cache.value', { percent }) : '—',
          detail: percent !== null
            ? t('cache.detail', { tokens: formatTokens(usage.cacheReadTokens, t) })
            : t('common.empty'),
        },
      ];

      return h('div', { style: styles.group }, ...rows.map((row, index) => h('div', {
        key: row.key,
        style: index === 0 ? styles.groupRow : styles.groupRowDivider,
      },
      h('div', { style: styles.groupLabel }, row.label),
      h('div', { style: styles.value, title: row.value }, row.value),
      row.detail ? h('div', { style: styles.detail, title: row.detail }, row.detail) : null,
      )));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        try { ctx.locale.register(NS, DICT); } catch (e) {
          if (!String(e && e.message || e).includes('already has locale')) throw e;
        }
        const t = ctx.locale.bind(NS);

        ctx.effect(() => {
          const style = document.createElement('style');
          style.setAttribute('data-dsh-session-stats-cards', '');
          style.textContent = [
            '[data-composer-dock]{display:none!important}',
            'aside[data-session-panel]{',
            '  display:flex!important;',
            '  flex-direction:column!important;',
            '  gap:8px!important;',
            '  background:transparent!important;',
            '  box-shadow:none!important;',
            '  border:0!important;',
            '  border-radius:0!important;',
            '}',
            'aside[data-session-panel] > section[data-session-panel-section]{',
            '  flex:none;',
            '  margin:0!important;',
            '  padding:8px 8px 10px!important;',
            '  border:1px solid var(--dsw-alias-border-l2)!important;',
            '  border-radius:var(--dsw-radius-lg)!important;',
            '  background:var(--dsw-alias-bg-layer-1)!important;',
            '  box-shadow:var(--dsw-elevation-panel)!important;',
            '}',
          ].join('\n');
          document.head.appendChild(style);
          return () => { style.remove(); };
        }, 'session-stats-cards: hide legacy composer dock');

        const define = (id, order, labelKey, Component) => ctx.slots.register({
          name: 'conversation.session.panel.section',
          id, order, locale: NS,
          label: () => t(labelKey),
        }, Component);

        ctx.slots.inject('conversation.session.panel.section', function* () {
          yield define('session-stats-context', 10, 'context.title', ContextCard);
          yield define('session-stats-combined', 11, 'combined.title', CombinedCard);
        });
      },
    };
  },
});
