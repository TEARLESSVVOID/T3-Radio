import { TREE, PAGES, defaults } from './schema.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, txt) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt != null) n.textContent = txt;
  return n;
};

const RIBBON = [
  { label: 'Archive', items: [
    { icon: '\u{1F4BE}', cap: 'Save', act: 'save', wide: true },
  ] },
  { label: 'Edit', items: [
    { icon: '↶', cap: 'Undo', act: 'undo' },
    { icon: '↷', cap: 'Redo', act: 'redo' },
  ] },
  { label: 'Restore', items: [
    { icon: '↺', cap: 'Restore To Default', act: 'restore', wide: true },
  ] },
  { label: 'Search', items: [{ search: true }] },
  { label: 'Codeplug Comparison', items: [
    { icon: '▶', cap: 'Start Comparator', act: 'compare', wide: true },
    { icon: '⚙', cap: 'Options', act: 'options', wide: true },
  ] },
  { label: 'Feature Set', items: [
    { icon: '☰', cap: 'Show Feature Set', act: 'features', wide: true },
  ] },
  { label: 'Password', items: [
    { icon: '\u{1F511}', cap: 'Read/Write Password', act: 'password', wide: true },
  ] },
  { label: 'Codeplug Size', items: [
    { icon: '\u{1F5A9}', cap: 'Calculate Codeplug Size', act: 'size', wide: true },
  ] },
  { label: 'Device', items: [
    { icon: '⬇', cap: 'Read Radio', act: 'read' },
    { icon: '⬆', cap: 'Write Radio', act: 'write' },
  ] },
];

const REPORTS = ['Output', 'Invalid Fields Report', 'Drag and Drop Report',
  'Import/Export Report', 'Comparator Report', 'Fill Up/Fill Down Report',
  'Find Results', 'System Key Report'];

export function createCps(opts) {
  const root = $('cps');
  const send = opts.post;
  const state = {
    cp: defaults(),
    zones: [],
    page: 'radioInfo',
    tab: 'General',
    open: new Set(['ergoWide', 'profiles', 'voiceWide']),
    info: null,
    dirty: false,
    device: { model: 'H91TGD9PW9AN', serial: '673CWK9295', host: 'R37.00.00' },
    readOnly: false,
    zoneCursor: 0,
    history: [],
    future: [],
  };

  function snapshot() {
    state.history.push(JSON.stringify({ cp: state.cp, zones: state.zones }));
    if (state.history.length > 60) state.history.shift();
    state.future.length = 0;
    state.dirty = true;
  }

  function restoreFrom(json) {
    const v = JSON.parse(json);
    state.cp = v.cp;
    state.zones = v.zones;
    render();
  }

  function setInfo(help) {
    state.info = help || null;
    renderInfo();
  }

  function currentPage() { return PAGES[state.page]; }

  function fieldEnabled(page, f) {
    if (!f.dependsOn) return true;
    return !!state.cp[page.id][f.dependsOn];
  }

  function setValue(pageId, key, v) {
    snapshot();
    state.cp[pageId][key] = v;
    if (pageId === 'radioInfo' || /^profile\d+$/.test(pageId)) render();
    else renderStatus();
    notifyChange();
  }

  let changeTimer = null;
  function notifyChange() {
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => send('cpsPreview', { codeplug: state.cp }), 180);
  }

  function buildRibbon() {
    const bar = el('div', 'ribbon');
    for (const g of RIBBON) {
      const grp = el('div', 'rgroup');
      const items = el('div', 'items');
      for (const it of g.items) {
        if (it.search) {
          const s = el('div', 'rsearch');
          const inp = el('input');
          inp.type = 'text';
          inp.placeholder = 'Find…';
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') findField(inp.value);
            e.stopPropagation();
          });
          s.appendChild(inp);
          items.appendChild(s);
          continue;
        }
        const b = el('div', 'rbtn' + (it.wide ? ' wide' : ''));
        b.appendChild(el('span', 'ico', it.icon));
        b.appendChild(el('span', 'cap', it.cap));
        b.addEventListener('click', () => action(it.act));
        items.appendChild(b);
      }
      grp.appendChild(items);
      grp.appendChild(el('div', 'glabel', g.label));
      bar.appendChild(grp);
    }
    return bar;
  }

  function findField(q) {
    if (!q) return;
    const needle = q.toLowerCase();
    for (const [id, page] of Object.entries(PAGES)) {
      if (!page.sections) continue;
      for (const sec of page.sections) {
        for (const f of sec.fields) {
          if (f.label.toLowerCase().includes(needle)) {
            state.page = id;
            state.tab = sec.tab;
            render();
            setInfo(f.help);
            return;
          }
        }
      }
    }
    dialog('Find Results', `No field matching "${q}" was found in this codeplug.`);
  }

  function buildTree() {
    const wrap = el('div', 'nav');
    const head = el('div', 'panehead', 'Navigation');
    head.appendChild(el('span', 'dots', '▾ ✕'));
    wrap.appendChild(head);
    const tree = el('div', 'navtree');
    tree.appendChild(el('div', 'navroot', 'Codeplug Configuration'));
    const alias = state.cp.radioInfo.alias || 'Radio';
    const owner = el('div', 'node');
    owner.appendChild(el('span', 'tw leaf', ''));
    owner.appendChild(el('span', null, `${alias}'s APX8000`));
    owner.style.paddingLeft = '8px';
    tree.appendChild(owner);

    const walk = (nodes, depth) => {
      for (const n of nodes) {
        const row = el('div', 'node' + (state.page === n.id ? ' sel' : ''));
        row.style.paddingLeft = `${8 + depth * 11}px`;
        const tw = el('span', 'tw' + (n.children ? '' : ' leaf'),
          n.children ? (state.open.has(n.id) ? '▼' : '▶') : '');
        row.appendChild(tw);
        row.appendChild(el('span', null, n.label));
        row.addEventListener('click', () => {
          if (n.children) {
            if (state.open.has(n.id)) state.open.delete(n.id);
            else state.open.add(n.id);
          }
          if (PAGES[n.id]) {
            state.page = n.id;
            state.tab = PAGES[n.id].tabs ? PAGES[n.id].tabs[0] : 'General';
          }
          render();
        });
        tree.appendChild(row);
        if (n.children && state.open.has(n.id)) walk(n.children, depth + 1);
      }
    };
    walk(TREE, 1);
    wrap.appendChild(tree);
    return wrap;
  }

  function numberCell(pageId, f) {
    const cell = el('div', 'cell');
    const inp = el('input');
    inp.type = 'number';
    inp.value = state.cp[pageId][f.key];
    if (f.min != null) inp.min = f.min;
    if (f.max != null) inp.max = f.max;
    const commit = () => {
      let v = parseInt(inp.value, 10);
      if (!Number.isFinite(v)) v = f.def;
      if (f.min != null) v = Math.max(f.min, v);
      if (f.max != null) v = Math.min(f.max, v);
      inp.value = v;
      setValue(pageId, f.key, v);
    };
    inp.addEventListener('change', commit);
    inp.addEventListener('focus', () => setInfo(f.help));
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    cell.appendChild(inp);
    const spin = el('div', 'spin');
    const up = el('div', null, '▲');
    const dn = el('div', null, '▼');
    up.addEventListener('click', () => { inp.value = Number(inp.value) + 1; commit(); });
    dn.addEventListener('click', () => { inp.value = Number(inp.value) - 1; commit(); });
    spin.append(up, dn);
    cell.appendChild(spin);
    return cell;
  }

  function fieldControl(pageId, f) {
    if (f.type === 'check') {
      const c = el('input');
      c.type = 'checkbox';
      c.checked = !!state.cp[pageId][f.key];
      c.addEventListener('change', () => setValue(pageId, f.key, c.checked));
      c.addEventListener('focus', () => setInfo(f.help));
      return c;
    }
    if (f.type === 'readonly') {
      const cell = el('div', 'cell');
      const i = el('input', 'ro');
      i.type = 'text';
      i.readOnly = true;
      i.value = state.device[f.key] != null ? state.device[f.key] : state.cp[pageId][f.key];
      i.addEventListener('focus', () => setInfo(f.help));
      cell.appendChild(i);
      return cell;
    }
    if (f.type === 'number') return numberCell(pageId, f);
    if (f.type === 'text') {
      const cell = el('div', 'cell');
      const i = el('input');
      i.type = 'text';
      i.value = state.cp[pageId][f.key] ?? '';
      if (f.max) i.maxLength = f.max;
      i.addEventListener('change', () => setValue(pageId, f.key, i.value));
      i.addEventListener('focus', () => setInfo(f.help));
      i.addEventListener('keydown', (e) => e.stopPropagation());
      cell.appendChild(i);
      return cell;
    }
    const cell = el('div', 'cell');
    const s = el('select');
    for (const o of f.options) {
      const op = el('option', null, o);
      op.value = o;
      s.appendChild(op);
    }
    s.value = state.cp[pageId][f.key];
    s.addEventListener('change', () => setValue(pageId, f.key, s.value));
    s.addEventListener('focus', () => setInfo(f.help));
    cell.appendChild(s);
    return cell;
  }

  function buildSection(page, sec) {
    const box = el('div', 'sect');
    const head = el('div', 'secthead');
    head.appendChild(el('span', 'tw', '▼'));
    head.appendChild(el('span', null, sec.title));
    box.appendChild(head);
    const inner = el('div', 'fieldbox');

    if (sec.centered) inner.appendChild(el('div', 'centered', 'Voice Announcement'));

    const grouped = [];
    for (const f of sec.fields) {
      const last = grouped[grouped.length - 1];
      if (f.col != null && last && last.label === f.label && last.cols) {
        last.cols.push(f);
      } else if (f.col != null) {
        grouped.push({ label: f.label, group: f.group, cols: [f] });
      } else {
        grouped.push({ single: f });
      }
    }

    const multiCol = sec.columns && sec.columns.length > 1;
    let lastGroup = null;
    for (const g of grouped) {
      const f0 = g.single || g.cols[0];
      if (multiCol && g.cols) {
        const gr = el('div', 'row grp');
        gr.appendChild(el('div', 'lbl bold', g.label));
        for (const c of sec.columns) gr.appendChild(el('div', 'ch', c));
        inner.appendChild(gr);
      } else if (f0.group && f0.group !== lastGroup) {
        const gr = el('div', 'row grp');
        gr.appendChild(el('div', 'lbl bold', f0.group));
        if (sec.columns) {
          for (const c of sec.columns) gr.appendChild(el('div', 'ch', c));
        }
        inner.appendChild(gr);
        lastGroup = f0.group;
      }
      const row = el('div', 'row');
      const rowLabel = g.single ? f0.label : (f0.group || g.label);
      const lbl = el('div', 'lbl', rowLabel);
      lbl.addEventListener('click', () => setInfo(f0.help));
      row.appendChild(lbl);
      if (g.single) {
        row.appendChild(fieldControl(page.id, f0));
        if (!fieldEnabled(page, f0)) row.classList.add('dim');
      } else {
        for (const f of g.cols) {
          const c = fieldControl(page.id, f);
          if (f.span) c.style.flex = String(f.span);
          row.appendChild(c);
        }
        const filled = g.cols.reduce((a, f) => a + (f.span || 1), 0);
        for (let i = filled; i < sec.columns.length; i++) {
          row.appendChild(el('div', 'cell'));
        }
      }
      inner.appendChild(row);
    }
    box.appendChild(inner);
    return box;
  }

  function buildZones() {
    const box = el('div', 'sect');
    const head = el('div', 'secthead');
    head.appendChild(el('span', 'tw', '▼'));
    head.appendChild(el('span', null, 'Zone Channel Assignment'));
    box.appendChild(head);
    const inner = el('div', 'fieldbox');
    const t = el('table', 'ztable');
    const thead = el('thead');
    const hr = el('tr');
    for (const h of ['#', 'Zone Alias', 'Channels', 'Frequency / Talkgroup', 'In Codeplug']) {
      hr.appendChild(el('th', null, h));
    }
    thead.appendChild(hr);
    t.appendChild(thead);
    const tb = el('tbody');
    state.zones.forEach((z, i) => {
      const tr = el('tr', i === state.zoneCursor ? 'sel' : '');
      tr.appendChild(el('td', 'num', String(i + 1)));
      const ac = el('td');
      const ai = el('input');
      ai.type = 'text';
      ai.value = z.alias;
      ai.maxLength = 14;
      ai.addEventListener('change', () => { snapshot(); z.alias = ai.value; notifyChange(); });
      ai.addEventListener('focus', () => {
        state.zoneCursor = i;
        setInfo({ title: 'Zone Alias',
          body: 'Name of this zone as it appears on the radio display and in the Zone '
            + 'menu. Up to 14 characters.', notes: [] });
      });
      ai.addEventListener('keydown', (e) => e.stopPropagation());
      ac.appendChild(ai);
      tr.appendChild(ac);
      tr.appendChild(el('td', null, String(z.channels.length)));
      tr.appendChild(el('td', null, z.channels.map((c) => c.key).join(', ')));
      const ec = el('td');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = z.enabled !== false;
      cb.addEventListener('change', () => {
        snapshot(); z.enabled = cb.checked; notifyChange();
      });
      cb.addEventListener('focus', () => setInfo({ title: 'In Codeplug',
        body: 'Removes the zone from this radio entirely when cleared. The operator '
          + 'cannot select a zone that is not in the codeplug.', notes: [] }));
      ec.appendChild(cb);
      tr.appendChild(ec);
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    inner.appendChild(t);
    box.appendChild(inner);
    return box;
  }

  function buildPage() {
    const wrap = el('div', 'main');
    const page = currentPage();
    wrap.appendChild(el('div', 'pagehead', page.label));

    if (page.tabs && page.tabs.length > 1) {
      const tabs = el('div', 'tabs');
      for (const t of page.tabs) {
        const tab = el('div', 'tab' + (state.tab === t ? ' sel' : ''), t);
        tab.addEventListener('click', () => { state.tab = t; render(); });
        tabs.appendChild(tab);
      }
      wrap.appendChild(tabs);
    } else {
      const tabs = el('div', 'tabs');
      tabs.appendChild(el('div', 'tab sel', page.tabs ? page.tabs[0] : 'General'));
      wrap.appendChild(tabs);
    }

    const body = el('div', 'page');
    if (page.kind === 'zones') {
      body.appendChild(buildZones());
    } else {
      for (const sec of page.sections) {
        if (sec.tab !== state.tab) continue;
        body.appendChild(buildSection(page, sec));
      }
    }
    wrap.appendChild(body);
    return wrap;
  }

  function renderInfo() {
    const box = $('cpsInfoBody');
    if (!box) return;
    box.textContent = '';
    const h = state.info;
    if (!h) {
      box.appendChild(el('p', null,
        'Select a field to see what it does. Values you change here are written to the '
        + 'radio when you press Write Radio.'));
      return;
    }
    box.appendChild(el('h2', null, h.title));
    for (const para of String(h.body).split('\n\n')) {
      box.appendChild(el('p', null, para));
    }
    if (h.notes && h.notes.length) {
      const n = el('div', 'note');
      n.appendChild(el('div', 'pin', '\u{1F5D2}'));
      const nb = el('div', 'nb');
      nb.appendChild(el('b', null, 'NOTE:'));
      const ul = el('ul');
      for (const item of h.notes) ul.appendChild(el('li', null, item));
      nb.appendChild(ul);
      n.appendChild(nb);
      box.appendChild(n);
    }
  }

  function renderStatus() {
    const s = $('cpsStatus');
    if (!s) return;
    s.textContent = '';
    s.appendChild(el('span', null, state.dirty ? 'Modified' : 'Ready'));
    const sp = el('span', 'sp');
    sp.textContent = `${state.device.model}   ${state.device.serial}   ${state.device.host}`;
    s.appendChild(sp);
  }

  function dialog(title, body, onOk) {
    const m = el('div', 'modal');
    const d = el('div', 'dlg');
    d.appendChild(el('div', 'dhead', title));
    d.appendChild(el('div', 'dbody', body));
    const foot = el('div', 'dfoot');
    if (onOk) {
      const cancel = el('button', null, 'Cancel');
      cancel.addEventListener('click', () => m.remove());
      foot.appendChild(cancel);
    }
    const ok = el('button', 'primary', onOk ? 'OK' : 'Close');
    ok.addEventListener('click', () => { m.remove(); if (onOk) onOk(); });
    foot.appendChild(ok);
    d.appendChild(foot);
    m.appendChild(d);
    root.appendChild(m);
    ok.focus();
  }

  function action(a) {
    switch (a) {
      case 'save':
        send('cpsSave', { codeplug: state.cp, zones: state.zones });
        state.dirty = false;
        renderStatus();
        dialog('Archive', 'Codeplug saved to the archive.');
        break;
      case 'write':
        send('cpsWrite', { codeplug: state.cp, zones: state.zones });
        state.dirty = false;
        renderStatus();
        dialog('Write Radio',
          'Codeplug written. The radio will restart to apply the new configuration.');
        break;
      case 'read':
        send('cpsRead', {});
        dialog('Read Radio', 'Reading codeplug from the attached radio…');
        break;
      case 'undo':
        if (!state.history.length) return;
        state.future.push(JSON.stringify({ cp: state.cp, zones: state.zones }));
        restoreFrom(state.history.pop());
        notifyChange();
        break;
      case 'redo':
        if (!state.future.length) return;
        state.history.push(JSON.stringify({ cp: state.cp, zones: state.zones }));
        restoreFrom(state.future.pop());
        notifyChange();
        break;
      case 'restore':
        dialog('Restore To Default',
          'Restore every field on this page to its factory default?', () => {
            snapshot();
            const page = currentPage();
            if (page.sections) {
              for (const sec of page.sections) {
                for (const f of sec.fields) state.cp[page.id][f.key] = f.def;
              }
            }
            render();
            notifyChange();
          });
        break;
      case 'size': {
        const bytes = JSON.stringify(state.cp).length + state.zones.length * 96;
        dialog('Codeplug Size',
          `Codeplug uses ${bytes} of 262144 bytes `
          + `(${((bytes / 262144) * 100).toFixed(1)}% of available memory).`);
        break;
      }
      case 'features':
        dialog('Feature Set',
          'Enabled: ASTRO 25 Trunking · P25 Phase 1 · AES-256 Encryption · '
          + 'GPS · Bluetooth · Wi-Fi · Text Messaging · '
          + 'Voice Announcement · Man Down');
        break;
      case 'password':
        dialog('Read/Write Password',
          'No read or write password is set on this codeplug.');
        break;
      case 'compare':
        dialog('Codeplug Comparison',
          'Select a second codeplug to compare against. No archived codeplugs are '
          + 'available for this radio yet.');
        break;
      case 'options':
        dialog('Options', 'Comparator options are not configurable in this build.');
        break;
      default:
        break;
    }
  }

  function render() {
    root.textContent = '';

    const title = el('div', 'titlebar');
    title.appendChild(el('div', 'orb'));
    for (let i = 0; i < 3; i++) title.appendChild(el('div', 'qa'));
    const alias = state.cp.radioInfo.alias || 'Radio';
    title.appendChild(el('div', 'caption',
      `APX CPS (Portable) - ${state.device.serial}.mc`));
    const mn = el('div', 'wbtn', '–');
    const mx = el('div', 'wbtn', '□');
    const cl = el('div', 'wbtn close', '✕');
    cl.addEventListener('click', () => close());
    title.append(mn, mx, cl);
    root.appendChild(title);

    const menu = el('div', 'menubar');
    ['Codeplug', 'View', 'Device', 'Tools', 'Help'].forEach((m, i) => {
      const s = el('span', i === 0 ? 'active' : '', m);
      menu.appendChild(s);
    });
    root.appendChild(menu);

    root.appendChild(buildRibbon());

    const body = el('div', 'body');
    body.appendChild(buildTree());
    body.appendChild(buildPage());

    const info = el('div', 'info');
    const ih = el('div', 'panehead', 'Field Information');
    ih.appendChild(el('span', 'dots', '▾ ✕'));
    info.appendChild(ih);
    const ib = el('div', 'infobody');
    ib.id = 'cpsInfoBody';
    info.appendChild(ib);
    body.appendChild(info);
    root.appendChild(body);

    const rep = el('div', 'reports');
    REPORTS.forEach((r, i) => {
      const s = el('span');
      s.appendChild(el('span', 'dot', i % 2 ? '\u{1F5CE}' : '\u{1F534}'));
      s.appendChild(el('span', null, r));
      rep.appendChild(s);
    });
    root.appendChild(rep);

    const st = el('div', 'statusbar');
    st.id = 'cpsStatus';
    root.appendChild(st);

    renderInfo();
    renderStatus();
  }

  function open(payload) {
    if (payload) {
      if (payload.codeplug) {
        state.cp = Object.assign(defaults(), payload.codeplug);
        for (const k of Object.keys(defaults())) {
          state.cp[k] = Object.assign(defaults()[k], payload.codeplug[k] || {});
        }
      }
      if (payload.zones) state.zones = payload.zones;
      if (payload.device) Object.assign(state.device, payload.device);
      state.readOnly = !!payload.readOnly;
    }
    state.history.length = 0;
    state.future.length = 0;
    state.dirty = false;
    document.documentElement.classList.add('cps-open');
    render();
  }

  function close() {
    document.documentElement.classList.remove('cps-open');
    send('cpsClose', {});
  }

  addEventListener('keydown', (e) => {
    if (!document.documentElement.classList.contains('cps-open')) return;
    if (e.key === 'Escape') {
      close();
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  });

  return { open, close, isOpen: () => document.documentElement.classList.contains('cps-open') };
}
