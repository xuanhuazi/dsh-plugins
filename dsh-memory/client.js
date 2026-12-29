window.__ModuleLoader__.load({
  id: '@local/dsh-memory',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useCallback } = React;
    const NS = 'dsh-local-memory';
    const PANEL_ID = 'dsh-memory';
    const TYPES = ['user', 'feedback', 'project', 'reference'];
    const PAGE_SIZES = [10, 20, 50, 100];

    const DICT = {
      zh: {
        title: '记忆', navTitle: '记忆',
        subtitle: '管理长期指令与自动记忆主题。Markdown 是唯一真相源，索引会按主题自动生成。',
        enabled: '自动记忆', on: '已开启', off: '已关闭',
        refresh: '刷新', rebuild: '重建索引', config: '配置',
        saveConfig: '保存配置', cancel: '取消', close: '关闭',
        dataDir: '数据目录', copyDir: '复制路径', copied: '数据目录已复制', copyFailed: '复制失败，请手动复制：',
        scopeUser: '用户', scopeProject: '项目', scopeLocal: '本地',
        userScopeTitle: '用户记忆', projectScopeTitle: '项目记忆', localScopeTitle: '本地记忆',
        userDesc: '跨项目共享的偏好与规则', projectDesc: '按仓库共享，同一仓库的 worktree 共用',
        localDesc: '仅当前工作目录', projects: '项目', locals: '本地', topics: '主题',
        search: '搜索名称或摘要…', allTypes: '全部类型',
        typeUser: '用户偏好', typeFeedback: '反馈', typeProject: '项目事实', typeReference: '参考资料',
        newTopic: '新建主题', editTopicTitle: '编辑主题', newTopicTitle: '新建主题',
        edit: '编辑', create: '创建', delete: '删除', save: '保存', saving: '保存中…',
        colName: '名称', colType: '类型', colDescription: '摘要', colSize: '大小', colModified: '更新时间', colActions: '操作',
        topicTableLabel: '记忆主题表格', perPage: '每页', rowsUnit: '条', pageInfo: '第 {page} / {pages} 页',
        prevPage: '上一页', nextPage: '下一页', shownRange: '显示第 {from}–{to} 条，共 {n} 条',
        name: '名称', description: '摘要', content: '内容', type: '类型',
        nameHint: '小写字母、数字、下划线或连字符；创建后不可修改', descriptionHint: '一句话说明这条记忆什么时候有用',
        contentHint: '支持 Markdown，写清楚事实、原因与适用范围',
        emptyTitle: '还没有记忆主题', emptyDesc: '点击“新建主题”，记录一条会长期有用的信息。',
        noMatchTitle: '没有匹配的主题', noMatchDesc: '换个搜索词或类型筛选试试。',
        loading: '加载中…', noProjects: '还没有项目记忆', noLocals: '还没有本地记忆',
        instructions: '长期指令', instructionsDescUser: '用户与本地指令保存在 INSTRUCTIONS.md，会常驻注入系统提示。',
        instructionsDescProject: '项目规则由 DSH 内置的 AGENTS.md / CLAUDE.md 加载，这里只读展示。',
        readonly: '只读', readonlyBuiltin: '只读 · 由 DSH 内置加载', notCreated: '尚未创建', instructionEmpty: '暂无长期指令',
        indexBudget: '索引预算', topicCount: '主题', bytes: '字节', lines: '行', truncated: '已超出预算并被截断',
        warnings: '提示', more: '展开全部', collapse: '收起', configTitle: '运行时配置',
        indexBudgetLines: '索引行数上限', indexBudgetBytes: '索引字节上限', indexWarnRatio: '告警比例（0-1）',
        instructionBudgetBytes: '长期指令字节上限', maxTopicBytes: '单主题字节上限', searchResultLimit: '搜索结果上限',
        autoMemoryHint: '关闭后不再注入自动记忆索引和记忆工具，长期指令与管理页面仍可用。',
        configSaved: '配置已保存', topicSaved: '主题已保存', topicDeleted: '主题已移到回收站', instructionSaved: '长期指令已保存',
        indexRebuilt: '索引已重建', deleteConfirmPre: '删除记忆主题 “', deleteConfirmPost: '”？会移入回收站。',
        totalScope: '共 {n} 条主题', shown: '显示 {n} / {m}', scopeCount: '作用域',
      },
      en: {
        title: 'Memory', navTitle: 'Memory',
        subtitle: 'Manage long-lived instructions and auto-memory topics. Markdown is the source of truth; the index is rebuilt from topics.',
        enabled: 'Auto memory', on: 'On', off: 'Off',
        refresh: 'Refresh', rebuild: 'Rebuild index', config: 'Settings',
        saveConfig: 'Save settings', cancel: 'Cancel', close: 'Close',
        dataDir: 'Data directory', copyDir: 'Copy path', copied: 'Data directory copied', copyFailed: 'Copy failed, please copy manually: ',
        scopeUser: 'User', scopeProject: 'Project', scopeLocal: 'Local',
        userScopeTitle: 'User memory', projectScopeTitle: 'Project memory', localScopeTitle: 'Local memory',
        userDesc: 'Preferences and rules shared across projects', projectDesc: 'Shared per repository, across worktrees',
        localDesc: 'Only for the current working directory', projects: 'Projects', locals: 'Local', topics: 'Topics',
        search: 'Search name or summary…', allTypes: 'All types',
        typeUser: 'User preference', typeFeedback: 'Feedback', typeProject: 'Project fact', typeReference: 'Reference',
        newTopic: 'New topic', editTopicTitle: 'Edit topic', newTopicTitle: 'New topic',
        edit: 'Edit', create: 'Create', delete: 'Delete', save: 'Save', saving: 'Saving…',
        colName: 'Name', colType: 'Type', colDescription: 'Summary', colSize: 'Size', colModified: 'Last modified', colActions: 'Actions',
        topicTableLabel: 'Memory topics table', perPage: 'Rows per page', rowsUnit: 'rows', pageInfo: 'Page {page} / {pages}',
        prevPage: 'Previous', nextPage: 'Next', shownRange: 'Showing {from}–{to} of {n}', shown: '{n} of {m}',
        name: 'Name', description: 'Summary', content: 'Content', type: 'Type',
        nameHint: 'Lowercase letters, digits, underscores or hyphens; cannot change after creation', descriptionHint: 'One sentence describing when this memory is useful',
        contentHint: 'Markdown supported. State the fact, the why and the scope',
        emptyTitle: 'No memory topics yet', emptyDesc: 'Click “New topic” to record something useful for the long term.',
        noMatchTitle: 'No matching topics', noMatchDesc: 'Try another search term or type filter.',
        loading: 'Loading…', noProjects: 'No project memories yet', noLocals: 'No local memories yet',
        instructions: 'Instructions', instructionsDescUser: 'User and local instructions live in INSTRUCTIONS.md and are always injected into the system prompt.',
        instructionsDescProject: 'Project rules are loaded by DSH from AGENTS.md / CLAUDE.md and shown read-only here.',
        readonly: 'Read-only', readonlyBuiltin: 'Read-only · loaded by DSH', notCreated: 'Not created', instructionEmpty: 'No instructions yet',
        indexBudget: 'Index budget', topicCount: 'Topics', bytes: 'bytes', lines: 'lines', truncated: 'Over budget and truncated',
        warnings: 'Notices', more: 'Show all', collapse: 'Collapse', configTitle: 'Runtime settings',
        indexBudgetLines: 'Index line limit', indexBudgetBytes: 'Index byte limit', indexWarnRatio: 'Warning ratio (0-1)',
        instructionBudgetBytes: 'Instruction byte limit', maxTopicBytes: 'Max topic bytes', searchResultLimit: 'Search result limit',
        autoMemoryHint: 'When off, the auto-memory index and memory tools are not injected; instructions and this page remain available.',
        configSaved: 'Settings saved', topicSaved: 'Topic saved', topicDeleted: 'Topic moved to trash', instructionSaved: 'Instructions saved',
        indexRebuilt: 'Index rebuilt', deleteConfirmPre: 'Delete memory topic “', deleteConfirmPost: '”? It will be moved to trash.',
        totalScope: '{n} topics', shown: '{n} of {m}', scopeCount: 'Scopes',
      },
    };

    const STYLE = `
.dshmem-page{height:100%;min-height:0;width:100%;overflow:auto;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2328);font-family:inherit;box-sizing:border-box}
.dshmem-page *{box-sizing:border-box}
.dshmem-shell{width:100%;max-width:1200px;margin:0 auto;padding:32px clamp(20px,4vw,44px) 56px}
.dshmem-top{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;flex-wrap:wrap;margin-bottom:14px}
.dshmem-title-row{display:flex;align-items:center;gap:10px}
.dshmem-title-icon{width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2,#eef1f4);color:var(--dsw-alias-brand-primary,#2563eb);flex:none}
.dshmem-title{font-size:24px;line-height:32px;font-weight:600;margin:0;letter-spacing:-.01em}
.dshmem-subtitle{margin:6px 0 0;color:var(--dsw-alias-label-secondary,#57606a);font-size:12.5px;line-height:19px;max-width:640px}
.dshmem-top-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;padding-top:2px}
.dshmem-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--dsw-alias-border-l2,#d0d7de);background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2328);border-radius:8px;padding:6px 12px;font:inherit;font-size:12.5px;line-height:18px;cursor:pointer;transition:background .15s,border-color .15s,color .15s;white-space:nowrap}
.dshmem-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.dshmem-btn:disabled{opacity:.5;cursor:default}
.dshmem-btn.is-pressed{background:var(--dsw-alias-interactive-bg-active,rgba(37,99,235,.09));border-color:var(--dsw-alias-brand-primary,#2563eb);color:var(--dsw-alias-brand-primary,#2563eb)}
.dshmem-btn-primary{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#2563eb));border-color:transparent;color:#fff}
.dshmem-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary,#2563eb))}
.dshmem-btn-danger{color:var(--dsw-alias-state-error-primary,#cf222e)}
.dshmem-btn-danger:hover:not(:disabled){background:rgba(207,34,46,.08);border-color:rgba(207,34,46,.3)}
.dshmem-btn-ghost{border-color:transparent;background:transparent}
.dshmem-btn-sm{padding:4px 9px;font-size:12px;border-radius:7px}
.dshmem-link-btn{border:none;background:none;padding:0;margin-left:6px;color:inherit;font:inherit;text-decoration:underline;cursor:pointer}
.dshmem-switch{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--dsw-alias-border-l2,#d0d7de);background:var(--dsw-alias-bg-base,#fff);border-radius:8px;padding:5px 10px 5px 7px;cursor:pointer;color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12.5px;line-height:18px}
.dshmem-switch:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.dshmem-switch:disabled{opacity:.5;cursor:default}
.dshmem-switch-track{width:28px;height:16px;border-radius:999px;background:var(--dsw-alias-border-l3,#8c959f);position:relative;transition:background .15s;flex:none}
.dshmem-switch-thumb{position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#fff;transition:transform .15s;box-shadow:0 1px 2px rgba(0,0,0,.18)}
.dshmem-switch.is-on .dshmem-switch-track{background:var(--dsw-alias-brand-primary,#2563eb)}
.dshmem-switch.is-on .dshmem-switch-thumb{transform:translateX(12px)}
.dshmem-switch-state{color:var(--dsw-alias-label-tertiary,#6e7781);font-size:11.5px}
.dshmem-databar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#6e7781);margin:0 0 18px}
.dshmem-databar code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;color:var(--dsw-alias-label-secondary,#57606a);background:var(--dsw-alias-bg-layer-1,#f6f8fa);border:1px solid var(--dsw-alias-border-l1,#eaeef2);border-radius:6px;padding:3px 8px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshmem-alert{border-radius:10px;padding:10px 12px;font-size:12px;line-height:18px;margin-bottom:14px;border:1px solid;display:flex;gap:8px;align-items:flex-start;overflow-wrap:anywhere}
.dshmem-alert-error{color:var(--dsw-alias-state-error-primary,#cf222e);background:rgba(207,34,46,.06);border-color:rgba(207,34,46,.25)}
.dshmem-alert-warn{color:var(--dsw-alias-state-warn-primary,#9a6700);background:rgba(154,103,0,.07);border-color:rgba(154,103,0,.25)}
.dshmem-alert-info{color:var(--dsw-alias-label-secondary,#57606a);background:var(--dsw-alias-bg-layer-1,#f6f8fa);border-color:var(--dsw-alias-border-l1,#eaeef2)}
.dshmem-alert-icon{flex:none;font-weight:700;margin-top:0}
.dshmem-layout{display:grid;grid-template-columns:256px minmax(0,1fr);gap:22px;align-items:start}
.dshmem-nav{display:flex;flex-direction:column;gap:14px;min-width:0;position:sticky;top:0}
.dshmem-nav-group{display:flex;flex-direction:column;gap:2px;min-width:0}
.dshmem-nav-label{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary,#6e7781);font-size:11px;font-weight:600;letter-spacing:.07em;padding:0 8px 6px}
.dshmem-nav-count{font-weight:500;letter-spacing:0;color:var(--dsw-alias-label-tertiary,#6e7781);font-size:10.5px}
.dshmem-nav-list{display:flex;flex-direction:column;gap:2px;min-width:0}
.dshmem-nav-list-projects{max-height:320px;overflow:auto;padding-right:2px}
.dshmem-nav-item{display:flex;align-items:center;gap:9px;width:100%;text-align:left;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);border-radius:8px;padding:7px 8px;cursor:pointer;font:inherit;min-width:0;transition:background .12s,color .12s}
.dshmem-nav-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,#1f2328)}
.dshmem-nav-item.is-active{background:var(--dsw-alias-interactive-bg-active,rgba(37,99,235,.09));color:var(--dsw-alias-brand-primary,#2563eb)}
.dshmem-nav-item-icon{flex:none;width:16px;height:16px;display:flex;align-items:center;justify-content:center;opacity:.9}
.dshmem-nav-item-text{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.dshmem-nav-item-name{font-size:12.5px;line-height:17px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshmem-nav-item-path{font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#6e7781);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.dshmem-nav-badge{flex:none;font-size:10.5px;min-width:18px;text-align:center;color:var(--dsw-alias-label-tertiary,#6e7781);background:var(--dsw-alias-bg-layer-2,#eef1f4);border-radius:999px;padding:1px 6px;font-variant-numeric:tabular-nums}
.dshmem-nav-item.is-active .dshmem-nav-badge{color:var(--dsw-alias-brand-primary,#2563eb);background:rgba(37,99,235,.10)}
.dshmem-nav-empty{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#6e7781);padding:4px 8px 8px;line-height:17px}
.dshmem-content{min-width:0;display:flex;flex-direction:column;gap:14px}
.dshmem-card{background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-layer-1,#fff));border:1px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2,#d0d7de));border-radius:12px;padding:18px 18px 16px;min-width:0}
.dshmem-scope-card{display:flex;flex-direction:column;gap:14px}
.dshmem-scope-top{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start}
.dshmem-kicker{display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary,#6e7781);font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;margin-bottom:5px}
.dshmem-scope-title{font-size:18px;line-height:24px;font-weight:600;margin:0;overflow-wrap:anywhere}
.dshmem-scope-path{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary,#6e7781);font-size:11.5px;line-height:16px;margin-top:5px;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.dshmem-metrics{display:flex;gap:18px;flex-wrap:wrap}
.dshmem-metric{display:flex;flex-direction:column;gap:1px;min-width:52px}
.dshmem-metric-value{font-size:17px;line-height:22px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328);font-variant-numeric:tabular-nums}
.dshmem-metric-label{font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#6e7781);white-space:nowrap}
.dshmem-budget{display:flex;flex-direction:column;gap:5px}
.dshmem-budget-track{height:4px;border-radius:999px;background:var(--dsw-alias-border-l1,#eaeef2);overflow:hidden}
.dshmem-budget-fill{height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary,#2563eb);transition:width .2s}
.dshmem-budget-fill.is-warn{background:var(--dsw-alias-state-warn-primary,#bf8700)}
.dshmem-budget-meta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:var(--dsw-alias-label-tertiary,#6e7781);font-size:10.5px;line-height:15px}
.dshmem-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.dshmem-card-title{display:flex;align-items:center;gap:7px;font-size:14px;line-height:20px;font-weight:600;margin:0}
.dshmem-card-desc{margin:3px 0 0;color:var(--dsw-alias-label-tertiary,#6e7781);font-size:11.5px;line-height:17px}
.dshmem-count-pill{font-size:10.5px;font-weight:500;color:var(--dsw-alias-label-tertiary,#6e7781);background:var(--dsw-alias-bg-layer-2,#eef1f4);border-radius:999px;padding:1px 7px;font-variant-numeric:tabular-nums}
.dshmem-instr{display:flex;flex-direction:column;gap:8px;padding:12px 0 0;border-top:1px solid var(--dsw-alias-border-l1,#eaeef2)}
.dshmem-instr:first-of-type{border-top:none;padding-top:0}
.dshmem-instr-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dshmem-chip{display:inline-flex;align-items:center;gap:4px;font-size:11px;line-height:16px;border:1px solid var(--dsw-alias-border-l2,#d0d7de);border-radius:6px;padding:2px 7px;color:var(--dsw-alias-label-secondary,#57606a);background:var(--dsw-alias-bg-base,#fff);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.dshmem-muted{color:var(--dsw-alias-label-tertiary,#6e7781);font-size:11.5px;line-height:17px}
.dshmem-instr pre{margin:0;background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l1,#eaeef2);border-radius:8px;padding:10px 12px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11.5px;line-height:18px;color:var(--dsw-alias-label-secondary,#57606a);white-space:pre-wrap;overflow-wrap:anywhere;max-height:150px;overflow:auto}
.dshmem-toolbar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.dshmem-search{position:relative;flex:1 1 200px;min-width:0}
.dshmem-search svg{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--dsw-alias-label-tertiary,#6e7781);pointer-events:none}
.dshmem-input,.dshmem-select,.dshmem-textarea{width:100%;border:1px solid var(--dsw-alias-border-l2,#d0d7de);border-radius:8px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2328);font:inherit;font-size:12.5px;line-height:18px;padding:7px 10px;outline:none;transition:border-color .15s,box-shadow .15s}
.dshmem-input:focus,.dshmem-select:focus,.dshmem-textarea:focus{border-color:var(--dsw-alias-brand-primary,#2563eb);box-shadow:0 0 0 3px rgba(37,99,235,.12)}
.dshmem-search .dshmem-input{padding-left:32px}
.dshmem-select{width:auto;min-width:112px;cursor:pointer}
.dshmem-textarea{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;line-height:18px;resize:vertical;min-height:150px}
.dshmem-table-wrap{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1,#eaeef2);border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-base,#fff);min-width:0}
.dshmem-table-scroll{max-height:clamp(260px,48vh,560px);overflow-y:auto;overflow-x:auto;overscroll-behavior:contain}
.dshmem-table{width:100%;min-width:760px;border-collapse:separate;border-spacing:0;table-layout:fixed;font-size:12px}
.dshmem-table thead th{position:sticky;top:0;z-index:1;background:var(--dsw-alias-bg-layer-1,#f6f8fa);color:var(--dsw-alias-label-tertiary,#6e7781);font-size:11px;line-height:16px;font-weight:600;text-align:left;padding:9px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,#eaeef2);white-space:nowrap}
.dshmem-table tbody td{padding:10px;border-bottom:1px solid var(--dsw-alias-border-l1,#eaeef2);vertical-align:middle;min-width:0;overflow:hidden;color:var(--dsw-alias-label-secondary,#57606a);line-height:18px}
.dshmem-table tbody tr:last-child td{border-bottom:none}
.dshmem-table tbody tr:hover td{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.06))}
.dshmem-cell-name{font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)!important}
.dshmem-cell-name-inner{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.dshmem-cell-desc{overflow:hidden}
.dshmem-topic-desc{margin:0;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:18px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.dshmem-cell-size{text-align:right!important;font-variant-numeric:tabular-nums}
.dshmem-cell-time{white-space:nowrap;font-variant-numeric:tabular-nums}
.dshmem-cell-actions{white-space:nowrap}
.dshmem-topic-actions{display:flex;gap:5px;align-items:center;justify-content:flex-end}
.dshmem-table-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1,#eaeef2);background:var(--dsw-alias-bg-layer-1,#f6f8fa)}
.dshmem-table-summary{font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-tertiary,#6e7781);font-variant-numeric:tabular-nums}
.dshmem-pager{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dshmem-pager-size{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#6e7781);white-space:nowrap}
.dshmem-select-sm{font-size:11.5px;padding:4px 8px;min-width:72px;border-radius:7px}
.dshmem-page-info{font-size:11.5px;line-height:18px;color:var(--dsw-alias-label-secondary,#57606a);min-width:78px;text-align:center;font-variant-numeric:tabular-nums}
.dshmem-type{flex:none;display:inline-flex;align-items:center;border-radius:999px;padding:1px 7px;font-size:10.5px;line-height:16px;font-weight:500;border:1px solid transparent;white-space:nowrap}
.dshmem-type-user{color:#2563eb;background:rgba(37,99,235,.08);border-color:rgba(37,99,235,.18)}
.dshmem-type-feedback{color:#9a6700;background:rgba(154,103,0,.08);border-color:rgba(154,103,0,.18)}
.dshmem-type-project{color:#1a7f37;background:rgba(26,127,55,.08);border-color:rgba(26,127,55,.18)}
.dshmem-type-reference{color:#8250df;background:rgba(130,80,223,.08);border-color:rgba(130,80,223,.18)}
.dshmem-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:36px 16px 38px;text-align:center;color:var(--dsw-alias-label-tertiary,#6e7781)}
.dshmem-empty-icon{width:38px;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2,#eef1f4);color:var(--dsw-alias-label-tertiary,#6e7781);margin-bottom:2px}
.dshmem-empty-title{font-size:12.5px;font-weight:500;color:var(--dsw-alias-label-secondary,#57606a);margin:0}
.dshmem-empty-desc{font-size:11.5px;line-height:17px;margin:0;max-width:340px}
.dshmem-spinner{width:18px;height:18px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2,#d0d7de);border-top-color:var(--dsw-alias-brand-primary,#2563eb);animation:dshmem-spin .8s linear infinite}
@keyframes dshmem-spin{to{transform:rotate(360deg)}}
.dshmem-config-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:14px}
.dshmem-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.dshmem-label{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#57606a);font-weight:500}
.dshmem-hint{font-size:10.5px;line-height:15px;color:var(--dsw-alias-label-tertiary,#6e7781)}
.dshmem-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.dshmem-modal-backdrop{position:fixed;inset:0;background:rgba(15,23,42,.32);z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;backdrop-filter:blur(2px)}
.dshmem-modal{width:min(640px,100%);max-height:min(760px,calc(100vh - 48px));display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l2,#d0d7de);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.22);overflow:hidden}
.dshmem-modal-head{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid var(--dsw-alias-border-l1,#eaeef2)}
.dshmem-modal-title{font-size:15px;font-weight:600;margin:0}
.dshmem-icon-btn{width:26px;height:26px;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#6e7781);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-size:18px;line-height:1}
.dshmem-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08));color:var(--dsw-alias-label-primary,#1f2328)}
.dshmem-modal-body{padding:18px 20px;overflow:auto;display:flex;flex-direction:column;gap:14px}
.dshmem-modal-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 20px;border-top:1px solid var(--dsw-alias-border-l1,#eaeef2);background:var(--dsw-alias-bg-layer-1,#f6f8fa)}
@media (max-width:860px){.dshmem-layout{grid-template-columns:minmax(0,1fr)}.dshmem-nav{position:static}.dshmem-nav-list-projects{max-height:180px}.dshmem-metrics{gap:14px}}
`;

    function interpolate(text, vars) {
      let out = text;
      for (const [k, v] of Object.entries(vars || {})) out = out.split('{' + k + '}').join(String(v));
      return out;
    }

    function makeT(locale) {
      const short = String(locale || 'zh').toLowerCase().startsWith('en') ? 'en' : 'zh';
      return (key, vars) => {
        const raw = (DICT[short] && DICT[short][key]) || DICT.zh[key] || key;
        return interpolate(raw, vars);
      };
    }

    async function callRpc(ctx, action, payload) {
      const res = await ctx.connection.rpc.call('/dsh-memory', action, payload || {});
      if (!res || res.ok !== true) throw new Error((res && res.error && res.error.message) || 'memory request failed');
      return res.value;
    }

    function parseSelection(value) {
      const parts = String(value || 'user').split(':');
      if (parts[0] === 'project' || parts[0] === 'local') return { scope: parts[0], targetKey: parts[1] };
      return { scope: 'user', targetKey: undefined };
    }

    function selectionOf(info) {
      return info.scope === 'user' ? 'user' : info.scope + ':' + info.key;
    }

    function basename(p) {
      const s = String(p || '').replace(/[\\/]+$/, '');
      const parts = s.split(/[\\/]/);
      return parts[parts.length - 1] || s;
    }

    function scopeDisplayName(info, t) {
      if (info.scope === 'user') return t('userScopeTitle');
      if (info.scope === 'project') return basename(info.displayPath || info.sourcePath || info.key);
      return basename(info.displayPath || info.sourcePath || info.key);
    }

    function scopePathLabel(info) {
      if (info.scope === 'user') return info.displayPath || '跨项目共享';
      return info.displayPath || info.sourcePath || info.dir || info.key;
    }

    function typeLabel(t, type) {
      if (type === 'user') return t('typeUser');
      if (type === 'feedback') return t('typeFeedback');
      if (type === 'project') return t('typeProject');
      if (type === 'reference') return t('typeReference');
      return type;
    }

    function formatTime(value) {
      if (!value) return '';
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return '';
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function BookIcon({ size = 24 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M12 6.5C10.3 5.2 8.2 4.6 5.5 4.8v13.4c2.7-.2 4.8.4 6.5 1.7 1.7-1.3 3.8-1.9 6.5-1.7V4.8c-2.7-.2-4.8.4-6.5 1.7Z' }),
        h('path', { d: 'M12 6.5v13.4' }));
    }

    function UserIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('circle', { cx: '12', cy: '8', r: '4' }),
        h('path', { d: 'M4.5 20c.7-3.6 3.7-6 7.5-6s6.8 2.4 7.5 6' }));
    }

    function FolderIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z' }));
    }

    function MonitorIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('rect', { x: '3.5', y: '5', width: '17', height: '11', rx: '2' }),
        h('path', { d: 'M9 19h6M12 16v3' }));
    }

    function SearchIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('circle', { cx: '11', cy: '11', r: '6.5' }),
        h('path', { d: 'm16 16 4.2 4.2' }));
    }

    function ScopeGlyph({ scope, size = 16 }) {
      if (scope === 'user') return h(UserIcon, { size });
      if (scope === 'project') return h(FolderIcon, { size });
      return h(MonitorIcon, { size });
    }

    function ensureStyle() {
      const id = 'dsh-memory-page-css';
      const existing = document.getElementById(id);
      if (existing) {
        if (existing.textContent !== STYLE) existing.textContent = STYLE;
        return;
      }
      const style = document.createElement('style');
      style.id = id;
      style.setAttribute('data-dsh-memory', '');
      style.textContent = STYLE;
      document.head.appendChild(style);
    }

    function MemoryWorkspace({ ctx, t, sessionId }) {
      const [catalog, setCatalog] = useState(null);
      const [selected, setSelected] = useState('user');
      const [data, setData] = useState(null);
      const [loadingList, setLoadingList] = useState(false);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState('');
      const [notice, setNotice] = useState('');
      const [query, setQuery] = useState('');
      const [typeFilter, setTypeFilter] = useState('');
      const [editor, setEditor] = useState(null);
      const [instrEdit, setInstrEdit] = useState(null);
      const [showConfig, setShowConfig] = useState(false);
      const [cfg, setCfg] = useState(null);
      const [warningsOpen, setWarningsOpen] = useState(false);
      const [page, setPage] = useState(1);
      const [pageSize, setPageSize] = useState(20);

      const sessionPayload = sessionId ? { sessionId } : {};

      const fetchCatalog = useCallback(async () => {
        const c = await callRpc(ctx, 'catalog', sessionPayload);
        setCatalog(c);
        setSelected(prev => {
          if (prev === 'user') return prev;
          return Array.isArray(c.scopes) && c.scopes.some(s => selectionOf(s) === prev) ? prev : 'user';
        });
        return c;
      }, [ctx, sessionId]);

      useEffect(() => {
        let alive = true;
        (async () => {
          try {
            const c = await callRpc(ctx, 'catalog', sessionPayload);
            if (!alive) return;
            setCatalog(c);
            if (sessionId && c.current && c.current.projectKey) setSelected('project:' + c.current.projectKey);
            else setSelected('user');
          } catch (e) {
            if (alive) setError(String((e && e.message) || e));
          }
        })();
        return () => { alive = false; };
      }, [ctx, sessionId]);

      const selection = useMemo(() => parseSelection(selected), [selected]);

      useEffect(() => {
        if (!catalog) return;
        let alive = true;
        setData(null);
        setInstrEdit(null);
        setLoadingList(true);
        (async () => {
          try {
            const payload = { scope: selection.scope, ...sessionPayload };
            if (selection.targetKey) payload.targetKey = selection.targetKey;
            const d = await callRpc(ctx, 'list', payload);
            if (!alive) return;
            setData(d);
            setError('');
          } catch (e) {
            if (alive) { setData(null); setError(String((e && e.message) || e)); }
          } finally {
            if (alive) setLoadingList(false);
          }
        })();
        return () => { alive = false; };
      }, [catalog, selected, ctx, sessionId]);

      const selectedInfo = useMemo(() => {
        if (!catalog || !Array.isArray(catalog.scopes)) return null;
        return catalog.scopes.find(s => selectionOf(s) === selected) || null;
      }, [catalog, selected]);

      const run = useCallback(async (fn, success) => {
        setBusy(true);
        setError('');
        try {
          const result = await fn();
          if (success) setNotice(success);
          return result;
        } catch (e) {
          setError(String((e && e.message) || e));
          return undefined;
        } finally {
          setBusy(false);
        }
      }, []);

      const refreshAll = useCallback(async () => {
        setNotice('');
        await run(async () => {
          await fetchCatalog();
          if (selection.scope !== 'user' || !catalog) return;
          const payload = { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload };
          const d = await callRpc(ctx, 'list', payload);
          setData(d);
        });
      }, [run, fetchCatalog, selection, catalog, ctx, sessionId]);

      const selectScope = (id) => {
        if (id === selected) return;
        setNotice('');
        setShowConfig(false);
        setCfg(null);
        setEditor(null);
        setInstrEdit(null);
        setQuery('');
        setTypeFilter('');
        setWarningsOpen(false);
        setSelected(id);
      };

      const toggleAuto = () => {
        if (!catalog) return;
        run(async () => {
          await callRpc(ctx, 'setAutoMemory', { enabled: !catalog.autoMemoryEnabled });
          await fetchCatalog();
        });
      };

      const rebuild = () => {
        run(async () => {
          const payload = { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload };
          await callRpc(ctx, 'rebuildIndex', payload);
          const c = await fetchCatalog();
          const dPayload = { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload };
          setData(await callRpc(ctx, 'list', dPayload));
        }, t('indexRebuilt'));
      };

      const toggleConfig = () => {
        if (!showConfig && catalog) setCfg({ ...catalog.config });
        setShowConfig(v => !v);
      };

      const saveConfig = () => {
        run(async () => {
          if (!cfg) return;
          const numeric = ['indexBudgetLines', 'indexBudgetBytes', 'indexWarnRatio', 'instructionBudgetBytes', 'maxTopicBytes', 'searchResultLimit'];
          const patch = {};
          for (const key of numeric) {
            const value = Number(cfg[key]);
            if (!Number.isFinite(value)) throw new Error(t(key) + ' 必须是数字');
            patch[key] = value;
          }
          await callRpc(ctx, 'updateConfig', { patch });
          setShowConfig(false);
          setCfg(null);
          await fetchCatalog();
        }, t('configSaved'));
      };

      const copyDir = async () => {
        const text = catalog && catalog.dataDir;
        if (!text) return;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
          else {
            const ta = document.createElement('textarea');
            ta.value = text; document.body.appendChild(ta); ta.select();
            document.execCommand('copy'); ta.remove();
          }
          setNotice(t('copied'));
        } catch {
          setError(t('copyFailed') + text);
        }
      };

      const openNew = () => {
        if (!selectedInfo) return;
        setNotice('');
        setEditor({ isNew: true, name: '', type: selection.scope === 'project' ? 'project' : 'user', description: '', content: '' });
      };

      const openEdit = (name) => {
        run(async () => {
          const payload = { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload, name };
          const r = await callRpc(ctx, 'read', payload);
          setEditor({ isNew: false, name: r.meta.name, type: r.meta.type, description: r.meta.description, content: r.content });
        });
      };

      const saveTopic = () => {
        if (!editor) return;
        run(async () => {
          const payload = {
            scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload,
            topic: { name: editor.name, type: editor.type, description: editor.description, content: editor.content, ...(editor.isNew ? { create: true } : {}) },
          };
          await callRpc(ctx, 'save', payload);
          setEditor(null);
          const c = await fetchCatalog();
          const d = await callRpc(ctx, 'list', { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload });
          setData(d);
        }, t('topicSaved'));
      };

      const deleteTopic = (name) => {
        if (!window.confirm(t('deleteConfirmPre') + name + t('deleteConfirmPost'))) return;
        run(async () => {
          const payload = { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload, name };
          await callRpc(ctx, 'delete', payload);
          const c = await fetchCatalog();
          const d = await callRpc(ctx, 'list', { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload });
          setData(d);
        }, t('topicDeleted'));
      };

      const saveInstruction = (name) => {
        if (!instrEdit) return;
        run(async () => {
          const payload = { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload, name: instrEdit.name, content: instrEdit.content };
          await callRpc(ctx, 'writeInstruction', payload);
          setInstrEdit(null);
          await fetchCatalog();
          const d = await callRpc(ctx, 'list', { scope: selection.scope, ...(selection.targetKey ? { targetKey: selection.targetKey } : {}), ...sessionPayload });
          setData(d);
        }, t('instructionSaved'));
      };

      const topics = (data && Array.isArray(data.topics)) ? data.topics : [];
      const q = query.trim().toLowerCase();
      const visibleTopics = topics.filter(tp => {
        if (typeFilter && tp.type !== typeFilter) return false;
        if (!q) return true;
        return String(tp.name || '').toLowerCase().includes(q) || String(tp.description || '').toLowerCase().includes(q);
      });
      const totalPages = Math.max(1, Math.ceil(visibleTopics.length / pageSize));
      const currentPage = Math.min(Math.max(1, page), totalPages);
      const pageTopics = visibleTopics.slice((currentPage - 1) * pageSize, currentPage * pageSize);
      const rangeFrom = visibleTopics.length ? (currentPage - 1) * pageSize + 1 : 0;
      const rangeTo = Math.min(visibleTopics.length, currentPage * pageSize);

      useEffect(() => { setPage(1); }, [query, typeFilter, selected, pageSize]);
      useEffect(() => { if (page !== currentPage) setPage(currentPage); }, [page, currentPage]);

      if (!catalog) {
        return h('div', { className: 'dshmem-page' },
          h('div', { className: 'dshmem-shell' },
            error ? h('div', { className: 'dshmem-alert dshmem-alert-error', role: 'alert' }, h('span', { className: 'dshmem-alert-icon' }, '!'), h('span', null, error)) : null,
            h('div', { className: 'dshmem-empty' }, h('div', { className: 'dshmem-spinner' }), h('div', { className: 'dshmem-empty-desc' }, t('loading')))));
      }

      const scopes = Array.isArray(catalog.scopes) ? catalog.scopes : [];
      const userScope = scopes.find(s => s.scope === 'user');
      const projectScopes = scopes.filter(s => s.scope === 'project');
      const localScopes = scopes.filter(s => s.scope === 'local');

      const cfgObj = catalog.config || {};
      const stats = (data && data.indexStats) || (selectedInfo && selectedInfo.indexStats) || {};
      const lines = Number(stats.lines) || 0;
      const bytes = Number(stats.bytes) || 0;
      const lineLimit = Math.max(1, Number(cfgObj.indexBudgetLines) || 200);
      const byteLimit = Math.max(1, Number(cfgObj.indexBudgetBytes) || 25600);
      const ratio = Math.max(lines / lineLimit, bytes / byteLimit);
      const percent = Math.min(100, Math.round(ratio * 100));
      const warnRatio = Number.isFinite(Number(cfgObj.indexWarnRatio)) ? Number(cfgObj.indexWarnRatio) : 0.8;
      const budgetWarn = ratio >= warnRatio || !!stats.truncated;

      const warnings = data ? (Array.isArray(data.warnings) ? data.warnings.slice() : []) : [];
      if (catalog && Array.isArray(catalog.warnings)) {
        for (const w of catalog.warnings) if (!warnings.includes(w)) warnings.push(w);
      }
      const visibleWarnings = warningsOpen ? warnings : warnings.slice(0, 3);

      const titleText = selectedInfo ? scopeDisplayName(selectedInfo, t) : t('title');
      const kickerText = selectedInfo ? (selectedInfo.scope === 'user' ? t('scopeUser') : selectedInfo.scope === 'project' ? t('projectScopeTitle') : t('localScopeTitle')) : '';
      const pathText = selectedInfo ? (selectedInfo.scope === 'user' ? t('userDesc') : scopePathLabel(selectedInfo)) : '';

      const instructions = (data && Array.isArray(data.instructionFiles)) ? data.instructionFiles : [];
      const instructionDesc = selection.scope === 'project' ? t('instructionsDescProject') : t('instructionsDescUser');

      const selectBtn = (id, label, scopeObj, iconKind, desc) => {
        const active = selected === id;
        const iconChild = iconKind === 'user' ? h(UserIcon, { size: 16 }) : iconKind === 'project' ? h(FolderIcon, { size: 16 }) : h(MonitorIcon, { size: 16 });
        return h('button', { key: id, type: 'button', className: 'dshmem-nav-item' + (active ? ' is-active' : ''), title: desc || label, onClick: () => selectScope(id) },
          h('span', { className: 'dshmem-nav-item-icon' }, iconChild),
          h('span', { className: 'dshmem-nav-item-text' },
            h('span', { className: 'dshmem-nav-item-name' }, label),
            h('span', { className: 'dshmem-nav-item-path' }, desc)),
          scopeObj ? h('span', { className: 'dshmem-nav-badge' }, Number(scopeObj.topicsCount) || 0) : null);
      };

      const modal = editor ? h('div', { className: 'dshmem-modal-backdrop', onMouseDown: (e) => { if (e.target === e.currentTarget && !busy) setEditor(null); } },
        h('div', { className: 'dshmem-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': editor.isNew ? t('newTopicTitle') : t('editTopicTitle'), onMouseDown: (e) => e.stopPropagation() },
          h('div', { className: 'dshmem-modal-head' },
            h('h3', { className: 'dshmem-modal-title' }, editor.isNew ? t('newTopicTitle') : t('editTopicTitle')),
            h('button', { type: 'button', className: 'dshmem-icon-btn', 'aria-label': t('close'), disabled: busy, onClick: () => setEditor(null) }, '×')),
          h('div', { className: 'dshmem-modal-body' },
            h('label', { className: 'dshmem-field' },
              h('span', { className: 'dshmem-label' }, t('name')),
              h('input', { className: 'dshmem-input', value: editor.name, disabled: !editor.isNew, placeholder: 'my-topic', onChange: (e) => setEditor({ ...editor, name: e.target.value }) }),
              h('span', { className: 'dshmem-hint' }, t('nameHint'))),
            h('label', { className: 'dshmem-field' },
              h('span', { className: 'dshmem-label' }, t('type')),
              h('select', { className: 'dshmem-select', style: { width: '100%' }, value: editor.type, onChange: (e) => setEditor({ ...editor, type: e.target.value }) },
                TYPES.map(v => h('option', { key: v, value: v }, typeLabel(t, v))))),
            h('label', { className: 'dshmem-field' },
              h('span', { className: 'dshmem-label' }, t('description')),
              h('input', { className: 'dshmem-input', value: editor.description, onChange: (e) => setEditor({ ...editor, description: e.target.value }) }),
              h('span', { className: 'dshmem-hint' }, t('descriptionHint'))),
            h('label', { className: 'dshmem-field' },
              h('span', { className: 'dshmem-label' }, t('content')),
              h('textarea', { className: 'dshmem-textarea', rows: 10, value: editor.content, onChange: (e) => setEditor({ ...editor, content: e.target.value }) }),
              h('span', { className: 'dshmem-hint' }, t('contentHint')))),
          h('div', { className: 'dshmem-modal-foot' },
            h('button', { type: 'button', className: 'dshmem-btn', disabled: busy, onClick: () => setEditor(null) }, t('cancel')),
            h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-primary', disabled: busy, onClick: saveTopic }, busy ? t('saving') : t('save'))))) : null;

      return h('div', { className: 'dshmem-page' },
        h('div', { className: 'dshmem-shell' },
          h('div', { className: 'dshmem-top' },
            h('div', null,
              h('div', { className: 'dshmem-title-row' },
                h('div', { className: 'dshmem-title-icon' }, h(BookIcon, { size: 22 })),
                h('h1', { className: 'dshmem-title' }, t('title'))),
              h('p', { className: 'dshmem-subtitle' }, t('subtitle'))),
            h('div', { className: 'dshmem-top-actions' },
              h('button', { type: 'button', className: 'dshmem-switch' + (catalog.autoMemoryEnabled ? ' is-on' : ''), disabled: busy, onClick: toggleAuto, title: t('autoMemoryHint') },
                h('span', { className: 'dshmem-switch-track' }, h('span', { className: 'dshmem-switch-thumb' })),
                h('span', null, t('enabled')),
                h('span', { className: 'dshmem-switch-state' }, catalog.autoMemoryEnabled ? t('on') : t('off'))),
              h('button', { type: 'button', className: 'dshmem-btn', disabled: busy, onClick: refreshAll }, t('refresh')),
              h('button', { type: 'button', className: 'dshmem-btn', disabled: busy || !selectedInfo, onClick: rebuild }, t('rebuild')),
              h('button', { type: 'button', className: 'dshmem-btn' + (showConfig ? ' is-pressed' : ''), disabled: busy, onClick: toggleConfig }, t('config')))),
          h('div', { className: 'dshmem-databar' },
            h('span', null, t('dataDir')),
            h('code', { title: catalog.dataDir }, catalog.dataDir),
            h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-sm dshmem-btn-ghost', disabled: busy, onClick: copyDir }, t('copyDir'))),
          error ? h('div', { className: 'dshmem-alert dshmem-alert-error', role: 'alert' }, h('span', { className: 'dshmem-alert-icon' }, '!'), h('span', null, error)) : null,
          notice ? h('div', { className: 'dshmem-alert dshmem-alert-info', role: 'status' }, h('span', { className: 'dshmem-alert-icon' }, '✓'), h('span', null, notice)) : null,
          warnings.length ? h('div', { className: 'dshmem-alert dshmem-alert-warn', role: 'status' },
            h('span', { className: 'dshmem-alert-icon' }, '!'),
            h('div', { style: { minWidth: 0, flex: 1 } },
              h('div', { style: { fontWeight: 500 } }, t('warnings')),
              visibleWarnings.map((w, i) => h('div', { key: i }, w)),
              warnings.length > 3 ? h('button', { type: 'button', className: 'dshmem-link-btn', onClick: () => setWarningsOpen(v => !v) }, warningsOpen ? t('collapse') : t('more') + ' (' + warnings.length + ')') : null)) : null,
          h('div', { className: 'dshmem-layout' },
            h('aside', { className: 'dshmem-nav' },
              h('div', { className: 'dshmem-nav-group' },
                h('div', { className: 'dshmem-nav-label' }, t('scopeUser')),
                selectBtn('user', t('userScopeTitle'), userScope, 'user', t('userDesc'))),
              h('div', { className: 'dshmem-nav-group' },
                h('div', { className: 'dshmem-nav-label' }, t('projects'), h('span', { className: 'dshmem-nav-count' }, '(' + projectScopes.length + ')')),
                projectScopes.length
                  ? h('div', { className: 'dshmem-nav-list dshmem-nav-list-projects' },
                      projectScopes.map(s => selectBtn(selectionOf(s), basename(s.displayPath || s.sourcePath || s.key), s, 'project', s.displayPath || s.sourcePath || s.key)))
                  : h('div', { className: 'dshmem-nav-empty' }, t('noProjects'))),
              h('div', { className: 'dshmem-nav-group' },
                h('div', { className: 'dshmem-nav-label' }, t('locals'), h('span', { className: 'dshmem-nav-count' }, '(' + localScopes.length + ')')),
                localScopes.length
                  ? h('div', { className: 'dshmem-nav-list' },
                      localScopes.map(s => selectBtn(selectionOf(s), basename(s.displayPath || s.sourcePath || s.key), s, 'local', s.displayPath || s.sourcePath || s.key)))
                  : h('div', { className: 'dshmem-nav-empty' }, t('noLocals')))),
            h('main', { className: 'dshmem-content' },
              h('section', { className: 'dshmem-card dshmem-scope-card' },
                h('div', { className: 'dshmem-scope-top' },
                  h('div', { style: { minWidth: 0 } },
                    h('div', { className: 'dshmem-kicker' }, h(ScopeGlyph, { scope: selection.scope, size: 12 }), kickerText),
                    h('h2', { className: 'dshmem-scope-title' }, titleText),
                    h('div', { className: 'dshmem-scope-path' }, pathText)),
                  h('div', { className: 'dshmem-metrics' },
                    h('div', { className: 'dshmem-metric' },
                      h('span', { className: 'dshmem-metric-value' }, Number(stats.topics) || topics.length || 0),
                      h('span', { className: 'dshmem-metric-label' }, t('topicCount'))),
                    h('div', { className: 'dshmem-metric' },
                      h('span', { className: 'dshmem-metric-value' }, lines),
                      h('span', { className: 'dshmem-metric-label' }, t('lines'))),
                    h('div', { className: 'dshmem-metric' },
                      h('span', { className: 'dshmem-metric-value' }, bytes),
                      h('span', { className: 'dshmem-metric-label' }, t('bytes'))))),
                h('div', { className: 'dshmem-budget' },
                  h('div', { className: 'dshmem-budget-track' },
                    h('div', { className: 'dshmem-budget-fill' + (budgetWarn ? ' is-warn' : ''), style: { width: percent + '%' } })),
                  h('div', { className: 'dshmem-budget-meta' },
                    h('span', null, t('indexBudget') + '：' + lines + ' / ' + lineLimit + ' ' + t('lines') + ' · ' + bytes + ' / ' + byteLimit + ' ' + t('bytes')),
                    h('span', null, (stats.truncated ? t('truncated') + ' · ' : '') + percent + '%')))),
              showConfig && cfg ? h('section', { className: 'dshmem-card' },
                h('div', { className: 'dshmem-card-head' }, h('div', null, h('h3', { className: 'dshmem-card-title' }, t('configTitle')))),
                h('div', { className: 'dshmem-config-grid' },
                  ['indexBudgetLines', 'indexBudgetBytes', 'indexWarnRatio', 'instructionBudgetBytes', 'maxTopicBytes', 'searchResultLimit'].map(key =>
                    h('label', { key, className: 'dshmem-field' },
                      h('span', { className: 'dshmem-label' }, t(key)),
                      h('input', { type: 'number', step: key === 'indexWarnRatio' ? '0.05' : '1', className: 'dshmem-input', value: cfg[key] == null ? '' : cfg[key], onChange: (e) => setCfg({ ...cfg, [key]: e.target.value }) })))),
                h('div', { className: 'dshmem-row' },
                  h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-primary', disabled: busy, onClick: saveConfig }, t('saveConfig')),
                  h('button', { type: 'button', className: 'dshmem-btn', disabled: busy, onClick: () => { setShowConfig(false); setCfg(null); } }, t('cancel')))) : null,
              h('section', { className: 'dshmem-card' },
                h('div', { className: 'dshmem-card-head' },
                  h('div', null,
                    h('h3', { className: 'dshmem-card-title' }, t('instructions'), h('span', { className: 'dshmem-count-pill' }, instructions.length)),
                    h('p', { className: 'dshmem-card-desc' }, instructionDesc))),
                instructions.length
                  ? instructions.map(f => {
                      const editing = instrEdit && instrEdit.name === f.name;
                      return h('div', { key: f.name, className: 'dshmem-instr' },
                        h('div', { className: 'dshmem-instr-head' },
                          h('span', { className: 'dshmem-chip' }, f.name),
                          f.managedBy === 'DSH built-in'
                            ? h('span', { className: 'dshmem-chip' }, t('readonlyBuiltin'))
                            : h('span', { className: 'dshmem-muted' }, f.exists ? (Number(f.bytes) || 0) + ' ' + t('bytes') : t('notCreated')),
                          f.editable && !editing
                            ? h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-sm', style: { marginLeft: 'auto' }, disabled: busy, onClick: () => { setNotice(''); setInstrEdit({ name: f.name, content: f.content || '' }); } }, f.exists ? t('edit') : t('create'))
                            : null),
                        editing
                          ? h(React.Fragment, null,
                              h('textarea', { className: 'dshmem-textarea', rows: 8, value: instrEdit.content, onChange: (e) => setInstrEdit({ ...instrEdit, content: e.target.value }) }),
                              h('div', { className: 'dshmem-row' },
                                h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-primary', disabled: busy, onClick: () => saveInstruction(f.name) }, busy ? t('saving') : t('save')),
                                h('button', { type: 'button', className: 'dshmem-btn', disabled: busy, onClick: () => setInstrEdit(null) }, t('cancel'))))
                          : (f.exists ? h('pre', null, f.content) : h('div', { className: 'dshmem-muted' }, t('instructionEmpty'))));
                    })
                  : h('div', { className: 'dshmem-muted' }, t('instructionEmpty'))),
              h('section', { className: 'dshmem-card' },
                h('div', { className: 'dshmem-card-head' },
                  h('div', null,
                    h('h3', { className: 'dshmem-card-title' }, t('topics'), h('span', { className: 'dshmem-count-pill' }, topics.length)),
                    h('p', { className: 'dshmem-card-desc' }, t('scopeCount') + '：' + (selection.scope === 'user' ? t('scopeUser') : selection.scope === 'project' ? t('scopeProject') : t('scopeLocal')))),
                  h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-primary', disabled: busy || !selectedInfo, onClick: openNew }, '+ ' + t('newTopic'))),
                h('div', { className: 'dshmem-toolbar' },
                  h('div', { className: 'dshmem-search' },
                    h(SearchIcon, { size: 14 }),
                    h('input', { type: 'search', className: 'dshmem-input', placeholder: t('search'), value: query, onChange: (e) => setQuery(e.target.value) })),
                  h('select', { className: 'dshmem-select', value: typeFilter, onChange: (e) => setTypeFilter(e.target.value) },
                    h('option', { value: '' }, t('allTypes')),
                    TYPES.map(v => h('option', { key: v, value: v }, typeLabel(t, v))))),
                loadingList
                  ? h('div', { className: 'dshmem-empty' }, h('div', { className: 'dshmem-spinner' }), h('div', { className: 'dshmem-empty-desc' }, t('loading')))
                  : !topics.length
                    ? h('div', { className: 'dshmem-empty' },
                        h('div', { className: 'dshmem-empty-icon' }, h(BookIcon, { size: 20 })),
                        h('p', { className: 'dshmem-empty-title' }, t('emptyTitle')),
                        h('p', { className: 'dshmem-empty-desc' }, t('emptyDesc')))
                    : !visibleTopics.length
                      ? h('div', { className: 'dshmem-empty' },
                          h('p', { className: 'dshmem-empty-title' }, t('noMatchTitle')),
                          h('p', { className: 'dshmem-empty-desc' }, t('noMatchDesc')))
                      : h('div', { className: 'dshmem-table-wrap', role: 'region', 'aria-label': t('topicTableLabel') },
                          h('div', { className: 'dshmem-table-scroll' },
                            h('table', { className: 'dshmem-table' },
                              h('colgroup', null,
                                h('col', { style: { width: '23%' } }),
                                h('col', { style: { width: '104px' } }),
                                h('col', null),
                                h('col', { style: { width: '78px' } }),
                                h('col', { style: { width: '142px' } }),
                                h('col', { style: { width: '132px' } })),
                              h('thead', null,
                                h('tr', null,
                                  h('th', null, t('colName')),
                                  h('th', null, t('colType')),
                                  h('th', null, t('colDescription')),
                                  h('th', { style: { textAlign: 'right' } }, t('colSize')),
                                  h('th', null, t('colModified')),
                                  h('th', { style: { textAlign: 'right' } }, t('colActions')))),
                              h('tbody', null,
                                pageTopics.map(tp => h('tr', { key: tp.name },
                                  h('td', { className: 'dshmem-cell-name' },
                                    h('span', { className: 'dshmem-cell-name-inner', title: tp.name }, tp.name)),
                                  h('td', null,
                                    h('span', { className: 'dshmem-type dshmem-type-' + String(tp.type || 'user') }, typeLabel(t, tp.type))),
                                  h('td', { className: 'dshmem-cell-desc' },
                                    h('p', { className: 'dshmem-topic-desc', title: tp.description || '' }, tp.description || '—')),
                                  h('td', { className: 'dshmem-cell-size' }, String(Number(tp.size) || 0)),
                                  h('td', { className: 'dshmem-cell-time' }, formatTime(tp.modified) || '—'),
                                  h('td', { className: 'dshmem-cell-actions' },
                                    h('div', { className: 'dshmem-topic-actions' },
                                      h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-sm', disabled: busy, title: t('editTopicTitle'), onClick: () => openEdit(tp.name) }, t('edit')),
                                      h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-sm dshmem-btn-danger', disabled: busy, onClick: () => deleteTopic(tp.name) }, t('delete')))))))))),
                          h('div', { className: 'dshmem-table-foot', style: visibleTopics.length > 0 && !loadingList ? undefined : { display: 'none' } },
                            h('span', { className: 'dshmem-table-summary' }, t('shownRange', { from: rangeFrom, to: rangeTo, n: visibleTopics.length })),
                            h('div', { className: 'dshmem-pager' },
                              h('label', { className: 'dshmem-pager-size' }, t('perPage'),
                                h('select', { className: 'dshmem-select dshmem-select-sm', 'aria-label': t('perPage'), value: String(pageSize), onChange: (e) => setPageSize(Number(e.target.value) || 20) },
                                  PAGE_SIZES.map(n => h('option', { key: n, value: String(n) }, n + ' ' + t('rowsUnit'))))),
                              h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-sm', disabled: busy || currentPage <= 1, onClick: () => setPage(Math.max(1, currentPage - 1)) }, '‹ ' + t('prevPage')),
                              h('span', { className: 'dshmem-page-info' }, t('pageInfo', { page: currentPage, pages: totalPages })),
                              h('button', { type: 'button', className: 'dshmem-btn dshmem-btn-sm', disabled: busy || currentPage >= totalPages, onClick: () => setPage(Math.min(totalPages, currentPage + 1)) }, t('nextPage') + ' ›'))))))),
        modal);
    }

    function MemoryPage({ ctx, t }) {
      ensureStyle();
      return h(MemoryWorkspace, { ctx, t, sessionId: undefined });
    }

    function MemoryNavIcon({ size }) {
      return h(BookIcon, { size: size || 22 });
    }

    return {
      name: 'sidebar-memory',
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        const locale = ctx.locale;
        const t = makeT(locale && locale.current);
        ensureStyle();
        const disposers = [];

        const registerCommands = (pageCtx) => {
          const commands = pageCtx && pageCtx.commands;
          if (!commands || typeof commands.register !== 'function') return;
          disposers.push(commands.register({
            name: 'memory',
            description: t('title'),
            options: {
              sub: { type: 'string', description: 'on | off | path | search <keyword>' },
            },
            async execute(args, commandCtx) {
              const raw = String((args && args.sub) || '').trim();
              const [word, ...rest] = raw.split(/\s+/);
              const action = word.toLowerCase();
              const sessionId = commandCtx && commandCtx.sessionId;
              const payload = sessionId ? { sessionId } : {};
              try {
                if (action === 'on') return (await callRpc(pageCtx, 'setAutoMemory', { enabled: true })).ok ? '已开启自动记忆。' : '开启自动记忆失败。';
                if (action === 'off') return (await callRpc(pageCtx, 'setAutoMemory', { enabled: false })).ok ? '已关闭自动记忆。' : '关闭自动记忆失败。';
                if (action === 'path') {
                  const c = await callRpc(pageCtx, 'catalog', payload);
                  return '记忆数据目录：' + c.dataDir;
                }
                if (action === 'search') {
                  const query = rest.join(' ').trim();
                  if (!query) return '用法：/memory search <关键词>';
                  const r = await callRpc(pageCtx, 'search', { query, ...payload });
                  const list = r.results || [];
                  if (!list.length) return '没有找到相关记忆。';
                  return list.map(x => `- [${x.scope}/${x.type}] ${x.name}：${x.description}`).join('\n');
                }
                const c = await callRpc(pageCtx, 'catalog', payload);
                return `自动记忆：${c.autoMemoryEnabled ? '已开启' : '已关闭'}｜数据目录：${c.dataDir}｜用户 ${c.counts.user} 条主题，${c.counts.projects} 个项目，${c.counts.locals} 个本地作用域\n用法：/memory on | off | path | search <关键词>`;
              } catch (e) {
                return '记忆命令失败：' + String((e && e.message) || e);
              }
            },
          }));
        };

        ctx.effect(() => {
          try { registerCommands(ctx); } catch (e) { console.warn('[dsh-memory] command registration failed:', e); }
          return () => { for (const d of disposers.splice(0)) { try { d && d(); } catch {} } };
        });

        ctx.slots.inject('main', function* () {
          yield ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, (props) => h(MemoryWorkspace, { ctx, t, sessionId: undefined }));
        });

        ctx.slots.inject('sidebar.panellist', function* () {
          yield ctx.slots.register({
            name: 'sidebar.panellist', id: PANEL_ID, order: 20,
            label: () => t('navTitle'),
            locale: NS,
          }, MemoryNavIcon);
        });

        ctx.slots.inject('settings.section', function* () {
          yield ctx.slots.register({
            name: 'settings.section', id: 'memory', order: 50, label: () => t('title'),
            locale: NS,
            inject: () => ({ startSession: null }),
          }, (props) => h(MemoryWorkspace, { ctx, t, sessionId: undefined }));
        });
      },
    };
  },
});
