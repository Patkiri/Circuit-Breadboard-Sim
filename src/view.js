// ภาพและการสัมผัส: วาดแผ่น อุปกรณ์ ซูม เลื่อน วาง ย้าย
const view = {
  tx: 0, ty: 0, k: 1,
  mode: 'select', placeType: null, placeProps: {}, firstPin: null,
  schem: false, other: null, // กำลังดูผัง และมุมมองที่เก็บไว้ของอีกฝั่ง
  guide: null, // { shown: Set ของ id ที่ต่อแล้ว, now: id ขั้นนี้, live: เปิดไฟแล้วหรือยัง }
  selected: null, hole: null, hover: null, cursor: null, drag: null,
  onSelect() {}, onHint() {}, onHover() {},
};
// ระหว่างสอนต่อยังไม่เปิดไฟ จึงไม่แสดงผลคำนวณจนถึงขั้นท้าย
const shownResult = (id) => (view.guide && !view.guide.live ? undefined : store.part(id) && store.part(id).type === 'meter' ? readMeter(store.part(id)) : store.result(id));
const svg = document.getElementById('svg');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LEFT = -0.6 * U;
const boardW = () => (store.geo.cols + 2.2) * U;

svg.innerHTML = `
<defs>
  <linearGradient id="abs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8f7f2"/><stop offset="1" stop-color="#e8e7e0"/></linearGradient>
  <linearGradient id="case" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a5358"/><stop offset="1" stop-color="#2d3438"/></linearGradient>
  ${Object.entries(LED_COLORS).map(([k, c]) => `<radialGradient id="glow-${k}"><stop offset=".25" stop-color="${c[1]}" stop-opacity=".95"/><stop offset="1" stop-color="${c[1]}" stop-opacity="0"/></radialGradient>`).join('')}
  <pattern id="mat" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="#fff" stroke-opacity=".09" stroke-width="1.2"/></pattern>
</defs>
<g id="world"><rect x="-6000" y="-6000" width="12000" height="12000" fill="url(#mat)"/>
<g id="l-board"></g><g id="l-xray"></g><g id="l-net"></g><g id="l-parts"></g><g id="l-top"></g><g id="l-schem"></g></g>`;
const L = Object.fromEntries(['world', 'l-board', 'l-xray', 'l-net', 'l-parts', 'l-top', 'l-schem'].map((i) => [i.replace('l-', ''), document.getElementById(i)]));

// ---------- วาด ----------
let boardKey = '';
function drawBoard() {
  const key = JSON.stringify(store.circuit.board);
  if (key === boardKey) return;
  boardKey = key;
  const g = store.geo, w = boardW(), top = -1.7 * U, h = 22.4 * U;
  let holes = '', rims = '';
  for (const p of g.holes.values()) {
    holes += `M${p.x - 3.4} ${p.y - 3.4}h6.8v6.8h-6.8z`;
    rims += `M${p.x - 4.6} ${p.y + 4.6}h9.2v-9.2`;
  }
  let t = '';
  for (let c = 1; c <= g.cols; c++) if (c === 1 || c % 5 === 0)
    t += `<text x="${c * U}" y="${3 * U + 4}">${c}</text><text x="${c * U}" y="${16 * U + 6}">${c}</text>`;
  for (const [r, y] of Object.entries(ROW_Y))
    t += `<text x="${0.1 * U}" y="${y * U + 5}">${r}</text><text x="${(g.cols + 0.9) * U}" y="${y * U + 5}">${r}</text>`;
  let rails = '';
  for (const [r, y] of Object.entries(RAIL_Y)) {
    const pos = r[1] === '+', col = pos ? '#cf3730' : '#2a62b8', ly = (y + (pos ? -0.55 : 0.55)) * U;
    const xs = [...g.holes.values()].filter((q) => q.id.startsWith(r)).map((q) => q.x);
    const a = xs[0] - 10, b = xs.at(-1) + 10, m = (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2;
    rails += `<path d="M${a} ${ly}H${g.split ? m - 13 : b}${g.split ? `M${m + 13} ${ly}H${b}` : ''}" stroke="${col}" stroke-width="2"/>`;
    for (const x of [a - 9, b + 9]) rails += `<text x="${x}" y="${y * U + 6}" fill="${col}" font-size="18" font-weight="700">${pos ? '+' : '−'}</text>`;
  }
  L.board.innerHTML = `<rect x="${LEFT + 5}" y="${top + 9}" width="${w}" height="${h}" rx="7" fill="#000" opacity=".22"/>
    <rect x="${LEFT}" y="${top}" width="${w}" height="${h}" rx="7" fill="url(#abs)" stroke="#bdbcb3"/>
    <rect x="${LEFT}" y="${9 * U}" width="${w}" height="${U}" fill="#d3d2ca"/><path d="M${LEFT} ${9 * U}h${w}" stroke="#aeada4"/>
    <path d="M${LEFT} ${2.3 * U}h${w}M${LEFT} ${16.7 * U}h${w}" stroke="#cbcac1"/>
    ${rails}<g fill="#76766f" font-size="15" text-anchor="middle">${t}</g>
    <path d="${rims}" fill="none" stroke="#fff"/><path d="${holes}" fill="#33352f"/>`;
}

const pinXY = (h) => { const p = store.geo.holes.get(h); return [p.x, p.y]; };
function wirePath(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const s = Math.min(1.8 * U, len * 0.3) * (store.prefs.curve / 100) * (dx < 0 || (dx === 0 && dy > 0) ? 1 : -1);
  return `M${a[0]} ${a[1]}Q${(a[0] + b[0]) / 2 - (dy / len) * s} ${(a[1] + b[1]) / 2 + (dx / len) * s} ${b[0]} ${b[1]}`;
}
const benchTerm = (p, i) => [p.pos[0] + (i ? 92 : 44), p.pos[1] + 82];
function benchPath(p, i, to) {
  const [x, y] = benchTerm(p, i), dy = Math.min(140, Math.max(35, Math.abs(to[1] - y) * 0.5));
  return `M${x} ${y}C${x} ${y + dy} ${to[0]} ${to[1] - dy} ${to[0]} ${to[1]}`;
}
const cable = (d, color, sel, w = 7) => (sel ? `<path d="${d}" fill="none" stroke="#ffd34d" stroke-width="${w + 8}" stroke-linecap="round"/>` : '') +
  `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="${w + 1.6}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.8" stroke-linecap="round"/>`;
const tip = ([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#aab1b6" stroke="#23282b"/>`;

function drawPart(p, pts, ghost) {
  const def = PARTS[p.type], sel = !ghost && p.id === (view.guide ? view.guide.now : view.selected), r = ghost ? undefined : shownResult(p.id);
  if (p.type === 'wire') return cable(wirePath(pts[0], pts[1]), wireColor(p), sel) + pts.map(tip).join('');
  if (def.bench) return pts.map((q, i) => cable(benchPath(p, i, q), i ? '#2b2d30' : '#d3302f', sel) + tip(q)).join('') + drawBench(p, sel, r);
  const a = pts[0], b = pts[def.axis || 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const box = [Math.min(...pts.map((q) => q[0])) - 15, Math.min(...pts.map((q) => q[1])) - 15, Math.max(...pts.map((q) => q[0])) + 15, Math.max(...pts.map((q) => q[1])) + 15];
  const ring = sel && def.footprint ? `<rect x="${box[0]}" y="${box[1]}" width="${box[2] - box[0]}" height="${box[3] - box[1]}" rx="8" fill="#ffd34d" opacity=".75"/>` : '';
  const glow = sel && !def.footprint ? `<path d="M0 0H${len}" stroke="#ffd34d" stroke-width="28" stroke-linecap="round" opacity=".75"/>` : '';
  return ring + `<g transform="translate(${a[0]} ${a[1]}) rotate(${ang})">${glow}${def.draw(len, p.props, r)}</g>` + pts.map(tip).join('');
}
// จุดวิ่งตามทิศกระแส (จาก + ไป −) ยิ่งกระแสมากยิ่งวิ่งเร็ว
function flow(d, i) {
  return Math.abs(i) < 5e-6 ? '' : `<path d="${d}" class="flow" data-i="${i}"/>`;
}
// เลื่อนจุดด้วยตัวนับกลาง เพื่อให้วิ่งต่อเนื่องแม้ภาพถูกวาดใหม่ระหว่างเดินเวลา
const phases = new Map();
function moveFlow(dt) {
  for (const n of L.world.querySelectorAll('.flow')) {
    const key = n.dataset.key, i = Number(n.dataset.i), v = 16 / Math.min(4, Math.max(0.25, 0.9 * Math.pow(Math.abs(i) / 0.01, -0.45)));
    const x = ((phases.get(key) || 0) - Math.sign(i) * v * dt) % 16;
    phases.set(key, x);
    n.style.strokeDashoffset = x.toFixed(2);
  }
}
function drawFlow(p, pts) {
  let k = 0;
  return pathsFlow(p, pts).replace(/data-i/g, () => `data-key="${p.id}:${k}" style="stroke-dashoffset:${(phases.get(`${p.id}:${k++}`) || 0).toFixed(2)}" data-i`);
}
function pathsFlow(p, pts) {
  if (PARTS[p.type].footprint) return '';
  const r = shownResult(p.id);
  if (!r) return '';
  if (PARTS[p.type].bench) {
    // แหล่งจ่าย: กระแสออกจากขั้ว + กลับเข้าขั้ว − ส่วนมิเตอร์กลับกัน
    const out = isSource(p) ? r.i : -r.i;
    return flow(benchPath(p, 0, pts[0]), out) + flow(benchPath(p, 1, pts[1]), -out);
  }
  return flow(p.type === 'wire' ? wirePath(pts[0], pts[1]) : `M${pts[0]}L${pts[1]}`, r.i);
}
function drawBench(p, sel, r) {
  const [x, y] = p.pos, [big, small] = PARTS[p.type].screen(p.props, r), meter = p.type === 'meter';
  const shell = meter ? '#d9a522' : p.type === 'gen' ? '#2f5276' : 'url(#case)', ink = meter ? '#241c05' : '#dfe5e6', lcd = meter ? '#c9d6c2' : '#10201a', seg = meter ? '#1c2a1d' : '#7df0b0';
  return `<g transform="translate(${x} ${y})">
    <rect x="3" y="6" width="150" height="104" rx="8" fill="#000" opacity=".25"/>
    <rect width="150" height="104" rx="8" fill="${shell}" stroke="${sel ? '#ffd34d' : '#1a1e20'}" stroke-width="${sel ? 4 : 1}"/>
    <rect x="10" y="10" width="130" height="40" rx="4" fill="${lcd}"/>
    <text x="18" y="31" font-size="21" fill="${seg}" font-weight="600">${esc(big)}</text>
    <text x="18" y="45" font-size="12" fill="${seg}">${esc(small)}</text>
    <text x="10" y="67" font-size="13" fill="${ink}">${esc(p.name)}</text>
    <circle cx="44" cy="82" r="10" fill="#d3302f" stroke="#000"/><circle cx="92" cy="82" r="10" fill="#17191a" stroke="#777"/>
    ${meter ? '' : '<text x="64" y="88" font-size="18" fill="#fff" text-anchor="middle">+</text><text x="112" y="88" font-size="18" fill="#fff" text-anchor="middle">−</text>'}</g>`;
}
function drawLabel(p, pts, taken) {
  const def = PARTS[p.type];
  if (!store.prefs.labels || def.bench || p.type === 'wire') return '';
  const a = pts[0], b = pts[def.axis || 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, flat = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  const off = def.labelOff || (/led|cap/.test(p.type) ? 34 : 25);
  const txt = p.name + (def.summary ? ' ' + def.summary(p.props) : '');
  // ซูมออกแล้วตัวหนังสือต้องยังอ่านได้ จึงขยายสวนกับการซูม (มีเพดานไม่ให้บังแผ่น)
  const fs = Math.min(20, Math.max(13, 12 / view.k)), w = txt.length * fs * 0.56 + 8;
  const x = flat ? mx : mx + off - 8 + w / 2;
  let y = flat ? my - off + 9 - (fs - 13) / 2 : my + 4;
  // ชนป้ายอื่นให้ย้ายลงใต้อุปกรณ์
  const hit = (yy) => taken.some((t) => Math.abs(t.x - x) < (t.w + w) / 2 && Math.abs(t.y - yy) < fs * 1.3);
  if (flat && hit(y)) y = my + off + fs * 0.45;
  taken.push({ x, y, w });
  return `<rect x="${x - w / 2}" y="${y - fs * 0.95}" width="${w}" height="${fs * 1.3}" rx="4" fill="#fbfbf8" fill-opacity=".93"/><text x="${x}" y="${y}" font-size="${fs}" text-anchor="middle" class="lb">${esc(txt)}</text>`;
}

function render() {
  drawBoard();
  const g = store.geo;
  L.world.setAttribute('transform', `translate(${view.tx} ${view.ty}) scale(${view.k})`);
  if (view.selected && !store.part(view.selected)) view.selected = null;
  if (view.hole && !g.holes.has(view.hole)) view.hole = null;
  if (view.hover && !g.holes.has(view.hover)) view.hover = null;

  for (const k of ['board', 'xray', 'net', 'parts', 'top']) L[k].style.display = view.schem ? 'none' : '';
  L.schem.style.display = view.schem ? '' : 'none';
  if (view.schem) {
    L.parts.innerHTML = '';
    L.schem.innerHTML = drawSchem(layoutSchem(g, store.parts), shownResult, (p) => view.guide && !view.guide.shown.has(p.id));
    return;
  }
  L.schem.innerHTML = '';
  L.xray.innerHTML = store.prefs.xray ? [...g.strips.values()].map((hs) => {
    const a = hs[0], b = hs.at(-1);
    return `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="${/^[TB]\+/.test(a.id) ? '#d3302f' : /^[TB]-/.test(a.id) ? '#2467c9' : '#c08a2c'}" stroke-width="13" stroke-linecap="round" opacity=".42"/>`;
  }).join('') : '';

  const nets = makeNets(g, store.parts);
  const focus = view.hole || (store.prefs.hover && !view.drag ? view.hover : null);
  L.net.innerHTML = focus ? nets.strips(nets.of(focus)).map((s) => {
    const hs = g.strips.get(s);
    return `<path d="M${hs[0].x} ${hs[0].y}L${hs.at(-1).x} ${hs.at(-1).y}" stroke="#ffc420" stroke-width="16" stroke-linecap="round" opacity=".5"/>`;
  }).join('') + (view.hole ? `<circle cx="${pinXY(view.hole)[0]}" cy="${pinXY(view.hole)[1]}" r="8" fill="none" stroke="#1f5fbf" stroke-width="3"/>` : '') : '';

  const d = view.drag && view.drag.preview;
  const order = (p) => (PARTS[p.type].bench ? 2 : p.type === 'wire' ? 1 : 0);
  let html = '', labels = '', flows = '';
  const taken = [], later = (p) => view.guide && !view.guide.shown.has(p.id);
  for (const p of [...store.parts].sort((a, b) => order(a) - order(b))) {
    const moving = d && d.id === p.id;
    const q = moving && d.pos ? { ...p, pos: d.pos } : p;
    const pts = moving && d.pts ? d.pts : p.pins.map(pinXY);
    const xs = pts.map((t) => t[0]), ys = pts.map((t) => t[1]);
    const hit = PARTS[p.type].footprint ? `<rect x="${Math.min(...xs) - 12}" y="${Math.min(...ys) - 12}" width="${Math.max(...xs) - Math.min(...xs) + 24}" height="${Math.max(...ys) - Math.min(...ys) + 24}" class="hit box"/>`
      : PARTS[p.type].bench
      ? pts.map((t, i) => `<path d="${benchPath(q, i, t)}" class="hit"/>`).join('')
      : `<path d="${p.type === 'wire' ? wirePath(pts[0], pts[1]) : `M${pts[0]}L${pts[1]}`}" class="hit${p.type === 'wire' ? '' : ' fat'}"/>`;
    html += `<g data-id="${p.id}" opacity="${moving && d.error ? 0.45 : later(p) ? 0.1 : 1}">${drawPart(q, pts)}${hit}</g>`;
    if (!later(p)) labels += drawLabel(q, pts, taken);
    if (store.prefs.flow && !moving) flows += drawFlow(q, pts);
  }
  L.parts.innerHTML = html + `<g pointer-events="none">${flows}${labels}</g>`;

  let topHtml = '';
  const now = view.guide && store.part(view.guide.now);
  if (now) topHtml += now.pins.map((h, i) => {
    if (PARTS[now.type].footprint) return i && i !== PARTS[now.type].axis ? '' : callout(h, false, pinXY(h)[1] >= pinXY(now.pins.at(-1))[1] && i > 0);
    return callout(h, false, i > 0 && Math.abs(pinXY(h)[0] - pinXY(now.pins[0])[0]) * view.k < 110);
  }).join('');
  const sel = !view.guide && store.part(view.selected);
  if (sel && view.mode === 'select' && !PARTS[sel.type].footprint) {
    const pts = d && d.pts ? d.pts : sel.pins.map(pinXY);
    topHtml += pts.map((q, i) => `<circle data-lead="${i}" cx="${q[0]}" cy="${q[1]}" r="9" fill="#fff" fill-opacity=".55" stroke="#1f5fbf" stroke-width="3" style="cursor:grab"/>`).join('');
  }
  if (d && d.target) topHtml += callout(d.target, d.error);
  if (view.mode === 'place') {
    const c = view.cursor && g.holes.get(view.cursor);
    if (PARTS[view.placeType].footprint) {
      const pins = c && footprintPins(g, view.placeType, c.id), err = c && store.pinError(view.placeType, pins || [null]);
      if (pins) topHtml += `<g opacity="${err ? 0.35 : 0.75}">${drawPart({ type: view.placeType, name: '', pins, props: cleanProps(view.placeType, view.placeProps) }, pins.map(pinXY), true)}</g>`;
      if (c) topHtml += callout(pins ? pins[0] : c.id, err);
    } else if (view.firstPin) {
      const a = pinXY(view.firstPin);
      topHtml += `<circle cx="${a[0]}" cy="${a[1]}" r="9" fill="none" stroke="#1f5fbf" stroke-width="3"/>`;
      if (c && c.id !== view.firstPin) {
        const pins = [view.firstPin, c.id], err = store.pinError(view.placeType, pins);
        const ghost = { type: view.placeType, name: nextName(store.parts, view.placeType), pins, props: cleanProps(view.placeType, view.placeProps), pos: benchPos(store.parts) };
        topHtml += `<g opacity="${err ? 0.35 : 0.75}">${drawPart(ghost, pins.map(pinXY), true)}</g>` + callout(c.id, err);
      }
    } else if (c) topHtml += callout(c.id, store.occupant(c.id));
  }
  L.top.innerHTML = topHtml;
}
// ป้ายชื่อรูที่กำลังชี้ ลอยเหนือปลายนิ้วเพื่อไม่ให้นิ้วบัง
function callout(hole, bad, below) {
  const h = store.geo.holes.get(hole), k = 1 / view.k, col = bad ? '#b3261e' : '#1f5fbf';
  const w = (h.name.length * 8.5 + 20) * k, up = (below ? -38 : view.touch && !view.guide ? 62 : 34) * k;
  return `<g pointer-events="none"><circle cx="${h.x}" cy="${h.y}" r="${Math.max(8, 9 * k)}" fill="none" stroke="${col}" stroke-width="${2.5 * k}"/>
    <rect x="${h.x - w / 2}" y="${h.y - up - 13 * k}" width="${w}" height="${26 * k}" rx="${6 * k}" fill="${col}"/>
    <text x="${h.x}" y="${h.y - up + 5 * k}" font-size="${15 * k}" text-anchor="middle" fill="#fff" font-weight="600">${esc(h.name)}</text></g>`;
}
let queued = false;
function redraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; render(); });
}

// ---------- มุมมอง ----------
function fit(whole = true) {
  const r = svg.getBoundingClientRect();
  if (!r.width || !r.height) return;
  let x0 = LEFT, x1 = LEFT + boardW(), y0 = -1.7 * U, y1 = 20.7 * U;
  for (const p of store.parts) if (p.pos) {
    x0 = Math.min(x0, p.pos[0]); x1 = Math.max(x1, p.pos[0] + 150);
    y0 = Math.min(y0, p.pos[1]); y1 = Math.max(y1, p.pos[1] + 110);
  }
  if (view.schem) { [x0, y0, x1, y1] = layoutSchem(store.geo, store.parts).box; whole = true; }
  const m = 14, ky = (r.height - 2 * m) / (y1 - y0), kx = (r.width - 2 * m) / (x1 - x0);
  // จอแคบ: เปิดมาให้รูใหญ่พอแตะได้ก่อน กดพอดีจอถ้าอยากเห็นทั้งแผ่น
  view.k = whole ? Math.min(kx, ky, view.schem ? 1.6 : 9) : Math.min(ky, 1.2);
  view.tx = whole ? (r.width - (x0 + x1) * view.k) / 2 : m - x0 * view.k;
  view.ty = (r.height - (y0 + y1) * view.k) / 2;
  redraw();
}
function zoomAt(f, cx, cy) {
  const r = svg.getBoundingClientRect();
  if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
  const k = Math.min(5, Math.max(0.15, view.k * f));
  view.tx = cx - ((cx - view.tx) * k) / view.k;
  view.ty = cy - ((cy - view.ty) * k) / view.k;
  view.k = k;
  redraw();
}
// แหล่งจ่ายวางนอกแผ่น ถ้าอยู่นอกจอให้ย่อภาพจนเห็น
function showBench(p) {
  const r = svg.getBoundingClientRect(), x = p.pos[0] * view.k + view.tx, y = p.pos[1] * view.k + view.ty;
  if (x < 0 || y < 0 || x + 150 * view.k > r.width || y + 110 * view.k > r.height) fit(r.width > r.height);
}
// สลับแผ่นกับผัง แต่ละฝั่งจำตำแหน่งซูมของตัวเอง
function setSchem(on) {
  if (view.schem === on) return;
  const keep = { tx: view.tx, ty: view.ty, k: view.k };
  view.schem = on;
  view.hover = null;
  if (on) { view.other = keep; fit(); } else Object.assign(view, view.other);
  view.onSelect();
}
function centerOn(p) {
  if (view.schem) return redraw();
  const r = svg.getBoundingClientRect(), pts = p.pins.map(pinXY);
  const x = pts.reduce((s, q) => s + q[0], 0) / pts.length, y = pts.reduce((s, q) => s + q[1], 0) / pts.length;
  const sx = x * view.k + view.tx, sy = y * view.k + view.ty;
  if (sx < 40 || sy < 40 || sx > r.width - 40 || sy > r.height - 40) { view.tx = r.width / 2 - x * view.k; view.ty = r.height / 2 - y * view.k; }
  redraw();
}

// ---------- คำสั่ง ----------
function startPlace(type, props) {
  setSchem(false);
  Object.assign(view, { mode: 'place', placeType: type, placeProps: props || {}, firstPin: null, selected: null, hole: null, cursor: null });
  svg.classList.add('placing');
  view.onSelect();
}
function stopPlace() {
  Object.assign(view, { mode: 'select', placeType: null, firstPin: null, cursor: null });
  svg.classList.remove('placing');
  view.onSelect();
}
function select(id) { view.selected = id; view.hole = null; view.onSelect(); }
function flipPart(id) { store.change(() => { const p = store.part(id); p.pins = flipPins(p.type, p.pins); }); }
function deletePart(id) {
  store.change((c) => { c.parts = c.parts.filter((p) => p.id !== id); });
  select(null);
}
// แตะซ้ำที่สวิตช์ซึ่งเลือกอยู่ = กดหรือเลื่อน
function toggleSwitch(p) { store.change(() => { store.part(p.id).props.on = !p.props.on; }); }
function tapHole(hole) {
  if (PARTS[view.placeType].footprint) {
    const pins = footprintPins(store.geo, view.placeType, hole);
    const err = pins ? store.pinError(view.placeType, pins) : PARTS[view.placeType].anchorRow ? `${PARTS[view.placeType].name}ต้องวางคร่อมร่องกลาง แตะที่แถว a–j และเผื่อที่ด้านขวา` : 'ที่ไม่พอสำหรับทุกขา ลองแตะรูอื่น';
    if (err) return view.onHint(err);
    const part = store.addPart(view.placeType, pins, view.placeProps);
    stopPlace();
    return select(part.id);
  }
  if (!view.firstPin) {
    const o = store.occupant(hole);
    if (o) return view.onHint(`${store.geo.holes.get(hole).name} มี ${o.name} เสียบอยู่แล้ว ใช้รูอื่นในแถวเดียวกันแทนได้`);
    view.firstPin = hole;
    return view.onSelect();
  }
  if (hole === view.firstPin) return;
  const pins = [view.firstPin, hole], err = store.pinError(view.placeType, pins);
  if (err) return view.onHint(err);
  const type = view.placeType, part = store.addPart(type, pins, view.placeProps);
  view.firstPin = null;
  if (PARTS[type].repeat) view.onSelect();
  else { stopPlace(); select(part.id); }
  if (PARTS[type].bench) showBench(part);
}

// ---------- เมาส์และนิ้ว ----------
const pointers = new Map();
let pinch = null;
const local = (e) => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const world = ([x, y]) => [(x - view.tx) / view.k, (y - view.ty) / view.k];
// นิ้วแม่นน้อยกว่าเมาส์ จึงยอมให้คลาดได้มากกว่าเมื่อซูมไกล
const holeAt = (w) => store.geo.nearest(w[0], w[1], Math.min(1.45 * U, Math.max(0.72 * U, (view.touch ? 20 : 8) / view.k)));

svg.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  view.touch = e.pointerType !== 'mouse';
  try { svg.setPointerCapture(e.pointerId); } catch { /* ตัวชี้หลุดไปแล้ว */ }
  const s = local(e), w = world(s);
  pointers.set(e.pointerId, s);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    view.drag = null; view.cursor = null;
    return redraw();
  }
  if (pointers.size > 2 || pinch) return;
  const pan = { kind: 'pan', s, tx: view.tx, ty: view.ty };
  if (e.button === 1 || e.button === 2) { view.drag = pan; return; }
  if (view.schem) {
    const part = e.target.closest('[data-id]'), net = e.target.closest('[data-net]');
    view.drag = { ...pan, pick: part && part.dataset.id, hole: net && net.dataset.net };
    return;
  }
  const near = holeAt(w), hole = near && near.id;
  if (view.mode === 'place') {
    view.drag = hole ? { kind: 'place', s, start: hole, had: view.firstPin } : pan;
    view.cursor = hole;
    return redraw();
  }
  const sel = store.part(view.selected);
  if (sel && !PARTS[sel.type].footprint) {
    const reach = Math.max(10, (view.touch ? 22 : 11) / view.k);
    const ds = sel.pins.map((h) => { const q = pinXY(h); return Math.hypot(q[0] - w[0], q[1] - w[1]); });
    const i = ds.indexOf(Math.min(...ds));
    if (ds[i] <= reach) { view.drag = { kind: 'lead', s, id: sel.id, i }; return; }
  }
  const el = e.target.closest('[data-id]');
  view.drag = el ? { kind: 'part', s, w, id: el.dataset.id, again: el.dataset.id === view.selected } : { ...pan, hole };
});

svg.addEventListener('pointermove', (e) => {
  const s = local(e), w = world(s), d = view.drag;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, s);
  if (pinch) {
    if (pointers.size < 2) return;
    const [a, b] = [...pointers.values()];
    const n = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    view.tx += n.x - pinch.x; view.ty += n.y - pinch.y;
    zoomAt(n.d / Math.max(1, pinch.d), n.x, n.y);
    pinch = n;
    return;
  }
  const near = view.schem ? null : holeAt(w), hole = near ? near.id : null;
  if (!d) {
    if (e.pointerType === 'mouse' && hole !== view.hover) { view.hover = hole; view.onHover(); redraw(); }
    if (view.mode === 'place' && e.pointerType === 'mouse' && hole !== view.cursor) { view.cursor = hole; redraw(); }
    return;
  }
  if (!d.moved && Math.hypot(s[0] - d.s[0], s[1] - d.s[1]) < (view.touch ? 9 : 4)) return;
  d.moved = true;
  if (d.kind === 'pan') {
    view.tx = d.tx + s[0] - d.s[0]; view.ty = d.ty + s[1] - d.s[1];
    svg.classList.add('panning');
  } else if (d.kind === 'place') {
    // ลากจากรูหนึ่งไปอีกรู = วางทั้งสองขาในครั้งเดียว
    if (!PARTS[view.placeType].footprint && !view.firstPin && hole && hole !== d.start && !store.occupant(d.start)) view.firstPin = d.start;
    view.cursor = hole;
  } else if (d.kind === 'lead') {
    const p = store.part(d.id), pins = p.pins.map((h, i) => (i === d.i ? hole : h));
    d.pins = pins;
    d.preview = { id: p.id, target: hole, error: store.pinError(p.type, pins, p.id), pts: pins.map((h, i) => (i === d.i && !hole ? w : pinXY(h))) };
  } else if (d.kind === 'part') {
    const p = store.part(d.id), dx = w[0] - d.w[0], dy = w[1] - d.w[1];
    if (view.selected !== p.id) select(p.id);
    if (p.pos) d.preview = { id: p.id, pos: [Math.round(p.pos[0] + dx), Math.round(p.pos[1] + dy)] };
    else {
      const c = Math.round(dx / U), r = Math.round(dy / U);
      const pins = p.pins.map((h) => { const q = store.geo.holes.get(h), t = store.geo.at(q.col + c, q.row + r); return t && t.id; });
      d.pins = pins;
      d.preview = { id: p.id, target: pins[0], error: store.pinError(p.type, pins, p.id), pts: p.pins.map((h) => { const q = pinXY(h); return [q[0] + c * U, q[1] + r * U]; }) };
    }
  }
  redraw();
});

function endPointer(e, cancelled) {
  if (!pointers.delete(e.pointerId)) return;
  svg.classList.remove('panning');
  if (pinch) { if (!pointers.size) pinch = null; return; }
  const d = view.drag;
  view.drag = null;
  if (!d) return;
  if (cancelled) { if (d.kind === 'place') { view.firstPin = d.had; view.cursor = null; } return redraw(); }
  if (d.kind === 'place') {
    const hole = view.cursor;
    if (view.touch) view.cursor = null;
    if (hole) tapHole(hole);
    else view.onHint('ปล่อยนอกรู ลองแตะที่รูอีกครั้ง');
  } else if (d.kind === 'pan') {
    const p = !d.moved && d.pick && store.part(d.pick);
    if (p) { if (p.id === view.selected && 'on' in p.props) toggleSwitch(p); else select(p.id); }
    else if (!d.moved) { view.selected = null; view.hole = d.hole === view.hole ? null : d.hole || null; view.onSelect(); }
  } else if (!d.moved) { if (d.again && d.kind === 'part' && 'on' in store.part(d.id).props) toggleSwitch(store.part(d.id)); else select(d.id); }
  else if (d.preview.error) view.onHint(d.preview.error);
  else store.change(() => { const p = store.part(d.id); if (d.preview.pos) p.pos = d.preview.pos; else p.pins = d.pins; });
  redraw();
}
svg.addEventListener('pointerup', (e) => endPointer(e, false));
svg.addEventListener('pointercancel', (e) => endPointer(e, true));
svg.addEventListener('pointerleave', () => { if (!view.drag) { view.hover = null; view.cursor = null; view.onHover(); redraw(); } });
svg.addEventListener('contextmenu', (e) => e.preventDefault());
svg.addEventListener('wheel', (e) => { e.preventDefault(); const s = local(e); zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), s[0], s[1]); }, { passive: false });
