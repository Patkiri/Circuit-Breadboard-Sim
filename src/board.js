// แผ่นเบรดบอร์ด: ตำแหน่งรู และรูไหนต่อถึงกันข้างใน
// 1 ช่องรู = 0.1 นิ้ว (2.54 มม.) = U หน่วยในภาพ
const U = 20;
const ROW_Y = { j: 4, i: 5, h: 6, g: 7, f: 8, e: 11, d: 12, c: 13, b: 14, a: 15 };
const RAIL_Y = { 'T+': 0, 'T-': 1, 'B+': 18, 'B-': 19 };
const RAIL_NAME = { 'T+': 'ราง + บน', 'T-': 'ราง − บน', 'B+': 'ราง + ล่าง', 'B-': 'ราง − ล่าง' };
const BOARD_SIZES = {
  full: { cols: 63, groups: 10, railStart: 3, label: 'เต็มแผ่น 830 รู' },
  half: { cols: 30, groups: 5, railStart: 1, label: 'ครึ่งแผ่น 400 รู' },
};

function makeBoard(cfg) {
  const size = BOARD_SIZES[cfg.size];
  // แผ่นครึ่งรางไฟยาวต่อกันตลอดอยู่แล้ว จึงตัดกลางได้เฉพาะแผ่นเต็ม
  const split = cfg.split && cfg.size === 'full';
  const holes = new Map(), grid = new Map(), strips = new Map();
  const add = (id, col, row, strip, name) => {
    const h = { id, col, row, x: col * U, y: row * U, strip, name };
    holes.set(id, h);
    grid.set(col + ',' + row, h);
    if (!strips.has(strip)) strips.set(strip, []);
    strips.get(strip).push(h);
  };
  for (const [r, y] of Object.entries(ROW_Y))
    for (let c = 1; c <= size.cols; c++) add(r + c, c, y, (y < 10 ? 'U' : 'L') + c, r + c);
  for (const [r, y] of Object.entries(RAIL_Y))
    for (let i = 0; i < size.groups * 5; i++) {
      const g = Math.floor(i / 5);
      const half = split ? (g < size.groups / 2 ? '<' : '>') : '';
      add(r + (i + 1), size.railStart + g * 6 + (i % 5), y, r + half, `${RAIL_NAME[r]} ช่อง ${i + 1}`);
    }
  return {
    size, split, holes, strips, cols: size.cols,
    at: (col, row) => grid.get(col + ',' + row),
    // หารูที่ใกล้จุด (x, y) ที่สุด ภายในระยะ max หน่วย
    nearest(x, y, max = U * 0.75) {
      const c = Math.round(x / U), r = Math.round(y / U);
      let best = null, bd = max;
      for (let i = c - 1; i <= c + 1; i++) for (let k = r - 1; k <= r + 1; k++) {
        const h = grid.get(i + ',' + k);
        if (!h) continue;
        const d = Math.hypot(h.x - x, h.y - y);
        if (d <= bd) { bd = d; best = h; }
      }
      return best;
    },
  };
}

function stripName(strip) {
  if (/^[TB]/.test(strip)) {
    const side = strip.endsWith('<') ? ' ครึ่งซ้าย' : strip.endsWith('>') ? ' ครึ่งขวา' : '';
    return RAIL_NAME[strip.slice(0, 2)] + side;
  }
  const n = strip.slice(1);
  return strip[0] === 'U' ? `แถว ${n} (f–j)` : `แถว ${n} (a–e)`;
}

// รวมแถบโลหะที่สายจัมเปอร์เชื่อมถึงกันให้เป็น "จุดต่อ" เดียว
function makeNets(board, parts) {
  const parent = new Map();
  const find = (s) => {
    while (parent.has(s)) s = parent.get(s);
    return s;
  };
  for (const p of parts) for (const [x, y] of PARTS[p.type].conductor ? [[0, 1]] : PARTS[p.type].links ? PARTS[p.type].links(p.props) : []) {
    const a = find(board.holes.get(p.pins[x]).strip), b = find(board.holes.get(p.pins[y]).strip);
    if (a !== b) parent.set(a, b);
  }
  return {
    of: (holeId) => find(board.holes.get(holeId).strip),
    strips: (net) => [...board.strips.keys()].filter((s) => find(s) === net),
  };
}

// ตรวจการต่อจากโครงสร้างอย่างเดียว ยังไม่คำนวณแรงดันหรือกระแส
function checkCircuit(board, parts) {
  const out = [], nets = makeNets(board, parts);
  const add = (level, text, why, id) => out.push({ level, text, why, id });
  const pinsInStrip = new Map(), pinsInNet = new Map();
  const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (const p of parts) for (const h of p.pins) {
    bump(pinsInStrip, board.holes.get(h).strip);
    if (!PARTS[p.type].conductor) bump(pinsInNet, nets.of(h));
  }
  const supplies = parts.filter(isSource);
  for (const p of parts) {
    const def = PARTS[p.type];
    if (def.conductor) {
      for (const h of p.pins) if (pinsInStrip.get(board.holes.get(h).strip) === 1)
        add('info', `ปลายสาย ${p.name} ที่ ${board.holes.get(h).name} ยังไม่เจอขาอื่น`, 'แถบโลหะตรงนั้นมีแค่สายเส้นนี้เสียบอยู่ ไฟจึงไปต่อไม่ได้', p.id);
      continue;
    }
    if (def.footprint) {
      if (!def.loose) p.pins.forEach((h, i) => { if (pinsInNet.get(nets.of(h)) === 1) add('info', `${p.name} ${pinLabel(p, i)} ยังไม่ต่อกับอุปกรณ์อื่น`, `เสียบอยู่ที่ ${board.holes.get(h).name}`, p.id); });
      continue;
    }
    const [a, b] = p.pins.map(nets.of);
    if (a === b) {
      if (isSource(p)) add('error', `${p.name} ลัดวงจร`, 'ขั้ว + กับ − ต่อถึงกันโดยตรง กระแสจะพุ่งสูงมาก ของจริงห้ามเปิดไฟ', p.id);
      else add('warn', `ขาทั้งสองของ ${p.name} อยู่จุดเดียวกัน`, 'รูที่เสียบต่อถึงกันอยู่แล้ว กระแสจะอ้อมไปทางโลหะ ไม่ผ่านตัวอุปกรณ์ ลองย้ายขาหนึ่งไปอีกแถว', p.id);
      continue;
    }
    p.pins.forEach((h, i) => {
      if (pinsInNet.get(nets.of(h)) === 1)
        add('info', `${p.name} ขา ${def.pins[i]} ยังไม่ต่อกับอุปกรณ์อื่น`, `เสียบอยู่ที่ ${board.holes.get(h).name} แต่ยังไม่ครบวงจร`, p.id);
    });
    if (p.type === 'meter' && p.props.mode[0] === 'A') for (const s of supplies) {
      const [sp, sn] = s.pins.map(nets.of);
      if ((a === sp && b === sn) || (a === sn && b === sp))
        add('error', `${p.name} โหมดกระแสคร่อม ${s.name}`, 'โหมดกระแสมีความต้านทานต่ำมาก จึงเหมือนลัดวงจร ของจริงฟิวส์ขาด ให้แทรกอนุกรมในวงจรแทน', p.id);
    }
    if (p.type === 'led') for (const s of supplies) {
      const [sp, sn] = s.pins.map(nets.of);
      if ((a === sp && b === sn) || (a === sn && b === sp))
        add('error', `${p.name} ต่อตรงกับ ${s.name}`, 'ไม่มีตัวต้านทานช่วยจำกัดกระแส LED ของจริงเสียได้ทันที ใส่ตัวต้านทานคั่นก่อน', p.id);
    }
  }
  if (parts.length && !supplies.length) add('info', 'ยังไม่มีแหล่งจ่ายไฟ', 'วงจรจะทำงานได้ต้องมีแหล่งจ่าย อยู่ในหมวดแหล่งจ่ายและมิเตอร์', null);
  const rank = { error: 0, warn: 1, info: 2 };
  return out.sort((x, y) => rank[x.level] - rank[y.level]);
}
