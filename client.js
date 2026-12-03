/*
 * dsh-doc-quote-native
 *
 * Quote text selected in the right-sidebar document preview using DSH's own
 * inputActions.insertQuote(). The native method creates a QuoteNode whose body
 * is folded in the composer (a short chip, full text on send) — exactly like
 * the built-in 引用文本 action, so no long blockquotes are spread into the draft.
 *
 * The bridge dock supplies inputActions for the active session. A document-level
 * selection listener shows a floating 引用 button only when the selection is
 * inside the sidebar preview panel and outside the composer.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-doc-quote-native',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'docQuoteNative';
    const STYLE_ID = 'dsh-doc-quote-native.css';
    const UI_ATTR = 'data-doc-quote-native-ui';

    const zh = { 'quote.add': '引用', 'quote.hint': '把选中的文字以折叠引用插入输入框' };
    const en = { 'quote.add': 'Quote', 'quote.hint': 'Insert the selected text as a folded quote into the composer' };

    /* active bridge: sessionId -> { inputActions } */
    const bridges = new Map();
    let lastBridge = null;
    const listeners = new Set();
    let boundT = (key) => (key === 'quote.add' ? '引用' : key);

    function emit() {
      for (const fn of Array.from(listeners)) {
        try { fn(); } catch (error) { console.error('[doc-quote-native] listener', error); }
      }
    }

    function insertStyles() {
      if (typeof document === 'undefined') return () => {};
      let style = document.getElementById(STYLE_ID);
      if (style === null) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        document.head.appendChild(style);
      }
      style.textContent = [
        '.dqn-pop{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:2px;',
        'padding:4px 10px;border-radius:999px;font:12px/18px var(--dsw-font-family,inherit);',
        'color:var(--dsw-alias-label-primary,#1f2329);border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));',
        'background:var(--dsw-alias-button-floating-fill,rgba(255,255,255,.96));',
        'box-shadow:var(--dsw-elevation-panel,0 4px 14px rgba(0,0,0,.18));cursor:pointer}',
        '.dqn-pop:hover{background:var(--dsw-alias-button-floating-hover,rgba(0,0,0,.06))}',
        '.dqn-pop button{all:unset;cursor:pointer}',
      ].join('\n');
      return () => { if (style.parentNode) style.parentNode.removeChild(style); };
    }

    function elementOf(node) {
      if (node === null || node === undefined) return null;
      if (node.nodeType === 1) return node;
      return node.parentElement ?? null;
    }

    function selectedTextInPreview() {
      const selection = window.getSelection();
      if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return { text: '', rect: null };
      const element = elementOf(selection.anchorNode);
      if (element === null) return { text: '', rect: null };
      if (element.closest('[data-sidebar-right-panel]') === null) return { text: '', rect: null };
      if (element.closest('[data-composer-seat]') !== null) return { text: '', rect: null };
      if (element.closest('input, textarea, [contenteditable="true"]') !== null) return { text: '', rect: null };
      if (element.closest(`[${UI_ATTR}]`) !== null) return { text: '', rect: null };
      const text = String(selection.toString() ?? '').trim();
      if (text === '') return { text: '', rect: null };
      const range = selection.getRangeAt(0);
      const rects = range.getClientRects();
      const rect = rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect();
      return { text, rect };
    }

    function pickBridge() {
      if (lastBridge !== null && bridges.has(lastBridge)) return lastBridge;
      if (bridges.size === 1) return Array.from(bridges.values())[0];
      return null;
    }

    function QuoteButton({ state, t }) {
      const [, force] = React.useState(0);
      React.useEffect(() => subscribe(() => force((n) => n + 1)), []);
      const pop = state.pop;
      if (pop === null || pop.rect === null) return null;
      const left = Math.max(8, Math.min(pop.rect.left, window.innerWidth - 120));
      const top = Math.min(pop.rect.bottom + 8, window.innerHeight - 44);
      const apply = () => {
        const bridge = pickBridge();
        if (bridge === null || typeof bridge.inputActions?.insertQuote !== 'function') return;
        const ok = bridge.inputActions.insertQuote(pop.text);
        if (ok === false) return;
        state.pop = null;
        try { window.getSelection()?.removeAllRanges(); } catch (_) { /* ignore */ }
        emit();
      };
      return h('div', {
        className: 'dqn-pop',
        [UI_ATTR]: '',
        style: { left: `${left}px`, top: `${top}px` },
        title: t('quote.hint'),
        onMouseDown: (event) => event.preventDefault(),
        onClick: apply,
      }, h('button', { type: 'button' }, t('quote.add')));
    }

    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    function installListeners(state) {
      const onSelection = () => {
        const next = selectedTextInPreview();
        const changed = (next.text !== state.pop.text) ||
          (next.rect === null) !== (state.pop.rect === null) ||
          (next.rect !== null && state.pop.rect !== null &&
            (Math.abs(next.rect.left - state.pop.rect.left) > 1 || Math.abs(next.rect.bottom - state.pop.rect.bottom) > 1));
        if (!changed) return;
        state.pop = next.text === '' ? { text: '', rect: null } : next;
        emit();
      };
      const onKey = (event) => {
        if (event.key === 'Escape' && state.pop !== null) {
          state.pop = { text: '', rect: null };
          emit();
        }
      };
      document.addEventListener('mouseup', onSelection);
      document.addEventListener('keyup', onSelection);
      window.addEventListener('scroll', onSelection, true);
      window.addEventListener('resize', onSelection);
      window.addEventListener('keydown', onKey);
      return () => {
        document.removeEventListener('mouseup', onSelection);
        document.removeEventListener('keyup', onSelection);
        window.removeEventListener('scroll', onSelection, true);
        window.removeEventListener('resize', onSelection);
        window.removeEventListener('keydown', onKey);
      };
    }

    function BridgeDock(props) {
      const sessionId = props.sessionId;
      const inputActions = props.inputActions;
      React.useEffect(() => {
        if (inputActions === undefined || sessionId === undefined || sessionId === null) return;
        const next = { sessionId, inputActions };
        const previous = bridges.get(sessionId);
        if (previous !== undefined && previous.inputActions === inputActions) return;
        bridges.set(sessionId, next);
        lastBridge = next;
        emit();
        return () => {
          const current = bridges.get(sessionId);
          if (current !== undefined && current.inputActions === inputActions) {
            bridges.delete(sessionId);
            if (lastBridge === current) lastBridge = null;
            emit();
          }
        };
      }, [sessionId, inputActions]);
      return null;
    }

    function Overlay() {
      const state = React.useMemo(() => ({ pop: { text: '', rect: null } }), []);
      React.useEffect(() => installListeners(state), [state]);
      return h(QuoteButton, { state, t: boundT });
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'doc-quote-native: dictionaries');
      boundT = ctx.locale.bind(NS);
      ctx.effect(insertStyles, 'doc-quote-native: styles');
      ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
        name: 'conversation.composer.dock', id: 'doc-quote-native.bridge', order: 4,
      }, BridgeDock));
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay', id: 'doc-quote-native.overlay', order: 20,
      }, Overlay));
      try { window.localStorage.setItem('docQuoteNative.loaded', String(Date.now())); } catch (_) { /* ignore */ }
    }

    return { inject: ['slots', 'locale'], apply };
  },
});
