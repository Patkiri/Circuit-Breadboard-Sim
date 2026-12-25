// แผงข้อมูลและปุ่มทั้งหมด
const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter((x) => x !== null && x !== undefined));
  return n;
}
const pressed = (b) => ({ 'aria-pressed': String(!!b) });
const phone = matchMedia('(max-width:720px)');

const TABS = [
  { id: 'parts', name: 'อุปกรณ์', phone: true, icon: '<path d="M2 12h4m12 0h4M6 8h12v8H6zM10 8v8m4-8v8"/>' },
  { id: 'info', name: 'ข้อมูล', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8.5v.01"/>', draw: infoPanel },
  { id: 'guide', name: 'สอนต่อ', icon: '<path d="M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10"/>', draw: guidePanel },
  { id: 'graph', name: 'กราฟ', icon: '<path d="M4 4v16h16M7 14c2-8 4-8 6 0s4 4 6-4"/>', draw: graphPanel },
  { id: 'check', name: 'ตรวจ', icon: '<path d="M4 12l5 5L20 6"/>', draw: checkPanel },
  { id: 'file', name: 'ไฟล์', icon: '<path d="M6 3h8l5 5v13H6zM14 3v5h5"/>', draw: filePanel },
  { id: 'help', name: 'วิธีใช้', top: true, draw: helpPanel },
  { id: 'set', name: 'ตั้งค่า', icon: '<path d="M4 7h9m5 0h2M4 17h3m5 0h8"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/>', draw: settingsPanel },
];
const ui = { tab: 'help', sideOpen: true, partsOpen: true, phoneOpen: false, hint: null, notice: '', step: 0 };

function openTab(id, toggle) {
  if (phone.matches) {
    ui.phoneOpen = !(toggle && ui.phoneOpen && ui.tab === id);
  } else ui.sideOpen = !(toggle && ui.sideOpen && ui.tab === id);
  if (ui.tab !== id) $('body').scrollTop = 0;
  ui.tab = id;
  ui.notice = '';
  drawUI();
}

// ---------- แผงซ้าย: อุปกรณ์ ----------
const lastProps = {};
function buildParts() {
  $('parts').append(...CATEGORIES.map((c) => el('details', { open: true }, el('summary', {}, c.name),
    el('div', { className: 'list' }, Object.entries(PARTS).filter(([, d]) => d.cat === c.id).map(([type, d]) => {
      const b = el('button', { className: 'part', onclick: () => {
        if (view.placeType === type) return stopPlace();
        ui.phoneOpen = false;
        startPlace(type, lastProps[type]);
      } });
      b.dataset.type = type;
      b.innerHTML = thumb(type);
      b.append(el('span', {}, d.name));
      return b;
    })))));
}
function thumb(type) {
  const d = PARTS[type], p = cleanProps(type);
  const art = type === 'wire' ? cable('M8 24Q42 -8 76 24', WIRE_COLORS.green[1], false)
    : type === 'meter' ? '<rect x="18" y="0" width="48" height="36" rx="4" fill="#d9a522"/><rect x="23" y="5" width="38" height="12" fill="#c9d6c2"/><circle cx="33" cy="26" r="5" fill="#d3302f"/><circle cx="51" cy="26" r="5" fill="#111"/>'
    : type === 'gen' ? '<rect x="18" y="0" width="48" height="36" rx="4" fill="#2f5276"/><rect x="23" y="5" width="38" height="12" fill="#10201a"/><path d="M27 11q4-8 8 0t8 0t8 0t6 0" fill="none" stroke="#7df0b0" stroke-width="1.6"/><circle cx="33" cy="26" r="5" fill="#d3302f"/><circle cx="51" cy="26" r="5" fill="#111"/>'
    : d.bench ? '<rect x="18" y="0" width="48" height="36" rx="4" fill="#3a4246"/><rect x="23" y="5" width="38" height="12" fill="#10201a"/><circle cx="33" cy="26" r="5" fill="#d3302f"/><circle cx="51" cy="26" r="5" fill="#111" stroke="#888"/>'
      : d.footprint ? `<g transform="translate(42 ${type === 'button' ? -1 : type === 'opamp' ? 40 : 24}) scale(${type === 'button' || type === 'opamp' ? 0.66 : 0.85}) translate(${-d.footprint[d.axis][0] * U / 2} 0)">${d.draw(d.footprint[d.axis][0] * U, p)}</g>`
        : `<g transform="translate(2 18)">${d.draw(80, p)}</g>`;
  return `<svg viewBox="0 -4 84 44" aria-hidden="true">${art}</svg>`;
}

// ---------- แผงข้อมูล ----------
function fieldEditor(type, props, set) {
  return PARTS[type].fields.map((f) => {
    const v = props[f.key];
    if (f.kind === 'select') return el('label', { className: 'field' }, el('span', {}, f.label),
      el('select', { onchange: (e) => set(f.key, f.options[e.target.selectedIndex][0]) }, f.options.map((o) => el('option', { value: o[0], selected: o[0] === v }, o[1]))));
    if (f.kind === 'swatch') return el('div', { className: 'field' }, el('span', {}, f.label),
      el('div', { className: 'row' }, f.options.map((o) => el('button', { ...pressed(o[0] === v), onclick: () => set(f.key, o[0]) },
        o[2] ? el('i', { className: 'sw', style: 'background:' + o[2] }) : null, o[1]))));
    const clamp = (n) => Math.min(f.max, Math.max(f.min, n));
    if (f.kind === 'toggle') return el('div', { className: 'field' }, el('span', {}, f.label),
      el('div', { className: 'row' }, f.texts.map((t, i) => el('button', { ...pressed(v === !!i), onclick: () => set(f.key, !!i) }, t))));
    if (f.kind === 'range') {
      const out = el('span', {}, `${f.label} ${v}${f.unit}`);
      return el('label', { className: 'field' }, out, el('input', { type: 'range', min: f.min, max: f.max, step: f.step, value: v,
        oninput: (e) => { out.textContent = `${f.label} ${e.target.value}${f.unit}`; }, onchange: (e) => set(f.key, Number(e.target.value)) }));
    }
    if (f.kind === 'unit') {
      const mult = (f.units.filter((u) => v >= u[0] * 0.9999).at(-1) || f.units[0])[0];
      const num = el('input', { type: 'number', min: 0, step: 'any', value: Number((v / mult).toPrecision(6)), 'aria-label': f.label });
      const unit = el('select', { 'aria-label': 'หน่วย' }, f.units.map(([a, b]) => el('option', { value: String(a), selected: a === mult }, b)));
      const go = () => { const n = parseFloat(num.value) * Number(unit.value); if (n > 0) set(f.key, clamp(n)); else drawUI(); };
      num.onchange = go; unit.onchange = go;
      return el('div', {}, el('div', { className: 'field' }, el('span', {}, f.label), el('div', { className: 'pair' }, num, unit)),
        el('div', { className: 'row' }, f.presets.map((n) => el('button', { ...pressed(n === v), onclick: () => set(f.key, n) }, f.fmt(n)))),
        f.bands ? bandNote(v) : null);
    }
    return el('label', { className: 'field' }, el('span', {}, `${f.label} (${f.unit})`),
      el('input', { type: 'number', min: f.min, max: f.max, step: f.step, value: v, onchange: (e) => { const n = parseFloat(e.target.value); if (isFinite(n)) set(f.key, clamp(n)); drawUI(); } }));
  });
}
function bandNote(ohm) {
  const near = nearestE24(ohm), exact = Math.abs(near - ohm) / ohm < 1e-6;
  return el('div', {},
    el('p', {}, 'แถบสี: ', resistorBands(ohm).map((b) => el('span', { style: 'margin-right:8px;white-space:nowrap' }, el('i', { className: 'sw', style: 'background:' + b[1] }), b[0]))),
    exact ? null : el('p', { className: 'note' }, `${fmtOhm(ohm)} ไม่มีขายเป็นตัวมาตรฐาน (E24) ตัวใกล้สุดคือ ${fmtOhm(near)} แถบสีที่แสดงเป็นของตัวนั้น`));
}
const table = (rows) => el('table', {}, el('tbody', {}, rows.map((r) => el('tr', {}, el('td', {}, r[0]), el('td', {}, r[1])))));
const holeName = (h) => store.geo.holes.get(h).name;

function resultBox(p) {
  const r = p.type === 'meter' ? readMeter(p) : store.result(p.id), d = PARTS[p.type];
  if (!r) return el('p', { className: 'result note' }, !store.prefs.power ? 'ปิดไฟอยู่ กดปุ่มเปิดไฟด้านบนเพื่อดูแรงดันและกระแส' : store.sim ? 'คำนวณวงจรนี้ไม่สำเร็จ' : 'ใส่แหล่งจ่ายก่อน แล้วจะเห็นแรงดันและกระแส');
  if (d.conductor) return el('div', { className: 'result' }, 'กระแสในสาย ', el('b', {}, fmtUnit(Math.abs(r.i), 'A')));
  if (p.type === 'meter') return el('div', { className: 'result' }, el('b', {}, 'อ่านได้ ' + d.screen(p.props, r)[0]), el('p', {}, d.explain(p.props, r)));
  if (p.type === 'opamp') return el('div', { className: 'result' }, el('p', { style: 'margin:0' }, d.explain(p.props, r)));
  return el('div', { className: 'result' },
    el('div', { className: 'nums' }, [[p.type === 'bjt' ? 'แรงดัน C–E' : p.type === 'reg' ? 'ไฟออก' : 'แรงดัน', r.v, 'V'], [p.type === 'bjt' ? 'กระแส C' : 'กระแส', r.i, 'A'], ['กำลัง', r.w === undefined ? Math.abs(r.v * r.i) : r.w, 'W']].map(([n, v, u]) => el('span', {}, el('small', {}, n), el('b', {}, fmtUnit(v, u))))),
    d.explain ? el('p', {}, d.explain(p.props, r)) : null);
}
function voltText(h) {
  const v = store.sim ? store.sim.volt(h) : null;
  return v === null ? null : fmtUnit(v, 'V');
}
function infoPanel() {
  if (view.mode === 'place') {
    const t = view.placeType, d = PARTS[t];
    return [el('h2', {}, 'กำลังวาง: ' + d.name),
      fieldEditor(t, cleanProps(t, view.placeProps), (k, v) => { view.placeProps = lastProps[t] = { ...view.placeProps, [k]: v }; drawUI(); redraw(); }),
      el('p', {}, d.about), el('p', { className: 'note' }, d.how)];
  }
  const p = store.part(view.selected);
  if (p) {
    const d = PARTS[p.type];
    return [el('h2', {}, d.name === d.prefix ? p.name : `${p.name} ${d.name}`), resultBox(p),
      fieldEditor(p.type, p.props, (k, v) => { lastProps[p.type] = { ...p.props, [k]: v }; store.change(() => { store.part(p.id).props[k] = v; }); }),
      table(p.pins.map((h, i) => [pinLabel(p, i), holeName(h)])),
      el('div', { className: 'row' },
        d.conductor ? null : el('button', { onclick: () => flipPart(p.id) }, d.footprint ? 'หมุนกลับด้าน' : 'สลับขา'),
        d.conductor || d.footprint || d.bench ? null : el('button', { ...pressed(p.plot), onclick: () => store.change(() => { const q = store.part(p.id); if (q.plot) delete q.plot; else q.plot = true; }) }, 'แสดงในกราฟ'),
        el('button', { className: 'danger', onclick: () => deletePart(p.id) }, 'ลบ')),
      el('label', { className: 'field', style: 'margin-top:14px' }, el('span', {}, 'โน้ตหรือเหตุผล (แสดงในโหมดสอนต่อ)'),
        el('textarea', { value: p.note || '', maxLength: 400, onchange: (e) => { const t = e.target.value.trim(); store.change(() => { const q = store.part(p.id); if (t) q.note = t; else delete q.note; }); } })),
      el('h3', {}, 'ใช้ทำอะไร'), el('p', {}, d.about),
      el('h3', {}, 'วิธีต่อ'), el('p', {}, d.how)];
  }
  if (view.hole) {
    const g = store.geo, nets = makeNets(g, store.parts), h = g.holes.get(view.hole), others = nets.strips(nets.of(h.id)).filter((s) => s !== h.strip);
    const on = store.parts.flatMap((q) => q.pins.map((x, i) => [q, x, i])).filter(([, x]) => nets.of(x) === nets.of(h.id));
    return [el('h2', {}, 'รู ' + h.name),
      table([['แรงดัน', voltText(h.id) ? `${voltText(h.id)} เทียบขั้ว − ของ ${store.parts.find(isSource).name}` : !store.prefs.power ? 'ปิดไฟอยู่' : 'ยังไม่ต่อกับแหล่งจ่าย'], ['อยู่ใน', stripName(h.strip)], ['ต่อผ่านสายไปถึง', others.length ? others.map(stripName).join(', ') : 'ยังไม่มี'],
        ['เสียบอยู่', on.length ? on.map(([q, x, i]) => `${q.name} ${/^\d$|ปลาย/.test(pinNames(q)[i]) ? '' : 'ขา ' + pinNames(q)[i] + ' '}ที่ ${holeName(x)}`).join(', ') : 'ยังไม่มี']]),
      el('p', { className: 'note' }, 'แถบเหลืองบนแผ่นคือทุกรูที่ไฟถึงกันกับรูนี้')];
  }
  return [el('h2', {}, 'ยังไม่ได้เลือกอะไร'), el('p', {}, 'แตะอุปกรณ์เพื่อดูและแก้ค่า หรือแตะรูว่างเพื่อดูว่ารูนั้นต่อถึงไหนบ้าง')];
}

// ---------- แผงสอนต่อ ----------
function goStep(n) { ui.step = n; $('body').scrollTop = 0; drawUI(); redraw(); }
function guidePanel(issues) {
  const steps = makeGuide(store.geo, store.parts, store.sim);
  if (!steps.length) return [el('h2', {}, 'สอนต่อทีละขั้น'), el('p', {}, 'ยังไม่มีวงจร สร้างบนแผ่นหรือเปิดวงจรก่อน แล้วซิมจะแปลงเป็นขั้นตอนต่อของจริงให้'),
    el('button', { className: 'main', onclick: () => { loadText(JSON.stringify(EXAMPLES[0].data)); ui.step = 0; } }, 'เปิดวงจรตัวอย่าง')];
  const n = ui.step = Math.min(ui.step, steps.length - 1), s = steps[n], bad = issues.filter((i) => i.level !== 'info');
  return [el('div', { className: 'nav' }, el('button', { disabled: n === 0, onclick: () => goStep(n - 1) }, 'ก่อนหน้า'),
    el('button', { className: 'main', onclick: () => (n < steps.length - 1 ? goStep(n + 1) : goStep(0)) }, n < steps.length - 1 ? 'ขั้นต่อไป' : 'เริ่มใหม่')),
    el('p', { className: 'note' }, `ขั้น ${n + 1} จาก ${steps.length}`), el('h2', {}, s.title),
    s.rows.length ? table(s.rows) : null,
    s.check ? (issues.length ? el('ul', {}, issues.map((i) => el('li', {}, i.text))) : el('p', {}, 'ในซิมไม่พบจุดที่น่าสงสัย')) : null,
    !s.last && bad.length ? el('p', { className: 'care' }, `วงจรนี้มีจุดที่ต้องแก้ก่อนต่อตาม: ${bad[0].text}`) : null,
    el('h3', {}, 'เหตุผล'), s.note ? el('p', {}, s.note) : null, s.why.split('\n').map((t) => el('p', {}, t)), s.care ? el('p', { className: 'care' }, s.care) : null,
    el('ol', { className: 'steps' }, steps.map((x, i) => el('li', { className: i === n ? 'now' : i < n ? 'done' : '' }, el('button', { onclick: () => goStep(i) }, `${i + 1}. ${x.title}`))))];
}
function syncGuide() {
  const open = phone.matches ? ui.phoneOpen : ui.sideOpen;
  if (ui.tab !== 'guide' || !open || view.mode === 'place' || !store.parts.length) { view.guide = null; return; }
  const steps = makeGuide(store.geo, store.parts, store.sim), n = Math.min(ui.step, steps.length - 1);
  view.guide = { shown: new Set(steps.slice(0, n + 1).map((s) => s.id).filter(Boolean)), now: steps[n].id || null, live: !!steps[n].last };
}

// ---------- แผงกราฟ ----------
function graphPanel() {
  const slow = slowFactor(store.parts, store.prefs.speed), dyn = store.sim && store.sim.dynamic, list = plotted();
  const head = [el('h2', {}, 'กราฟตามเวลา')];
  if (!isDynamic(store.parts)) return [...head, el('p', {}, 'วงจรนี้เป็นไฟตรงล้วน ค่าจึงนิ่งและไม่มีอะไรให้วาด เพิ่มตัวเก็บประจุ ตัวเหนี่ยวนำ หรือเครื่องกำเนิดสัญญาณ แล้วกราฟจะเริ่มเดินเอง'),
    ...EXAMPLES.filter((x) => x.data.parts.some((p) => PARTS[p.type].dynamic)).map((x) => el('button', { className: 'issue', onclick: () => { loadText(JSON.stringify(x.data)); } }, el('b', {}, x.name), x.note))];
  if (!dyn) return [...head, el('p', {}, 'ปิดไฟอยู่ หรือยังไม่มีแหล่งจ่าย')];
  return [...head,
    el('div', { className: 'row' }, el('button', { onclick: () => { live.paused = !live.paused; drawUI(); } }, live.paused ? 'เดินต่อ' : 'หยุดภาพ'),
      el('button', { onclick: () => { live.paused = false; restartLive(); drawUI(); redraw(); } }, 'เริ่มใหม่จากศูนย์')),
    el('p', { className: 'note' }, `กราฟกว้าง ${fmtUnit(WINDOW / slow, 's')} ${slow === 1 ? 'เวลาเดินเท่าจริง' : slow > 1 ? `ช้ากว่าจริง ${slow.toLocaleString('en')} เท่า` : 'เร็วกว่าจริง 10 เท่า'}`),
    ...list.map((p) => {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.dataset.plot = p.id;
      s.setAttribute('role', 'img');
      s.setAttribute('aria-label', `กราฟของ ${p.name}`);
      s.onpointermove = (e) => { ui.probe = { id: p.id, x: e.offsetX }; drawPlots(); };
      s.onpointerleave = () => { ui.probe = null; drawPlots(); };
      return el('div', { className: 'plot' }, el('header', {}, el('b', {}, `${p.name} ${plotUnit(p) === 'A' ? 'กระแส' : 'แรงดัน'}`), el('span', {})), s, el('small', {}));
    }),
    el('label', { className: 'field' }, el('span', {}, 'ความเร็วของเวลา'),
      el('select', { onchange: (e) => { store.prefs.speed = SPEEDS[e.target.selectedIndex][0]; store.save(); clearLive(); store.solve(); drawUI(); } }, SPEEDS.map(([v, t]) => el('option', { selected: v === store.prefs.speed }, t)))),
    list.length ? el('button', { onclick: copyGraph }, 'คัดลอกตัวเลขเป็นตาราง') : el('p', {}, 'ยังไม่มีเส้นให้วาด ใส่มัลติมิเตอร์ หรือเลือกอุปกรณ์แล้วกด "แสดงในกราฟ"'),
    list.length ? el('p', { className: 'note', style: 'margin-top:10px' }, 'เพิ่มเส้นได้ด้วยมัลติมิเตอร์ หรือเลือกอุปกรณ์แล้วกด "แสดงในกราฟ"') : null];
}
function drawPlots() {
  const t = live.times;
  for (const s of document.querySelectorAll('[data-plot]')) {
    const p = store.part(s.dataset.plot), h = live.hist.get(s.dataset.plot), w = s.clientWidth, H = 112;
    if (!p || !h || t.length < 2 || !w) continue;
    const end = t.at(-1), span = WINDOW / slowFactor(store.parts, store.prefs.speed), unit = plotUnit(p);
    const from = Math.max(0, t.findIndex((x) => x >= end - span));
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < h.length; i++) if (!Number.isNaN(h[i])) { lo = Math.min(lo, h[i]); hi = Math.max(hi, h[i]); }
    if (lo > hi) continue;
    const a = Math.min(0, lo), b = Math.max(0, hi), pad = (b - a) * 0.12 || 1, y = (v) => H - 6 - ((v - a + pad / 2) / (b - a + pad)) * (H - 12), x = (q) => w - ((end - q) / span) * w;
    // หนึ่งพิกเซลเก็บจุดต่ำสุดและสูงสุด เส้นจึงไม่หายยอดเมื่อข้อมูลถี่
    let d = '', px = -1, mn = 0, mx = 0;
    const flush = () => { if (px >= 0) d += `${d ? 'L' : 'M'}${px} ${y(mn).toFixed(1)}${mn === mx ? '' : `L${px} ${y(mx).toFixed(1)}`}`; };
    for (let i = from; i < h.length; i++) {
      if (Number.isNaN(h[i])) continue;
      const q = Math.round(x(t[i]));
      if (q !== px) { flush(); px = q; mn = mx = h[i]; } else { mn = Math.min(mn, h[i]); mx = Math.max(mx, h[i]); }
    }
    flush();
    let mark = '', now = h.at(-1), label = 'ตอนนี้';
    if (ui.probe && ui.probe.id === p.id) {
      const at = end - ((w - ui.probe.x) / w) * span, i = t.findIndex((q) => q >= at);
      if (i >= from && !Number.isNaN(h[i])) {
        now = h[i];
        label = `ย้อนไป ${fmtUnit(end - t[i], 's')}`;
        mark = `<path d="M${ui.probe.x} 0V${H}" stroke="#566465"/><circle cx="${ui.probe.x}" cy="${y(now)}" r="4" fill="#1f5fbf" stroke="#fff" stroke-width="2"/>`;
      }
    }
    s.innerHTML = `<path d="M0 ${y(0)}H${w}" stroke="#aeb8b6"/>${[1, 2, 3, 4].map((k) => `<path d="M${(k * w) / 5} 0V${H}" stroke="#e6ebe9"/>`).join('')}<path d="${d}" fill="none" stroke="#1f5fbf" stroke-width="2" stroke-linejoin="round"/>${mark}`;
    s.previousSibling.lastChild.textContent = `${label} ${fmtUnit(now, unit)}`;
    s.nextSibling.textContent = `ต่ำสุด ${fmtUnit(lo, unit)} · สูงสุด ${fmtUnit(hi, unit)} · แกว่ง ${fmtUnit(hi - lo, unit)}`;
  }
}
async function copyGraph(e) {
  const list = plotted(), step = Math.max(1, Math.floor(live.times.length / 500));
  const rows = [['time_s', ...list.map((p) => `${p.name}_${plotUnit(p)}`)].join('\t')];
  for (let i = 0; i < live.times.length; i += step) rows.push([live.times[i], ...list.map((p) => live.hist.get(p.id)[i])].map((v) => (Number.isNaN(v) ? '' : Number(v.toPrecision(6)))).join('\t'));
  try { await navigator.clipboard.writeText(rows.join('\n')); e.target.textContent = 'คัดลอกแล้ว วางใน Excel ได้'; } catch { e.target.textContent = 'เบราว์เซอร์ไม่ให้คัดลอก'; }
}

// ---------- แผงตรวจ ----------
function checkPanel(issues) {
  return [el('h2', {}, 'ตรวจการต่อ'),
    el('p', { className: 'note' }, store.prefs.power ? 'ตรวจทั้งตำแหน่งที่เสียบและค่าที่คำนวณได้' : 'ปิดไฟอยู่ จึงตรวจเฉพาะตำแหน่งที่เสียบ'),
    !store.parts.length ? el('p', {}, 'ยังไม่มีอุปกรณ์บนแผ่น') : !issues.length ? el('p', {}, 'ไม่พบจุดที่น่าสงสัยจากกฎที่ตรวจได้ตอนนี้') : null,
    issues.map((i) => el('button', { className: 'issue ' + i.level, onclick: () => { if (i.id) { stopPlace(); view.selected = i.id; view.hole = null; centerOn(store.part(i.id)); drawUI(); } } }, el('b', {}, i.text), i.why))];
}

// ---------- แผงไฟล์ ----------
function loadText(text) {
  let raw = null;
  try { raw = JSON.parse(text); } catch { /* แจ้งด้านล่าง */ }
  stopPlace();
  const r = store.load(raw);
  ui.notice = !r ? 'เปิดไม่ได้ ข้อมูลนี้ไม่ใช่ไฟล์วงจรของซิมนี้' : r.dropped ? `เปิดแล้ว แต่ข้าม ${r.dropped} ชิ้นที่ข้อมูลไม่ถูกต้อง` : 'เปิดวงจรแล้ว กดย้อนกลับได้ถ้าอยากได้ของเดิม';
  if (r) { select(null); fit(!phone.matches); if (view.schem && view.other) { view.schem = false; fit(!phone.matches); view.other = { tx: view.tx, ty: view.ty, k: view.k }; view.schem = true; fit(); } }
  drawUI();
}
function filePanel() {
  const file = el('input', { type: 'file', id: 'file', accept: '.json,application/json', onchange: async (e) => { const f = e.target.files[0]; if (f) loadText(await f.text()); } });
  const box = el('textarea', { 'aria-label': 'ข้อความวงจร', placeholder: 'วางข้อความวงจรที่นี่' });
  return [el('h2', {}, 'ไฟล์วงจร'),
    ui.notice ? el('p', { role: 'status' }, el('b', {}, ui.notice)) : null,
    el('p', { className: 'note' }, store.saveOk ? 'งานล่าสุดเก็บในเบราว์เซอร์เครื่องนี้ให้อัตโนมัติ บันทึกเป็นไฟล์ไว้ด้วยถ้าไม่อยากให้หาย' : 'เบราว์เซอร์นี้ไม่ยอมให้เก็บงานอัตโนมัติ ต้องบันทึกเป็นไฟล์เอง'),
    el('div', { className: 'row' },
      el('button', { className: 'main', onclick: saveFile }, 'บันทึกเป็นไฟล์'), el('button', { onclick: () => file.click() }, 'เปิดไฟล์'),
      el('button', { onclick: () => { stopPlace(); store.change((c) => { c.parts = []; }); select(null); ui.notice = 'ล้างแผ่นแล้ว กดย้อนกลับได้'; drawUI(); } }, 'ล้างแผ่น')), file,
    el('h3', {}, 'ตัวอย่าง'),
    EXAMPLES.map((x) => el('button', { className: 'issue', onclick: () => loadText(JSON.stringify(x.data)) }, el('b', {}, x.name), x.note)),
    el('h3', {}, 'ส่งวงจรเป็นข้อความ'), el('p', { className: 'note' }, 'คัดลอกแล้ววางในแชทให้ Claude ดู หรือวางข้อความที่ได้มาเพื่อเปิด'),
    box, el('div', { className: 'row', style: 'margin-top:8px' },
      el('button', { onclick: async () => {
        const t = store.toFile();
        try { await navigator.clipboard.writeText(t); ui.notice = 'คัดลอกแล้ว'; drawUI(); } catch { box.value = t; box.select(); }
      } }, 'คัดลอกวงจรนี้'),
      el('button', { onclick: () => loadText(box.value) }, 'เปิดจากข้อความ'))];
}
function saveFile() {
  const a = el('a', { href: URL.createObjectURL(new Blob([store.toFile()], { type: 'application/json' })), download: 'breadboard.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  ui.notice = 'สั่งบันทึก breadboard.json แล้ว ดูในโฟลเดอร์ดาวน์โหลด ถ้าไม่มีไฟล์ ให้ใช้คัดลอกวงจรแทน';
  drawUI();
}

// ---------- แผงวิธีใช้ ----------
function helpPanel() {
  const li = (...x) => x.map((t) => el('li', {}, t));
  return [el('h2', {}, 'เริ่มต่อวงจร'),
    el('ol', {}, li('เลือกอุปกรณ์จากแผงอุปกรณ์', 'แตะรูแรก แล้วแตะรูที่สอง หรือลากจากรูหนึ่งไปอีกรู', 'แตะอุปกรณ์บนแผ่นเพื่อแก้ค่า สลับขา หรือลบ', 'เปิดแผงตรวจ ดูว่ามีจุดไหนต่อผิดหรือยังลอยอยู่', 'แตะอุปกรณ์หรือรูเพื่อดูแรงดันและกระแส หรือใช้มัลติมิเตอร์วัดเหมือนของจริง', 'เปิดแผงสอนต่อ เมื่อจะต่อลงแผ่นจริงทีละขั้น')),
    el('div', { className: 'row' }, el('button', { className: 'main', onclick: () => loadText(JSON.stringify(EXAMPLES[0].data)) }, 'เปิดวงจรตัวอย่าง')),
    el('h3', {}, 'อ่านผล'),
    el('ul', {}, li('จุดที่วิ่งคือทิศกระแสจาก + ไป − ยิ่งวิ่งเร็วกระแสยิ่งมาก', 'ตัวเลขในซิมเป็นค่าคาดหมาย ของจริงต่างได้ตามความคลาดเคลื่อนของอุปกรณ์ ใบงานที่ให้วัดจริงต้องจดค่าที่วัดเอง')),
    el('h3', {}, 'ข้างในเบรดบอร์ดต่อกันอย่างไร'),
    el('ul', {}, li('รู a–e ในเลขแถวเดียวกันต่อถึงกัน และ f–j ต่อถึงกันอีกชุด', 'ร่องกลางแยกสองฝั่งออกจากกัน', 'ราง + และ − ต่อถึงกันตามแนวยาว บางแผ่นขาดตรงกลาง ปรับได้ในตั้งค่า')),
    el('div', { className: 'row' }, el('button', { ...pressed(store.prefs.xray), onclick: () => setPref('xray', !store.prefs.xray) }, 'ส่องแถบโลหะข้างใน')),
    el('h3', {}, 'ย้ายและแก้'),
    el('ul', {}, li('ลากตัวอุปกรณ์เพื่อย้ายทั้งชิ้น', 'เลือกก่อน แล้วลากวงกลมที่ปลายขาเพื่อย้ายขาเดียว', 'ลากพื้นว่างเพื่อเลื่อนภาพ ใช้ล้อเมาส์หรือสองนิ้วเพื่อซูม')),
    el('h3', {}, 'วงจรที่เปลี่ยนตามเวลา'),
    el('ul', {}, li('ใส่ตัวเก็บประจุ ตัวเหนี่ยวนำ หรือเครื่องกำเนิดสัญญาณ แล้วเวลาจะเดินเอง ดูรูปคลื่นในแผงกราฟ', 'แตะปุ่มกดหรือสวิตช์ที่เลือกอยู่ซ้ำอีกครั้งเพื่อกดหรือเลื่อน')),
    el('h3', {}, 'ผังวงจร'),
    el('ul', {}, li('กด "ดูผังวงจร" ใต้แผ่น ซิมจะวาดผังจากที่ต่อไว้ให้เอง ใช้เทียบกับผังในใบงาน', 'เส้นบนสุดคือ + เส้นล่างสุดคือ − จุดดำคือเส้นที่ต่อกัน ถ้าตัดกันโดยไม่มีจุดแปลว่าไม่ต่อ', 'ผังมีไว้ดู ถ้าจะแก้การต่อให้กลับไปที่แผ่น ส่วนค่าอุปกรณ์แก้ได้ทั้งสองหน้า')),
    el('h3', {}, 'ปุ่มลัดบนคอม'),
    table([['Esc', 'เลิกวางหรือเลิกเลือก'], ['Delete', 'ลบที่เลือก'], ['R', 'สลับขา'], ['F', 'พอดีจอ'], ['V', 'สลับแผ่นกับผัง'], ['Ctrl+Z', 'ย้อนกลับ'], ['Ctrl+Y', 'ทำซ้ำ']])];
}

// ---------- แผงตั้งค่า ----------
function setPref(k, v) { store.prefs[k] = v; store.save(); drawUI(); redraw(); }
function setBoard(cfg) { const err = store.setBoard(cfg); ui.notice = err || ''; drawUI(); if (!err) fit(!phone.matches); }
function settingsPanel() {
  const b = store.circuit.board;
  const check = (text, note, on, set, disabled) => el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: on, disabled: !!disabled, onchange: (e) => set(e.target.checked) }), el('span', {}, text, el('small', {}, note)));
  return [el('h2', {}, 'ตั้งค่า'),
    ui.notice ? el('p', { role: 'status' }, el('b', {}, ui.notice)) : null,
    el('h3', {}, 'แผ่นเบรดบอร์ด'),
    el('div', { className: 'row' }, Object.entries(BOARD_SIZES).map(([k, s]) => el('button', { ...pressed(b.size === k), onclick: () => setBoard({ size: k }) }, s.label))),
    check('รางไฟขาดตรงกลาง', b.size === 'half' ? 'แผ่นครึ่งรางต่อกันตลอด จึงไม่ต้องตั้ง' : 'เปิดถ้าเส้นสีบนแผ่นจริงขาดช่วงตรงกลาง แล้วต้องใช้สายเชื่อมสองครึ่งเอง', b.split && b.size === 'full', (v) => setBoard({ split: v }), b.size === 'half'),
    el('h3', {}, 'การแสดงผล'),
    check('ชื่อและค่าอุปกรณ์', 'เช่น R1 470 Ω', store.prefs.labels, (v) => setPref('labels', v)),
    check('ส่องแถบโลหะข้างใน', 'เห็นว่ารูไหนต่อถึงกันทั้งแผ่น', store.prefs.xray, (v) => setPref('xray', v)),
    check('จุดวิ่งแสดงกระแส', 'วิ่งจาก + ไป − ตามทิศกระแสจริงในวงจร', store.prefs.flow, (v) => setPref('flow', v)),
    check('ไฮไลต์จุดต่อเมื่อชี้เมาส์', 'บนมือถือให้แตะรูแทน', store.prefs.hover, (v) => setPref('hover', v)),
    el('label', { className: 'field', style: 'margin-top:8px' }, el('span', {}, 'ความโค้งของสาย'),
      el('input', { type: 'range', min: 0, max: 100, step: 10, value: store.prefs.curve, oninput: (e) => { store.prefs.curve = Number(e.target.value); redraw(); }, onchange: (e) => setPref('curve', Number(e.target.value)) })),
    el('button', { onclick: () => { Object.assign(store.prefs, DEFAULT_PREFS); store.solve(); store.save(); setBoard(DEFAULT_BOARD); redraw(); } }, 'คืนค่าเริ่มต้น')];
}

// ---------- แถบคำแนะนำ ----------
function hintText() {
  if (ui.hint) return ui.hint;
  if (view.mode === 'place') {
    const d = PARTS[view.placeType];
    if (d.footprint) return `แตะรูที่จะวางขาซ้ายสุดของ${/^[A-Z]/.test(d.name) ? ' ' : ''}${d.name}${d.anchorRow ? ' (วางคร่อมร่องกลาง)' : ''}`;
    const leg = (i) => (/^\d|ปลาย/.test(d.pins[i]) ? (i ? 'อีกปลาย' : 'ปลายแรก') : 'ขา ' + d.pins[i]);
    return view.firstPin ? `แตะรูสำหรับ${leg(1)}ของ${/^[A-Z]/.test(d.name) ? ' ' : ''}${d.name}` : `แตะรูสำหรับ${leg(0)}ของ${/^[A-Z]/.test(d.name) ? ' ' : ''}${d.name} หรือลากไปอีกรู`;
  }
  if (view.schem && !view.guide && !view.selected && !view.hole) return store.parts.length ? 'ผังนี้วาดจากแผ่นเอง แตะอุปกรณ์หรือเส้นเพื่อดูค่า' : 'ยังไม่มีวงจร กดดูแผ่นแล้ววางอุปกรณ์ก่อน';
  if (view.guide) return view.guide.live ? 'เปิดไฟแล้ว เทียบค่ากับของจริง' : view.guide.now ? (view.schem ? 'ชิ้นที่เน้นสีเหลืองคือขั้นนี้ กดดูแผ่นเพื่อดูรูที่ต้องเสียบ' : 'เสียบตามรูที่มีป้ายสีน้ำเงิน แล้วกดขั้นต่อไป') : 'โหมดสอนต่อ: อุปกรณ์ที่ยังไม่ถึงขั้นจะจางไว้';
  const p = store.part(view.selected);
  if (view.schem && p && !view.guide) return `เลือก ${p.name} อยู่ แก้ค่าได้ในแผงข้อมูล${'on' in p.props ? ' แตะซ้ำเพื่อกดหรือเลื่อน' : ' ถ้าจะย้ายให้กดดูแผ่น'}`;
  if (view.schem && view.hole && !view.guide) return `เส้นนี้${voltText(view.hole) ? 'มีแรงดัน ' + voltText(view.hole) : 'ยังไม่มีแรงดันให้แสดง'}`;
  if (p && 'on' in p.props) return `แตะ ${p.name} อีกครั้งเพื่อกดหรือเลื่อน ลากเพื่อย้าย`;
  if (p && PARTS[p.type].footprint) return `เลือก ${p.name} อยู่ ลากเพื่อย้ายทั้งชิ้น`;
  if (p) return `เลือก ${p.name} อยู่ ลากเพื่อย้าย หรือลากวงกลมที่ปลายขา`;
  if (view.hole) return `${holeName(view.hole)} ${voltText(view.hole) ? 'แรงดัน ' + voltText(view.hole) + ' ' : ''}ต่อถึงทุกรูที่มีแถบเหลือง`;
  if (view.hover && store.parts.length) return `${holeName(view.hover)}${voltText(view.hover) ? ' แรงดัน ' + voltText(view.hover) : ''}`;
  return store.parts.length ? 'แตะอุปกรณ์เพื่อแก้ หรือแตะรูเพื่อดูว่าต่อถึงไหน' : 'เลือกอุปกรณ์แล้วแตะสองรูบนแผ่นเพื่อวาง';
}
let hintTimer = 0;
function warn(text) {
  ui.hint = text;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { ui.hint = null; drawHint(); }, 6000);
  drawHint();
  redraw();
}
function drawHint() {
  $('btn-schem').textContent = view.schem ? 'ดูแผ่น' : 'ดูผังวงจร';
  $('hint').classList.toggle('bad', !!ui.hint);
  $('hint-text').textContent = hintText();
  const p = store.part(view.selected), acts = [];
  if (view.mode === 'place') {
    if (view.firstPin) acts.push(el('button', { onclick: () => { view.firstPin = null; drawUI(); redraw(); } }, 'เริ่มใหม่'));
    acts.push(el('button', { className: 'main', onclick: stopPlace }, 'เสร็จ'));
  } else if (p && !view.guide) {
    if (!PARTS[p.type].conductor) acts.push(el('button', { onclick: () => flipPart(p.id) }, PARTS[p.type].footprint ? 'หมุน' : 'สลับขา'));
    acts.push(el('button', { className: 'danger', onclick: () => deletePart(p.id) }, 'ลบ'));
  }
  $('hint-actions').replaceChildren(...acts);
}

// ---------- รวม ----------
function drawUI() {
  syncGuide();
  const building = !!view.guide && !view.guide.live;
  redraw();
  const order = { error: 0, warn: 1, info: 2 };
  const issues = [...checkCircuit(store.geo, store.parts), ...(store.sim ? checkRatings(store.parts, store.sim) : [])].sort((a, b) => order[a.level] - order[b.level]), count = issues.filter((i) => i.level !== 'info').length;
  // บนคอมแผงอุปกรณ์อยู่ซ้ายตลอด แท็บอุปกรณ์มีเฉพาะมือถือ
  if (!phone.matches && ui.tab === 'parts') ui.tab = 'help';
  const cl = document.body.classList;
  cl.toggle('no-parts', !ui.partsOpen);
  cl.toggle('no-side', !ui.sideOpen);
  cl.toggle('m-parts', ui.phoneOpen && ui.tab === 'parts');
  cl.toggle('m-side', ui.phoneOpen && ui.tab !== 'parts');
  const open = phone.matches ? ui.phoneOpen : ui.sideOpen;
  $('tabs').replaceChildren(...TABS.filter((t) => !t.top).map((t) => {
    const b = el('button', { className: t.phone ? 'phone' : '', ...pressed(open && ui.tab === t.id), onclick: () => openTab(t.id, true) });
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${t.icon}</svg><span>${t.name}</span>`;
    if (t.id === 'check' && count) b.append(el('span', { className: 'badge' }, String(count)));
    return b;
  }));
  const tab = TABS.find((t) => t.id === ui.tab), keep = $('body').scrollTop;
  if (tab.draw) $('body').replaceChildren(...tab.draw(issues).flat(3).filter(Boolean));
  $('body').scrollTop = keep;
  document.querySelectorAll('.part').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === view.placeType)));
  $('btn-help').setAttribute('aria-pressed', String(open && ui.tab === 'help'));
  $('btn-parts').setAttribute('aria-pressed', String(ui.partsOpen));
  $('btn-power').textContent = building ? 'รอไฟ' : store.prefs.power ? 'ไฟเปิด' : 'ไฟปิด';
  $('btn-power').disabled = building;
  $('btn-power').setAttribute('aria-pressed', String(!building && store.prefs.power));
  $('btn-undo').disabled = !store.undoStack.length;
  $('btn-redo').disabled = !store.redoStack.length;
  drawHint();
}

view.onHint = warn;
view.onHover = () => { if (view.mode === 'select' && !view.selected && !view.hole) drawHint(); };
$('btn-power').onclick = () => { store.prefs.power = !store.prefs.power; store.solve(); setPref('power', store.prefs.power); };
view.onSelect = () => {
  ui.hint = null;
  // เลือกของบนแผ่น = อยากดูข้อมูลของมัน แต่ไม่เปิดแผงที่ผู้ใช้ปิดไว้
  if (view.selected || view.hole || view.mode === 'place') ui.tab = 'info';
  drawUI();
  redraw();
};
store.listeners.push(() => { ui.hint = null; drawUI(); redraw(); });
$('btn-help').onclick = () => openTab('help', true);
$('btn-parts').onclick = () => { ui.partsOpen = !ui.partsOpen; drawUI(); };
$('btn-undo').onclick = () => { view.firstPin = null; store.undo(); };
$('btn-redo').onclick = () => { view.firstPin = null; store.redo(); };
$('btn-schem').onclick = () => { if (view.mode === 'place') stopPlace(); setSchem(!view.schem); };
$('z-in').onclick = () => zoomAt(1.3);
$('z-out').onclick = () => zoomAt(1 / 1.3);
$('z-fit').onclick = () => fit();
addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  // ใช้ e.code เพื่อให้ปุ่มลัดทำงานแม้แป้นพิมพ์อยู่ภาษาไทย
  if (e.ctrlKey || e.metaKey) {
    if (e.code === 'KeyZ') { e.preventDefault(); view.firstPin = null; e.shiftKey ? store.redo() : store.undo(); }
    if (e.code === 'KeyY') { e.preventDefault(); view.firstPin = null; store.redo(); }
    return;
  }
  const p = store.part(view.selected);
  if (e.code === 'Escape') { if (view.firstPin) { view.firstPin = null; drawUI(); redraw(); } else if (view.mode === 'place') stopPlace(); else select(null); }
  else if (e.code === 'KeyF') fit();
  else if (e.code === 'KeyV') $('btn-schem').click();
  else if (p && (e.code === 'Delete' || e.code === 'Backspace')) deletePart(p.id);
  else if (p && e.code === 'KeyR' && !PARTS[p.type].conductor) flipPart(p.id);
});

store.restore();
store.solve();
buildParts();
drawUI();
fit(!phone.matches);
// แผงเปิดปิดทำให้พื้นที่เปลี่ยน: รักษาจุดกึ่งกลางเดิมไว้
let lastSize = svg.getBoundingClientRect();
new ResizeObserver(() => {
  const r = svg.getBoundingClientRect();
  if (!lastSize.width) fit(!phone.matches);
  else { view.tx += (r.width - lastSize.width) / 2; view.ty += (r.height - lastSize.height) / 2; }
  lastSize = r;
  redraw();
}).observe(svg);
phone.addEventListener('change', () => { drawUI(); fit(!phone.matches); });

// ---------- วงรอบเวลา ----------
let lastTick = 0, lastDraw = 0, lastCheck = 0, issueKey = '';
const calm = matchMedia('(prefers-reduced-motion:reduce)');
function tick(now) {
  const ms = lastTick ? now - lastTick : 16;
  lastTick = now;
  const building = view.guide && !view.guide.live;
  if (!building && advance(ms) && now - lastDraw > 80) {
    lastDraw = now;
    redraw();
    if (ui.tab === 'graph') drawPlots();
    const box = $('body').querySelector('.result'), p = store.part(view.selected);
    if (ui.tab === 'info' && box && p && view.mode === 'select') box.replaceWith(resultBox(p));
    if (!view.selected && !ui.hint) $('hint-text').textContent = hintText();
    // เตือนใหม่เมื่อรายการเปลี่ยนเท่านั้น และไม่รบกวนตอนกำลังพิมพ์
    if (now - lastCheck > 700) {
      lastCheck = now;
      const key = store.sim ? checkRatings(store.parts, store.sim).map((i) => i.text).join() : '';
      if (key !== issueKey && !$('body').contains(document.activeElement)) { issueKey = key; drawUI(); }
    }
  }
  if (!calm.matches) moveFlow(Math.min(ms, 50) / 1000);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
