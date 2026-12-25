// ผังวงจร: วาดจากการต่อบนแผ่นเอง (ดูอย่างเดียว)
// หลักการ: จุดต่อหนึ่งจุด = เส้นนอนหนึ่งเส้น (+ อยู่บน − อยู่ล่าง) อุปกรณ์อยู่ในช่องระหว่างเส้น แล้วลากขาเป็นเส้นตั้งไปหาเส้นของมัน
// ขาแต่ละขามีตำแหน่ง x ของตัวเอง เส้นตั้งต่างจุดต่อจึงไม่ทับกัน

// ports: [ชุดขา, x, y, ทิศ, x สำรองเมื่อเส้นอยู่ผิดฝั่ง]
const V_PORTS = (a, b) => [[a, 0, -30, 'up', 26], [b, 0, 30, 'down', 38]];
function schemUnits(p) {
  const pin = (x) => pinNames(p).findIndex((t) => t.startsWith(x));
  switch (p.type) {
    case 'button': return [{ kind: 'two', ports: V_PORTS([0, 2], [1, 3]) }];
    case 'bjt': return [{ kind: 'bjt', flipY: true, w: [-60, 140], ports: [[[pin('C')], 10, -30, 'up', 34], [[pin('E')], 10, 30, 'down', 46], [[pin('B')], -26, 0, 'left', -44]] }];
    case 'pot': return [{ kind: 'pot', flipY: true, w: [-34, 150], ports: [[[0], 0, -30, 'up', -14], [[2], 0, 30, 'down', -26], [[1], 20, 0, 'right', 34]] }];
    case 'slide': return [{ kind: 'slide', flipY: true, w: [-50, 130], ports: [[[0], 12, -30, 'up', 28], [[2], 12, 30, 'down', 40], [[1], -20, 0, 'left', -34]] }];
    case 'reg': return [{ kind: 'reg', w: [-70, 100], ports: [[[0], -42, 0, 'left', -56], [[2], 42, 0, 'right', 56], [[1], 0, 27, 'down', 70]] }];
    case 'opamp': return OPAMP_MODEL[p.props.model].units.map(([o, m, q], j) => {
      const k = OPAMP_MODEL[p.props.model];
      return { kind: 'amp', unit: k.units.length > 1 ? 'AB'[j] : '', w: [-76, 120],
        ports: [[[m], -32, -15, 'left', -48], [[q], -32, 15, 'left', -60], [[o], 36, 0, 'right', 50], ...(j ? [] : [[[k.vp], 0, -24, 'up', 64], [[k.vn], 0, 24, 'down', 78]])] };
    });
    default: return [{ kind: 'two', ports: V_PORTS([0], [1]) }];
  }
}

function layoutSchem(board, parts) {
  // รวมเฉพาะสายและขาที่ต่อถึงกันตลอด ส่วนหน้าสัมผัสสวิตช์วาดเป็นสัญลักษณ์
  const parent = new Map(), strip = (h) => board.holes.get(h).strip;
  const find = (s) => { while (parent.has(s)) s = parent.get(s); return s; };
  const join = (a, b) => { const x = find(strip(a)), y = find(strip(b)); if (x !== y) parent.set(x, y); };
  for (const p of parts) {
    if (PARTS[p.type].conductor) join(p.pins[0], p.pins[1]);
    if (p.type === 'button') { join(p.pins[0], p.pins[2]); join(p.pins[1], p.pins[3]); }
  }
  const real = parts.filter((p) => !PARTS[p.type].conductor), order = buildOrder(board, real);
  const sources = order.filter(isSource), items = [], use = new Map();
  for (const p of [...sources, ...order.filter((q) => !isSource(q))])
    for (const u of schemUnits(p)) {
      const ports = u.ports.map(([pins, x, y, dir, alt]) => ({ pins, x, y, dir, alt, net: find(strip(p.pins[pins[0]])), hole: p.pins[pins[0]] }));
      items.push({ p, ...u, ports });
      for (const q of ports) use.set(q.net, (use.get(q.net) || 0) + 1);
    }
  // ขาที่ไม่ต่อกับใครไม่ต้องมีเส้นของตัวเอง ส่วน op-amp ตัวที่สองที่ไม่ได้ใช้ไม่ต้องวาด
  const shown = items.filter((it) => !(it.unit === 'B' && it.ports.every((q) => use.get(q.net) === 1)));
  for (const it of shown) for (const q of it.ports) if (use.get(q.net) === 1) q.net = null;

  // ลำดับเส้นจากบนลงล่าง: ใกล้ + อยู่บน ใกล้ − อยู่ล่าง
  const nets = [...new Set(shown.flatMap((it) => it.ports.map((q) => q.net)).filter(Boolean))];
  const plus = sources.length ? find(strip(sources[0].pins[0])) : null, minus = sources.length ? find(strip(sources[0].pins[1])) : null;
  const reach = (from, block) => {
    const d = new Map([[from, 0]]), queue = [from];
    while (queue.length) {
      const n = queue.shift();
      if (n === block) continue;
      for (const it of shown) if (!isSource(it.p) && it.ports.some((q) => q.net === n))
        for (const q of it.ports) if (q.net && !d.has(q.net)) { d.set(q.net, d.get(n) + 1); queue.push(q.net); }
    }
    return d;
  };
  const dp = reach(plus, minus), dm = reach(minus, plus);
  const score = (n) => n === plus ? -1 : n === minus ? 2 : (dp.get(n) ?? 50) / ((dp.get(n) ?? 50) + (dm.get(n) ?? 50));
  nets.sort((a, b) => score(a) - score(b));
  const row = new Map(nets.map((n, i) => [n, i])), gaps = Math.max(1, nets.length - 1);

  // ช่องและคอลัมน์ของแต่ละชิ้น อุปกรณ์สองขาที่อนุกรมกันซ้อนในคอลัมน์เดียว
  const cols = [], tall = new Array(gaps).fill(36);
  let right = 0;
  for (const it of shown) {
    const rs = it.ports.map((q) => row.get(q.net)), known = rs.filter((r) => r !== undefined);
    const [r0, r1] = it.kind === 'two' || it.flipY ? [rs[0], rs[1]] : [Math.min(...known), Math.max(...known)];
    // หันขาแรกขึ้นบนถ้าเส้นของมันอยู่สูงกว่า
    it.flip = (it.kind === 'two' || !!it.flipY) && r0 !== undefined && r1 !== undefined && r0 > r1;
    if (it.flip) for (const q of it.ports.slice(0, 2)) { q.y = -q.y; q.dir = q.dir === 'up' ? 'down' : 'up'; }
    const a = known.length ? Math.min(...(it.kind === 'two' || it.flipY ? [r0, r1].filter((r) => r !== undefined).concat(r0 === undefined && r1 === undefined ? known : []) : known)) : 0;
    const b = known.length ? Math.max(...(it.kind === 'two' || it.flipY ? [r0, r1].filter((r) => r !== undefined).concat(r0 === undefined && r1 === undefined ? known : []) : known)) : 0;
    it.gap = Math.min(gaps - 1, Math.max(0, a === b ? (r0 === undefined ? a - 1 : a) : Math.floor((a + b - 1) / 2)));
    tall[it.gap] = Math.max(tall[it.gap], it.kind === 'amp' ? 116 : 104);
    const clean = it.kind === 'two' && a !== b && known.length === 2;
    const home = clean && !isSource(it.p) ? [...cols].reverse().find((c) => c.some(([x, y]) => x === b || y === a) && c.every(([x, y]) => y <= a || x >= b)) : null;
    if (home) { it.x = home.x; home.push([a, b]); }
    else {
      const [l, r] = it.w || [-34, 104];
      it.x = right - l;
      right += r - l;
      if (clean && !isSource(it.p)) { const c = [[a, b]]; c.x = it.x; cols.push(c); }
    }
  }
  const ys = [0];
  for (let g = 0; g < gaps; g++) ys.push(ys[g] + tall[g]);
  const rows = nets.map((n, i) => ({ net: n, y: ys[i], conns: [], kind: n === plus ? '+' : n === minus ? '-' : '' }));
  for (const it of shown) {
    it.y = (ys[it.gap] + ys[it.gap + 1]) / 2;
    for (const q of it.ports) {
      const x = it.x + q.x, y = it.y + q.y, r = rows[row.get(q.net)];
      if (!r) { q.open = { up: [x, y - 9], down: [x, y + 9], left: [x - 9, y], right: [x + 9, y] }[q.dir]; q.pts = [[x, y], q.open]; continue; }
      const direct = q.dir === 'up' ? r.y < y : q.dir === 'down' ? r.y > y : false, cx = direct ? x : it.x + q.alt;
      q.pts = direct ? [[x, y], [x, r.y]] : [[x, y], [cx, y], [cx, r.y]];
      r.conns.push({ x: cx, up: r.y > y, it, q });
      r.hole = r.hole || q.hole;
    }
  }
  for (const r of rows) r.conns.sort((a, b) => a.x - b.x);
  return { items: shown, rows, box: [-30, -24, Math.max(right, 120) + 30, ys.at(-1) + 24] };
}

// ---------- สัญลักษณ์ ----------
const SYM = {
  resistor: '<path d="M0-30V-21L9-17.5-9-10.5 9-3.5-9 3.5 9 10.5-9 17.5 0 21V30"/>',
  diode: '<path d="M0-30V-11M0 11V30M-13 11H13"/><path d="M-13-11H13L0 11z" class="solid"/>',
  zener: '<path d="M0-30V-11M0 11V30M-18 16L-13 11H13L18 6"/><path d="M-13-11H13L0 11z" class="solid"/>',
  cap: '<path d="M0-30V-5M0 5V30M-15-5H15M-15 5H15"/>',
  ecap: '<path d="M0-30V-5M0 6V30M-15-5H15M-15 11Q0 1 15 11M-17-17h8M-13-21v8"/>',
  coil: '<path d="M0-30V-22a5.5 5.5 0 0 1 0 11a5.5 5.5 0 0 1 0 11a5.5 5.5 0 0 1 0 11a5.5 5.5 0 0 1 0 11V30"/>',
  supply: '<circle r="20"/><path d="M0-30V-20M0 20V30M-5-9H5M0-14V-4M-5 10H5"/>',
  gen: '<circle r="20"/><path d="M0-30V-20M0 20V30M-11 0q5.5-13 11 0t11 0"/>',
  meter: '<circle r="20"/><path d="M0-30V-20M0 20V30M8-26h7M11.5-29.5v7"/>',
};
function drawSymbol(it, r) {
  const p = it.p, q = p.props, turn = it.flip ? ' transform="rotate(180)"' : '';
  switch (it.kind === 'two' ? p.type : it.kind) {
    case 'led': {
      const on = r && r.i > 2e-5 ? Math.min(1, Math.sqrt(r.i / 0.015)) : 0;
      return `${on ? `<circle r="${22 + 14 * on}" fill="url(#glow-${q.color})" stroke="none"/>` : ''}<g${turn}>${SYM.diode}<path d="M16-6L25-13M20-13.5h5.5v5.5M16 5L25-2M20-2.5h5.5v5.5"/></g>`;
    }
    case 'button': return `<path d="M0-30V-10M0 10V30M${q.on ? 0 : 9}-12V12M${q.on ? 0 : 9} 0H18M18-6V6"/><circle cy="-10" r="2.5" class="solid"/><circle cy="10" r="2.5" class="solid"/>`;
    case 'meter': return `<g${turn}>${SYM.meter}</g><text y="6" text-anchor="middle" font-size="17" font-weight="600">${q.mode[0]}</text>`;
    case 'bjt': {
      // ลูกศรอยู่ที่ขา E: NPN ชี้ออก PNP ชี้เข้า
      const s = it.flip ? -1 : 1, out = BJT_MODEL[q.model][0] === 1;
      return `<circle cx="2" r="22"/><path d="M-26 0H-7M10 ${-30 * s}V${-17 * s}L-7 ${-6 * s}M10 ${30 * s}V${17 * s}L-7 ${6 * s}"/><path d="M-7-13V13" stroke-width="4"/><path d="${out ? `M10 ${17 * s}l-9.5 ${-1.5 * s}l4.5 ${-7 * s}z` : `M-6 ${6.7 * s}l9.5 ${1.5 * s}l-4.5 ${7 * s}z`}" class="solid"/>`;
    }
    case 'pot': return `${SYM.resistor}<path d="M20 0H9M15-4.5L9.5 0L15 4.5"/>`;
    case 'slide': { const s = q.on !== it.flip ? 1 : -1; return `<path d="M-20 0H-12M12-30V-14M12 30V14M-12 0L11 ${13 * s}"/><circle cx="-12" r="2.5" class="solid"/><circle cx="12" cy="-14" r="2.5" class="solid"/><circle cx="12" cy="14" r="2.5" class="solid"/>`; }
    case 'reg': return `<rect x="-42" y="-27" width="84" height="54"/><text x="-37" y="5" font-size="11">IN</text><text x="37" y="5" font-size="11" text-anchor="end">OUT</text><text y="22" font-size="11" text-anchor="middle">GND</text>`;
    case 'amp': return `<path d="M-32-32V32L36 0z" class="body"/><path d="M-27-15h8M-27 15h8M-23 11v8M0-24V-17M0 24V17"/>`;
    default: return `<g${turn}>${SYM[p.type]}</g>`;
  }
}
function labelSchem(it, r) {
  const p = it.p, d = PARTS[p.type], name = p.name + (it.unit || '');
  const val = p.type === 'meter' ? d.screen(p.props, r)[0] : p.type === 'supply' ? `${p.props.volt} V` : 'on' in p.props ? (p.type === 'button' ? (p.props.on ? 'กดอยู่' : 'ปล่อยอยู่') : '') : p.type === 'led' ? LED_COLORS[p.props.color][0] : d.summary ? d.summary(p.props) : '';
  if (it.kind === 'reg') return `<text x="0" y="-9" text-anchor="middle" font-weight="600">${esc(name)} ${esc(val)}</text>`;
  const x = { two: p.type === 'led' ? 30 : 25, bjt: 53, pot: 41, slide: 47, amp: 18 }[it.kind], y = it.kind === 'amp' ? -26 : -3;
  return `<text x="${x}" y="${y}" font-weight="600">${esc(name)}</text><text x="${x}" y="${y + 17}">${esc(val)}</text>`;
}
const poly = (pts) => 'M' + pts.map((q) => q.join(' ')).join('L');

function drawSchem(s, res, later) {
  let lines = '', items = '', flows = '', dots = '', labels = '';
  const live = (pins, r) => (r && r.pins ? pins.reduce((t, k) => t + r.pins[k], 0) : 0);
  const mark = (d, i, key) => (store.prefs.flow && Math.abs(i) >= 5e-6 ? `<path d="${d}" class="flow" data-key="${key}" data-i="${i}" style="stroke-dashoffset:${(phases.get(key) || 0).toFixed(2)}"/>` : '');
  for (const [n, r] of s.rows.entries()) {
    const xs = r.conns.map((c) => c.x), a = xs[0], b = xs.at(-1), on = view.hole && r.conns.some((c) => c.q.hole === view.hole);
    lines += `<g data-net="${r.hole}">${on ? `<path d="M${a} ${r.y}H${b}" stroke="#ffc420" stroke-width="12" stroke-linecap="round" opacity=".6"/>` : ''}<path d="M${a} ${r.y}H${b}" class="net${r.kind === '+' ? ' plus' : ''}"/><path d="M${a - 6} ${r.y}H${b + 6}" class="hit"/></g>`;
    let sum = 0;
    r.conns.forEach((c, i) => {
      // กระแสที่ออกจากขาอุปกรณ์เข้าเส้นนี้ สะสมจากซ้ายไปขวา = กระแสในแต่ละช่วงของเส้น
      sum -= live(c.q.pins, res(c.it.p.id));
      const next = r.conns[i + 1];
      if (next && next.x > c.x) flows += mark(`M${c.x} ${r.y}H${next.x}`, sum, `n${n}:${i}`);
      const deg = r.conns.filter((q) => q.x === c.x).length + (c.x > a ? 1 : 0) + (c.x < b ? 1 : 0);
      if (deg > 2) dots += `<circle cx="${c.x}" cy="${r.y}" r="4.5"/>`;
    });
    const v = view.guide && !view.guide.live ? null : voltText(r.hole);
    if (v) labels += `<text x="${b + 9}" y="${r.y - 6}" class="volt">${esc(v)}</text>`;
  }
  s.items.forEach((it, n) => {
    const r = res(it.p.id), sel = it.p.id === (view.guide ? view.guide.now : view.selected);
    const w = it.kind === 'amp' || it.kind === 'reg' ? 50 : 23;
    const legs = it.ports.map((q, k) => {
      flows += later(it.p) || q.open ? '' : mark(poly([...q.pts].reverse()), live(q.pins, r), `s${it.p.id}:${n}:${k}`);
      return `<path d="${poly(q.pts)}"/>${q.open ? `<circle cx="${q.open[0]}" cy="${q.open[1]}" r="3.5" class="body"/>` : ''}`;
    }).join('');
    items += `<g data-id="${it.p.id}" opacity="${later(it.p) ? 0.15 : 1}" class="sym">${legs}<g transform="translate(${it.x} ${it.y})">${sel ? `<rect x="${-w}" y="-35" width="${2 * w}" height="70" rx="9" fill="#ffd34d" stroke="none" opacity=".6"/>` : ''}${drawSymbol(it, r)}<g class="txt">${labelSchem(it, r)}</g><rect x="${-w}" y="-35" width="${2 * w + 60}" height="70" class="hit box"/></g></g>`;
  });
  const [x0, y0, x1, y1] = s.box;
  return `<rect x="${x0 - 20}" y="${y0 - 20}" width="${x1 - x0 + 40}" height="${y1 - y0 + 40}" rx="8" fill="#fbfbf8" stroke="#bdbcb3"/>${lines}${items}<g pointer-events="none">${dots}${flows}${labels}</g>`;
}
