window.__ModuleLoader__.load({
  id: '@local/dsh-sidebar-browser-agent',
  factory() {
    const PORTS = [37821, 37822, 37823, 37824, 37825, 37826, 37827, 37828];
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    function normalizeUrl(input) {
      let value = String(input || '').trim();
      if (!value) throw new Error('url 不能为空。');
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) value = 'https://' + value;
      let parsed;
      try { parsed = new URL(value); } catch { throw new Error('无效的 URL：' + input); }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('右侧浏览器只支持 http/https URL：' + input);
      return parsed.href;
    }

    function tabIdOf(tab) {
      return tab && (tab.id !== undefined ? tab.id : tab.tabId);
    }

    function webviewForTab(sessionId, tabId) {
      const wantedSession = String(sessionId);
      const wantedTab = String(tabId);
      const roots = Array.from(document.querySelectorAll('[data-sidebar-right-session]'));
      for (const root of roots) {
        if (root.getAttribute('data-sidebar-right-session') !== wantedSession) continue;
        for (const holder of Array.from(root.querySelectorAll('[data-sidebar-right-tab]'))) {
          if (holder.getAttribute('data-sidebar-right-tab') !== wantedTab) continue;
          const el = holder.querySelector('webview[data-sidebar-browser-frame="webview"]');
          if (el) return el;
        }
      }
      return null;
    }

    async function waitWebview(sessionId, tabId, timeoutMs = 15000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const el = webviewForTab(sessionId, tabId);
        if (el) return el;
        await sleep(120);
      }
      throw new Error('该会话的右侧浏览器标签页没有挂载出来（会话 ' + String(sessionId) + '）。请稍后重试，或在 DSH 中打开该会话查看右侧栏。');
    }

    async function retainSidebar(sidebar, sessionId) {
      if (typeof sidebar.retain !== 'function') throw new Error('当前 DSH 版本不支持在后台持有会话的右侧栏。');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        return await sidebar.retain(sessionId, controller.signal);
      } catch (e) {
        throw new Error('无法接管该会话的右侧栏：' + String(e && e.message || e));
      } finally { clearTimeout(timer); }
    }

    async function webviewReady(el, timeoutMs = 15000) {
      const start = Date.now();
      let lastError;
      while (Date.now() - start < timeoutMs) {
        try {
          const result = await el.executeJavaScript('document.readyState');
          if (result === 'interactive' || result === 'complete') return;
        } catch (e) { lastError = e; }
        await sleep(150);
      }
      throw new Error('右侧浏览器页面尚未就绪：' + String(lastError && lastError.message || lastError || 'timeout'));
    }

    async function waitLoaded(el, timeoutMs = 25000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        let loading = true;
        try { loading = el.isLoading(); } catch {}
        if (!loading) {
          try {
            const state = await el.executeJavaScript('document.readyState');
            if (state === 'interactive' || state === 'complete') return;
          } catch {}
        }
        await sleep(150);
      }
      throw new Error('页面加载超时（' + Math.round(timeoutMs / 1000) + ' 秒）。');
    }

    async function navigate(el, url) {
      await webviewReady(el, 10000);
      let promise;
      try { promise = el.loadURL(url); } catch (e) { throw new Error('导航失败：' + String(e && e.message || e)); }
      if (promise && typeof promise.then === 'function') {
        try { await promise; } catch (e) { throw new Error('导航失败：' + String(e && e.message || e)); }
      }
      await waitLoaded(el, 25000);
      await sleep(200);
    }

    async function getInfo(el) {
      const result = await el.executeJavaScript('({ url: location.href, title: document.title, ready: document.readyState })');
      return result || {};
    }

    async function settle(el, delayMs = 350) {
      await sleep(delayMs);
      try {
        let loading = false;
        try { loading = el.isLoading(); } catch {}
        if (loading) await waitLoaded(el, 15000);
        await sleep(150);
      } catch {}
    }

    function browserTabs(sidebar, sessionId) {
      let all = [];
      try { all = sidebar.tabsIn ? sidebar.tabsIn(sessionId) : []; } catch {}
      return all.filter(tab => tab && tab.kind === 'browser');
    }

    function currentSession(sidebar) {
      try { return sidebar.mounted && sidebar.mounted.getSnapshot ? sidebar.mounted.getSnapshot() : undefined; } catch { return undefined; }
    }

    async function ensureSessionBrowser(sidebar, sessionId, openUrl) {
      let tabs = browserTabs(sidebar, sessionId);
      let tabId = tabs.length > 0 ? tabIdOf(tabs[0]) : undefined;
      const reused = Boolean(tabId);
      if (!tabId) {
        // Always create in the background: automation must not steal the active
        // right-sidebar tab or expand the sidebar. The browser definition is
        // keepMounted on desktop, so background-eager still mounts the webview.
        tabId = sidebar.openTabIn(sessionId, 'browser', { openMode: 'background-eager', params: { url: openUrl }, revealIfOpened: false });
        if (!tabId) throw new Error('无法在该会话的右侧栏打开浏览器标签页。');
      }
      const el = await waitWebview(sessionId, tabId, 15000);
      await webviewReady(el, 15000);
      if (reused) {
        await navigate(el, openUrl);
      } else {
        await sleep(250);
        let current = '';
        try { current = el.getURL(); } catch {}
        if (!current || current === 'about:blank') {
          await navigate(el, openUrl);
        } else {
          try { await waitLoaded(el, 25000); } catch { await navigate(el, openUrl); }
        }
      }
      return el;
    }

    async function getSessionBrowser(sidebar, sessionId) {
      const tabs = browserTabs(sidebar, sessionId);
      if (tabs.length === 0) throw new Error('该会话的右侧栏还没有浏览器标签页。请先调用 browser，action=open 并传 url 打开一个。');
      const tabId = tabIdOf(tabs[0]);
      const el = await waitWebview(sessionId, tabId, 12000);
      await webviewReady(el, 15000);
      return el;
    }

    function pageSnapshot() {
      try {
        const refs = new Map();
        window.__dshAgentRefs = refs;
        let n = 0;
        const isVisible = el => {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          const style = getComputedStyle(el);
          return style.visibility !== 'hidden' && style.display !== 'none';
        };
        document.querySelectorAll('[data-dsh-agent-ref]').forEach(el => el.removeAttribute('data-dsh-agent-ref'));
        const selector = 'a[href],button,input,textarea,select,summary,[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="tab"],[role="menuitem"],[role="option"],[role="switch"],[contenteditable="true"],[onclick],[tabindex]:not([tabindex="-1"])';
        const elements = [];
        for (const el of Array.from(document.querySelectorAll(selector))) {
          if (elements.length >= 250) break;
          if (!isVisible(el)) continue;
          if (el.closest('[aria-hidden="true"]')) continue;
          const tag = el.tagName.toLowerCase();
          const type = (el.getAttribute('type') || '').toLowerCase();
          if (tag === 'input' && type === 'hidden') continue;
          const ref = 'e' + (++n);
          el.setAttribute('data-dsh-agent-ref', ref);
          refs.set(ref, el);
          let role = el.getAttribute('role') || tag;
          if (tag === 'a') role = 'link';
          else if (tag === 'button') role = 'button';
          else if (tag === 'input') {
            if (type === 'checkbox' || type === 'radio') role = type;
            else if (['submit', 'button', 'reset', 'image'].includes(type)) role = 'button';
            else if (type === 'search') role = 'searchbox';
            else if (type === 'file') role = 'file';
            else role = 'textbox';
          } else if (tag === 'textarea') role = 'textbox';
          else if (tag === 'select') role = 'combobox';
          let name = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || '').trim();
          if (!name && el.id) {
            try {
              const label = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
              if (label) name = label.innerText.trim();
            } catch {}
          }
          if (!name) {
            const wrapping = el.closest('label');
            if (wrapping) name = wrapping.innerText.replace(/\s+/g, ' ').trim();
          }
          if (!name) {
            const text = (el.innerText || el.value || '').replace(/\s+/g, ' ').trim();
            if (text) name = text;
          }
          if (!name) name = el.getAttribute('name') || tag;
          name = name.replace(/\s+/g, ' ').replace(/"/g, '\\"').trim().slice(0, 140);
          let meta = '';
          if (tag === 'input' || tag === 'textarea') {
            if (type === 'checkbox' || type === 'radio') meta = el.checked ? ' [checked]' : ' [unchecked]';
            else if (el.value) meta = ' [value: ' + String(el.value).replace(/\s+/g, ' ').slice(0, 100) + ']';
          }
          if (tag === 'select' && el.selectedOptions && el.selectedOptions[0]) meta = ' [selected: ' + el.selectedOptions[0].text.replace(/\s+/g, ' ').slice(0, 80) + ']';
          if (el.disabled) meta += ' [disabled]';
          elements.push('[' + ref + '] ' + role + ' "' + name + '"' + meta);
        }
        const raw = (document.body && document.body.innerText) || '';
        const text = raw.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 7000);
        return { ok: true, url: location.href, title: document.title, elements, text };
      } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    }

    function pageClick(ref) {
      try {
        const el = document.querySelector('[data-dsh-agent-ref="' + ref + '"]');
        if (!el) return { ok: false, error: '找不到元素 ' + ref + '，请重新 snapshot 获取最新 ref。' };
        const label = (el.innerText || el.getAttribute('aria-label') || el.value || el.getAttribute('name') || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 100);
        el.scrollIntoView({ block: 'center', inline: 'center' });
        try { el.focus({ preventScroll: true }); } catch {}
        el.click();
        return { ok: true, label, tag: el.tagName.toLowerCase() };
      } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    }

    function pageFill(ref, text) {
      try {
        const el = document.querySelector('[data-dsh-agent-ref="' + ref + '"]');
        if (!el) return { ok: false, error: '找不到元素 ' + ref + '，请重新 snapshot 获取最新 ref。' };
        const tag = el.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !el.isContentEditable) {
          return { ok: false, error: '元素 ' + ref + ' 不是可输入控件。' };
        }
        el.scrollIntoView({ block: 'center', inline: 'center' });
        try { el.focus({ preventScroll: true }); } catch {}
        if (el.isContentEditable) {
          el.textContent = text;
        } else {
          const proto = tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype : tag === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          if (desc && desc.set) desc.set.call(el, text); else el.value = text;
        }
        let inputEvent;
        try { inputEvent = new InputEvent('input', { bubbles: true, cancelable: false, inputType: 'insertText', data: text }); }
        catch { inputEvent = new Event('input', { bubbles: true }); }
        el.dispatchEvent(inputEvent);
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, value: el.isContentEditable ? el.textContent : el.value };
      } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    }

    function pagePress(ref, key) {
      try {
        let el = ref ? document.querySelector('[data-dsh-agent-ref="' + ref + '"]') : null;
        if (ref && !el) return { ok: false, error: '找不到元素 ' + ref + '，请重新 snapshot 获取最新 ref。' };
        if (!el) el = (document.activeElement && document.activeElement !== document.body) ? document.activeElement : document.body;
        try { el.focus({ preventScroll: true }); } catch {}
        const codeMap = { Enter: 'Enter', Tab: 'Tab', Escape: 'Escape', Backspace: 'Backspace', Delete: 'Delete', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ' ': 'Space' };
        const keyCodes = { Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, PageUp: 33, PageDown: 34, ' ': 32 };
        const code = codeMap[key] || (key.length === 1 ? 'Key' + key.toUpperCase() : key);
        const keyCode = keyCodes[key] || (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
        const init = { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true };
        const proceed = el.dispatchEvent(new KeyboardEvent('keydown', init));
        let submitted = false;
        if (proceed && key === 'Enter') {
          if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
            const form = el.form;
            if (form) { try { if (typeof form.requestSubmit === 'function') form.requestSubmit(); else form.submit(); submitted = true; } catch {} }
          } else if (el.tagName === 'A' && el.href) {
            try { el.click(); } catch {}
          }
        }
        el.dispatchEvent(new KeyboardEvent('keyup', init));
        return { ok: true, key, submitted };
      } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    }

    function pageEval(code) {
      return (async () => {
        try {
          const value = await (0, eval)(code);
          let json;
          try { json = value === undefined ? null : JSON.parse(JSON.stringify(value)); }
          catch (e) { json = String(value); }
          return { ok: true, value: json };
        } catch (e) { return { ok: false, error: String(e && e.stack || e) }; }
      })();
    }

    async function execute(el, script) {
      const result = await el.executeJavaScript(script, true);
      return result;
    }

    async function captureImage(el) {
      const image = await el.capturePage();
      const size = image && typeof image.getSize === 'function' ? image.getSize() : null;
      const dataUrl = image && typeof image.toDataURL === 'function' ? image.toDataURL() : '';
      if (!size || !size.width || !size.height || !/^data:image\/png;base64,.{100,}/.test(dataUrl)) {
        throw new Error('capturePage 返回了空帧');
      }
      return dataUrl;
    }

    async function captureInBackground(el, sessionId) {
      const panel = el.closest('[data-sidebar-right-panel]');
      if (!panel) throw new Error('找不到该会话的右侧浏览器面板');
      if (String(panel.getAttribute('data-sidebar-right-session')) !== String(sessionId)) throw new Error('右侧浏览器面板与会话不匹配');
      let outer = panel.parentElement;
      while (outer && !(outer.hasAttribute('data-sidebar-right-session') && !outer.hasAttribute('data-sidebar-right-panel'))) outer = outer.parentElement;
      const cell = el.closest('[data-dockkit-host]');
      const host = el.closest('[data-dockkit-content]');
      if (!outer || !cell || !host) throw new Error('右侧浏览器面板结构不完整');

      const nodes = [outer, panel, cell, host];
      const hadStyle = new Map(nodes.map(node => [node, node.hasAttribute('style')]));
      const edits = [];
      const put = (node, prop, value) => {
        edits.push({ node, prop, old: node.style.getPropertyValue(prop), prio: node.style.getPropertyPriority(prop) });
        node.style.setProperty(prop, value, 'important');
      };
      const prevOuterHidden = outer.hidden;
      const prevCellHidden = cell.hidden;
      const prevOpen = panel.getAttribute('data-sidebar-right-open');
      let dataUrl = '';
      let lastError = null;
      try {
        outer.hidden = false;
        put(outer, 'display', 'contents');
        panel.setAttribute('data-sidebar-right-open', '');
        put(panel, 'position', 'fixed');
        put(panel, 'left', '0px');
        put(panel, 'top', '0px');
        put(panel, 'right', 'auto');
        put(panel, 'bottom', 'auto');
        put(panel, 'width', '1280px');
        put(panel, 'height', '900px');
        put(panel, 'opacity', '0.01');
        put(panel, 'pointer-events', 'none');
        put(panel, 'z-index', '2147483647');
        put(panel, 'transform', 'none');
        put(panel, 'visibility', 'visible');
        cell.hidden = false;
        put(host, 'visibility', 'visible');
        put(host, 'transform', 'none');
        put(host, 'height', '100%');
        await sleep(400);
        for (let attempt = 0; attempt < 2 && !dataUrl; attempt++) {
          try { dataUrl = await captureImage(el); }
          catch (e) { lastError = e; if (attempt === 0) await sleep(350); }
        }
      } finally {
        for (let i = edits.length - 1; i >= 0; i--) {
          const edit = edits[i];
          if (edit.old) edit.node.style.setProperty(edit.prop, edit.old, edit.prio);
          else edit.node.style.removeProperty(edit.prop);
        }
        for (const node of nodes) {
          if (!hadStyle.get(node) && node.style.length === 0 && node.hasAttribute('style')) node.removeAttribute('style');
        }
        outer.hidden = prevOuterHidden;
        cell.hidden = prevCellHidden;
        if (prevOpen === null) panel.removeAttribute('data-sidebar-right-open');
        else panel.setAttribute('data-sidebar-right-open', prevOpen);
      }
      if (!dataUrl) throw lastError || new Error('未合成网页画面');
      return dataUrl;
    }

    async function runCommand(ctx, payload, targetSessionId) {
      const action = payload && payload.action;
      const args = (payload && payload.args) || {};
      const sidebar = ctx.sidebarRight;
      const sessionId = targetSessionId || currentSession(sidebar);
      if (!sessionId) return { ok: false, error: '没有拿到发起调用的会话 ID。' };
      if (typeof sidebar.tabsIn !== 'function' || typeof sidebar.openTabIn !== 'function') {
        return { ok: false, error: '当前 DSH 版本不支持按会话操作右侧栏。' };
      }
      let release = null;
      try {
        release = await retainSidebar(sidebar, sessionId);
        const displayed = currentSession(sidebar) !== undefined && currentSession(sidebar) !== null && String(currentSession(sidebar)) === String(sessionId);
        if (action === 'close') {
          const tabs = browserTabs(sidebar, sessionId);
          if (tabs.length === 0) return { ok: false, error: '该会话的右侧栏没有浏览器标签页。' };
          for (const tab of tabs) {
            const id = tabIdOf(tab);
            if (typeof sidebar.closeIn === 'function') sidebar.closeIn(sessionId, id);
            else if (displayed && typeof sidebar.close === 'function') sidebar.close(id);
          }
          return { ok: true, text: '已关闭该会话右侧栏的浏览器标签页。' };
        }
        if (action === 'open') {
          const url = normalizeUrl(args.url);
          const el = await ensureSessionBrowser(sidebar, sessionId, url);
          const info = await getInfo(el);
          return { ok: true, text: '已在当前会话的右侧栏后台打开：' + (info.url || url) + '\n标题：' + (info.title || '(无)') };
        }
        const el = await getSessionBrowser(sidebar, sessionId);
      if (action === 'snapshot') {
        const r = await execute(el, '(' + pageSnapshot.toString() + ')()');
        if (!r || !r.ok) return { ok: false, error: r && r.error || 'snapshot 失败' };
        const lines = ['URL: ' + r.url, 'Title: ' + r.title, 'Interactive elements (' + r.elements.length + '):', ...r.elements, '', 'Page text:', r.text || '(empty)'];
        return { ok: true, text: lines.join('\n').slice(0, 13000) };
      }
      if (action === 'click') {
        if (!/^e\d+$/.test(String(args.ref || ''))) return { ok: false, error: 'ref 格式无效，应为 snapshot 返回的 e1、e2 等。' };
        const r = await execute(el, '(' + pageClick.toString() + ')(' + JSON.stringify(String(args.ref)) + ')');
        if (!r || !r.ok) return { ok: false, error: r && r.error || 'click 失败' };
        await settle(el, 350);
        const info = await getInfo(el);
        return { ok: true, text: '已点击 [' + args.ref + '] "' + r.label + '"\nURL: ' + info.url + '\nTitle: ' + info.title };
      }
      if (action === 'fill') {
        if (!/^e\d+$/.test(String(args.ref || ''))) return { ok: false, error: 'ref 格式无效，应为 snapshot 返回的 e1、e2 等。' };
        const r = await execute(el, '(' + pageFill.toString() + ')(' + JSON.stringify(String(args.ref)) + ',' + JSON.stringify(String(args.text)) + ')');
        if (!r || !r.ok) return { ok: false, error: r && r.error || 'fill 失败' };
        await settle(el, 150);
        return { ok: true, text: '已填写 [' + args.ref + ']，当前值：' + String(r.value === undefined ? '' : r.value).slice(0, 200) };
      }
      if (action === 'press') {
        const ref = args.ref ? String(args.ref) : '';
        if (ref && !/^e\d+$/.test(ref)) return { ok: false, error: 'ref 格式无效，应为 snapshot 返回的 e1、e2 等。' };
        const r = await execute(el, '(' + pagePress.toString() + ')(' + JSON.stringify(ref) + ',' + JSON.stringify(String(args.key)) + ')');
        if (!r || !r.ok) return { ok: false, error: r && r.error || 'press 失败' };
        await settle(el, 250);
        const info = await getInfo(el);
        return { ok: true, text: '已按键 ' + args.key + (r.submitted ? '（已提交表单）' : '') + '\nURL: ' + info.url + '\nTitle: ' + info.title };
      }
      if (action === 'evaluate') {
        const script = '(async () => { try { const value = await (async () => { return await eval(' + JSON.stringify(String(args.code)) + '); })(); let json; try { json = value === undefined ? null : JSON.parse(JSON.stringify(value)); } catch (e) { json = String(value); } return { ok: true, value: json }; } catch (e) { return { ok: false, error: String(e && e.stack || e) }; } })()';
        const r = await execute(el, script);
        if (!r || !r.ok) return { ok: false, error: r && r.error || 'evaluate 失败' };
        const textValue = typeof r.value === 'string' ? r.value : JSON.stringify(r.value, null, 2);
        return { ok: true, text: 'Result: ' + textValue };
      }
      if (action === 'screenshot') {
        let firstError = null;
        try {
          const image = await captureImage(el);
          return { ok: true, image };
        } catch (e) {
          firstError = e;
        }
        try {
          const image = await captureInBackground(el, sessionId);
          return { ok: true, image };
        } catch (e) {
          return { ok: false, error: '截图失败：' + String((e && e.message) || e || (firstError && firstError.message) || firstError) };
        }
      }
      if (action === 'back' || action === 'forward' || action === 'reload') {
        try {
          if (action === 'back') el.goBack();
          else if (action === 'forward') el.goForward();
          else el.reload();
        } catch (e) { return { ok: false, error: action + ' 失败：' + String(e && e.message || e) }; }
        await settle(el, 250);
        try { await waitLoaded(el, 20000); } catch {}
        const info = await getInfo(el);
        return { ok: true, text: '已执行 ' + action + '\nURL: ' + info.url + '\nTitle: ' + info.title };
      }
      return { ok: false, error: '未知 browser action：' + String(action) };
      } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
      } finally {
        try { if (release) release(); } catch {}
      }
    }

    async function findServer(ports) {
      for (const port of ports) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1200);
        try {
          const response = await fetch('http://127.0.0.1:' + port + '/hello', { signal: controller.signal, cache: 'no-store' });
          if (response.ok) {
            const data = await response.json();
            if (data && data.app === 'dsh-sidebar-browser-agent') return 'http://127.0.0.1:' + port;
          }
        } catch {} finally { clearTimeout(timer); }
      }
      return null;
    }

    const FILE_SESSION_PREFIX = 'dsh-resource://file/session/';

    function encodeFileSegment(segment) {
      return encodeURIComponent(segment).replace(/%3A/gi, ':');
    }

    function canonicalFilePath(rawPath) {
      let value = String(rawPath || '').replace(/\\/g, '/');
      const windowsDrive = /^\/+([A-Za-z]:)(?:\/|$)/.exec(value) || /^([A-Za-z]:)(?:\/|$)/.exec(value);
      if (windowsDrive) {
        const drive = windowsDrive[1].toUpperCase();
        const rest = value.slice(windowsDrive[0].length).split('/');
        const parts = [];
        for (const part of rest) {
          if (!part || part === '.') continue;
          if (part === '..') { parts.pop(); continue; }
          parts.push(part);
        }
        const path = drive + '/' + parts.join('/');
        return { path, key: path.toLowerCase() };
      }
      const unc = value.startsWith('//');
      const parts = [];
      for (const part of value.split('/')) {
        if (!part || part === '.') continue;
        if (part === '..') { parts.pop(); continue; }
        parts.push(part);
      }
      const path = (unc ? '//' : value.startsWith('/') ? '/' : '') + parts.join('/');
      return { path, key: unc ? path.toLowerCase() : path };
    }

    function inspectFileAddress(address) {
      if (typeof address !== 'string' || !address.startsWith(FILE_SESSION_PREFIX)) return null;
      const rest = address.slice(FILE_SESSION_PREFIX.length);
      const slash = rest.indexOf('/');
      if (slash <= 0) return null;
      const sessionPart = rest.slice(0, slash);
      const tail = rest.slice(slash + 1);
      const suffixAt = tail.search(/[?#]/);
      const encodedPath = suffixAt < 0 ? tail : tail.slice(0, suffixAt);
      const suffix = suffixAt < 0 ? '' : tail.slice(suffixAt);
      let decodedPath;
      try { decodedPath = encodedPath.split('/').map(decodeURIComponent).join('/'); }
      catch { return null; }
      const canonical = canonicalFilePath(decodedPath);
      return {
        sessionPart,
        suffix,
        normalized: FILE_SESSION_PREFIX + sessionPart + '/' + canonical.path.split('/').map(encodeFileSegment).join('/') + suffix,
        key: FILE_SESSION_PREFIX + sessionPart + '/' + canonical.key + suffix,
      };
    }

    function reuseFileTab(sidebar, sessionId, address, options) {
      const incoming = inspectFileAddress(address);
      if (!incoming || !sidebar || sessionId === undefined || sessionId === null) return { address, options };
      if (options && options.destination !== undefined) return { address: incoming.normalized, options };
      let tabs = [];
      try { tabs = sidebar.tabsIn(sessionId) || []; } catch {}
      const fileTabs = tabs.filter(tab => tab && inspectFileAddress(tab.contentId));
      const same = fileTabs.find(tab => inspectFileAddress(tab.contentId).key === incoming.key);
      if (same) {
        return { address: same.contentId, options };
      }
      let nextOptions = options || {};
      if (fileTabs.length > 0 && nextOptions.replaceTab === undefined) {
        const target = tabIdOf(fileTabs[fileTabs.length - 1]);
        if (target !== undefined) nextOptions = { ...nextOptions, replaceTab: target };
      }
      return { address: incoming.normalized, options: nextOptions };
    }

    function collapseFileTabs(sidebar, sessionId, keepKey) {
      if (!sidebar || sessionId === undefined || sessionId === null || typeof sidebar.closeIn !== 'function') return;
      let tabs = [];
      try { tabs = sidebar.tabsIn(sessionId) || []; } catch { return; }
      const fileTabs = tabs.filter(tab => tab && inspectFileAddress(tab.contentId));
      if (fileTabs.length <= 1) return;
      const remaining = fileTabs.map(tab => ({ tab, key: inspectFileAddress(tab.contentId).key }));
      const keep = remaining.find(item => item.key === keepKey) || remaining[remaining.length - 1];
      for (const item of remaining) {
        if (item.tab === keep.tab) continue;
        const id = tabIdOf(item.tab);
        if (id === undefined) continue;
        try { sidebar.closeIn(sessionId, id); } catch {}
      }
    }

    function installFileTabReuse(sidebar) {
      if (!sidebar || typeof sidebar.openResource !== 'function' || sidebar.__dshLocalFileReuseInstalled) return () => {};
      const originalOpen = sidebar.openResource;
      const originalOpenIn = typeof sidebar.openResourceIn === 'function' ? sidebar.openResourceIn : null;
      const wrappedOpen = function (address, options = {}) {
        let sessionId;
        try { sessionId = this.mounted && this.mounted.getSnapshot && this.mounted.getSnapshot(); } catch {}
        const next = reuseFileTab(this, sessionId, address, options);
        const result = originalOpen.call(this, next.address, next.options);
        try { const parsed = inspectFileAddress(next.address); if (parsed) collapseFileTabs(this, sessionId, parsed.key); } catch {}
        return result;
      };
      const wrappedOpenIn = originalOpenIn ? function (sessionId, address, options = {}) {
        const next = reuseFileTab(this, sessionId, address, options);
        const result = originalOpenIn.call(this, sessionId, next.address, next.options);
        try { const parsed = inspectFileAddress(next.address); if (parsed) collapseFileTabs(this, sessionId, parsed.key); } catch {}
        return result;
      } : null;
      sidebar.openResource = wrappedOpen;
      if (wrappedOpenIn) sidebar.openResourceIn = wrappedOpenIn;
      sidebar.__dshLocalFileReuseInstalled = true;
      return () => {
        if (sidebar.openResource === wrappedOpen) sidebar.openResource = originalOpen;
        if (wrappedOpenIn && sidebar.openResourceIn === wrappedOpenIn) sidebar.openResourceIn = originalOpenIn;
        delete sidebar.__dshLocalFileReuseInstalled;
      };
    }

    return {
      inject: ['sidebarRight', 'connection'],
      apply(ctx) {
        let stopped = false;
        let base = null;
        let bridge = null;
        let activeAbort = null;
        const loadBridge = async () => {
          const response = await ctx.connection.rpc.call('/dsh-sidebar-browser-agent', 'bridge', {});
          if (!response || response.ok !== true) {
            throw new Error((response && response.error && response.error.message) || '无法获取浏览器桥访问令牌。');
          }
          const value = response.value || {};
          if (typeof value.token !== 'string' || !value.token) throw new Error('浏览器桥返回了无效的访问令牌。');
          const ports = Array.isArray(value.ports) && value.ports.length > 0 ? value.ports : PORTS;
          bridge = { token: value.token, ports };
          return bridge;
        };
        const loop = async () => {
          while (!stopped) {
            try {
              if (!bridge) await loadBridge();
              if (!base) {
                base = await findServer(bridge.ports);
                if (!base) { await sleep(800); continue; }
              }
              const session = currentSession(ctx.sidebarRight);
              const sessionText = session === undefined || session === null ? '' : String(session);
              const controller = new AbortController();
              activeAbort = controller;
              const timer = setTimeout(() => controller.abort(), 18000);
              let response;
              try {
                response = await fetch(base + '/poll?token=' + encodeURIComponent(bridge.token) + '&session=' + encodeURIComponent(sessionText), { signal: controller.signal, cache: 'no-store' });
              } finally {
                clearTimeout(timer);
                if (activeAbort === controller) activeAbort = null;
              }
              if (stopped) break;
              if (response.status === 204) continue;
              if (!response.ok) { base = null; bridge = null; await sleep(500); continue; }
              let command;
              try { command = await response.json(); } catch { continue; }
              if (!command || !command.payload) continue;
              let result;
              try { result = await runCommand(ctx, command.payload, command.sessionId); }
              catch (e) { result = { ok: false, error: String(e && e.message || e) }; }
              try {
                await fetch(base + '/result?token=' + encodeURIComponent(bridge.token), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: command.id, ...result }) });
              } catch {}
            } catch (e) {
              if (stopped) break;
              if (e && e.name === 'AbortError') continue;
              base = null;
              await sleep(500);
            }
          }
        };
        ctx.effect(() => installFileTabReuse(ctx.sidebarRight), 'sidebar-browser-agent: reuse file preview tabs');
        ctx.effect(() => {
          void loop();
          return () => {
            stopped = true;
            try { activeAbort && activeAbort.abort(); } catch {}
          };
        }, 'sidebar-browser-agent: bridge client');
      },
    };
  },
});
