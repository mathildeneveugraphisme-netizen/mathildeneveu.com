/* Tiny runtime: binds {{values}} from the page logic into the HTML template. */
(function () {
  const RX = /\{\{\s*([^}]+?)\s*\}\}/g;

  function lookup(vals, expr) {
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    return vals[expr];
  }

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(patch) {
      const p = typeof patch === 'function' ? patch(this.state, this.props) : patch;
      if (p) Object.assign(this.state, p);
      if (this.__schedule) this.__schedule();
    }
    renderVals() { return {}; }
  }

  function mount(Comp, tpl, host, props) {
    const comp = new Comp(props);
    const frag = tpl.content.cloneNode(true);
    const attrBinds = [];   // {el, name, raw}
    const ifBinds = [];     // {el, expr}
    const textBinds = [];   // {node, raw}
    let vals = {};

    // Conditionals: <sc-if value="{{x}}"> -> <div class="sc-if">
    frag.querySelectorAll('sc-if').forEach((node) => {
      const wrap = document.createElement('div');
      wrap.className = 'sc-if';
      while (node.firstChild) wrap.appendChild(node.firstChild);
      const m = /\{\{\s*([^}]+?)\s*\}\}/.exec(node.getAttribute('value') || '');
      ifBinds.push({ el: wrap, expr: m ? m[1] : 'false' });
      node.replaceWith(wrap);
    });

    // Attribute bindings and event handlers
    frag.querySelectorAll('*').forEach((el) => {
      for (const a of Array.from(el.attributes)) {
        if (!a.value.includes('{{')) continue;
        if (/^on[A-Z]/.test(a.name) || /^on[a-z]+$/.test(a.name)) {
          const m = /\{\{\s*([^}]+?)\s*\}\}/.exec(a.value);
          const evt = a.name.slice(2).toLowerCase();
          el.removeAttribute(a.name);
          if (m) el.addEventListener(evt, (e) => { const fn = vals[m[1]]; if (typeof fn === 'function') fn(e); },
            evt === 'scroll' ? { passive: true } : undefined);
        } else {
          attrBinds.push({ el, name: a.name, raw: a.value });
        }
      }
    });

    // Text bindings: {{value}} inside text nodes
    const tw = document.createTreeWalker(frag, NodeFilter.SHOW_TEXT);
    let tn;
    while ((tn = tw.nextNode())) {
      if (tn.nodeValue.includes('{{')) textBinds.push({ node: tn, raw: tn.nodeValue });
    }

    function render() {
      vals = comp.renderVals() || {};
      for (const b of attrBinds) {
        const v = b.raw.replace(RX, (_, e) => { const x = lookup(vals, e); return x == null ? '' : String(x); });
        if (b.el.getAttribute(b.name) !== v) b.el.setAttribute(b.name, v);
      }
      for (const b of textBinds) {
        const v = b.raw.replace(RX, (_, e) => { const x = lookup(vals, e); return x == null ? '' : String(x); });
        if (b.node.__last !== v) { b.node.nodeValue = v; b.node.__last = v; b.node.__en = v; }
      }
      for (const b of ifBinds) {
        const on = !!lookup(vals, b.expr);
        if (on) b.el.removeAttribute('data-off'); else b.el.setAttribute('data-off', '');
      }
    }

    let queued = false, mounted = false;
    comp.__schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        render();
        if (mounted && comp.componentDidUpdate) comp.componentDidUpdate();
      });
    };

    render();
    host.replaceWith(frag);
    mounted = true;
    if (comp.componentDidMount) comp.componentDidMount();
    return comp;
  }

  window.DCLogic = DCLogic;
  window.DC = { mount };
})();
