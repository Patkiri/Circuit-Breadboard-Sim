// ข้อมูลวงจร: เพิ่ม แก้ ย้อนกลับ บันทึก เปิดไฟล์
const DEFAULT_BOARD = { size: 'full', split: false };
const DEFAULT_PREFS = { labels: true, xray: false, hover: true, curve: 60, power: true, flow: true, speed: 'auto' };
const KEY = 'breadboard-sim';

const EXAMPLES = [{
  name: 'ไฟ LED หนึ่งดวง',
  note: 'แหล่งจ่าย 5 V ผ่านตัวต้านทาน 330 Ω ไป LED',
  data: {
    board: DEFAULT_BOARD,
    parts: [
      { type: 'supply', pins: ['T+1', 'T-2'], props: { volt: 5, limit: 100 } },
      { type: 'wire', pins: ['T+6', 'j10'], props: { color: 'auto' } },
      { type: 'resistor', pins: ['h10', 'h15'], props: { ohm: 330 }, note: 'เลือก 330 Ω เพราะ LED แดงกินแรงดันราว 1.9 V เหลือ 3.1 V ให้ตัวต้านทาน กระแสจึงได้ราว 9 mA สว่างพอและปลอดภัย' },
      { type: 'led', pins: ['g15', 'g17'], props: { color: 'red' } },
      { type: 'wire', pins: ['j17', 'T-13'], props: { color: 'auto' } },
    ],
  },
}, {
  name: 'แบ่งแรงดันและวัดด้วยมิเตอร์',
  note: 'ตัวต้านทาน 1 kΩ สองตัวแบ่ง 9 V ครึ่งหนึ่ง มิเตอร์วัดที่จุดกลาง',
  data: {
    board: DEFAULT_BOARD,
    parts: [
      { type: 'supply', pins: ['T+1', 'T-2'], props: { volt: 9, limit: 100 } },
      { type: 'wire', pins: ['T+6', 'j10'], props: { color: 'auto' } },
      { type: 'resistor', pins: ['h10', 'h15'], props: { ohm: 1000 } },
      { type: 'resistor', pins: ['g15', 'g20'], props: { ohm: 1000 } },
      { type: 'wire', pins: ['j20', 'T-16'], props: { color: 'auto' } },
      { type: 'meter', pins: ['j15', 'T-11'], props: { mode: 'V' }, note: 'วัดที่จุดกลางเทียบกับ − จึงเห็นแรงดันที่ตกคร่อม R2 ถ้า R ทั้งสองเท่ากันจะได้ครึ่งหนึ่งของแหล่งจ่าย' },
    ],
  },
}, {
  name: 'ปุ่มกดกับทรานซิสเตอร์',
  note: 'กดปุ่มแล้วกระแสเบสนิดเดียวเปิด LED ลองแตะปุ่มสองครั้ง',
  data: {
    board: DEFAULT_BOARD,
    parts: [
      { type: 'supply', pins: ['T+1', 'T-2'], props: { volt: 5, limit: 100 } },
      { type: 'wire', pins: ['T+6', 'j10'], props: {} },
      { type: 'resistor', pins: ['h10', 'h15'], props: { ohm: 330 }, note: 'จำกัดกระแส LED ให้ราว 9 mA' },
      { type: 'led', pins: ['g15', 'g17'], props: { color: 'red' } },
      { type: 'bjt', pins: ['f17', 'f18', 'f19'], props: { model: 'BC547B' }, note: 'ทำหน้าที่เป็นสวิตช์ทางฝั่ง − ของ LED' },
      { type: 'wire', pins: ['j19', 'T-16'], props: {} },
      { type: 'resistor', pins: ['h18', 'h23'], props: { ohm: 10000 }, note: 'จำกัดกระแสเบสเหลือราว 0.4 mA ก็พอให้ทรานซิสเตอร์เปิดเต็มที่' },
      { type: 'wire', pins: ['j23', 'j25'], props: {} },
      { type: 'button', pins: ['f25', 'f27', 'e25', 'e27'], props: { on: false } },
      { type: 'wire', pins: ['j27', 'T+22'], props: {} },
    ],
  },
}, {
  name: 'ชาร์จและคายประจุ (RC)',
  note: 'เลื่อนสวิตช์แล้วดูแรงดันค่อยๆ เปลี่ยนในแผงกราฟ',
  data: {
    board: DEFAULT_BOARD,
    parts: [
      { type: 'supply', pins: ['T+1', 'T-2'], props: { volt: 5, limit: 100 } },
      { type: 'wire', pins: ['T+6', 'j10'], props: {} },
      { type: 'slide', pins: ['i10', 'i11', 'i12'], props: { on: false }, note: 'ฝั่ง 1 ชาร์จจาก + ฝั่ง 3 คายประจุลง −' },
      { type: 'wire', pins: ['j12', 'T-9'], props: {} },
      { type: 'resistor', pins: ['g11', 'g16'], props: { ohm: 10000 }, note: 'R คูณ C = 10 kΩ × 100 µF = 1 วินาที คือเวลาที่ชาร์จไปได้ราว 63%' },
      { type: 'ecap', pins: ['f16', 'f19'], props: { farad: 1e-4 } },
      { type: 'wire', pins: ['j19', 'T-14'], props: {} },
      { type: 'meter', pins: ['j16', 'T-11'], props: { mode: 'V' } },
    ],
  },
}, {
  name: 'แปลงไฟสลับเป็นไฟตรง',
  note: 'ไดโอดตัดครึ่งคลื่น แล้วตัวเก็บประจุกรองให้เรียบ',
  data: {
    board: DEFAULT_BOARD,
    parts: [
      { type: 'gen', pins: ['T+1', 'T-2'], props: { wave: 'sine', freq: 50, amp: 9, offset: 0 } },
      { type: 'wire', pins: ['T+6', 'j10'], props: {} },
      { type: 'diode', pins: ['h10', 'h15'], props: { model: '1N4004' }, note: 'ปล่อยเฉพาะครึ่งคลื่นบวก' },
      { type: 'resistor', pins: ['g15', 'g20'], props: { ohm: 1000 }, note: 'ทำหน้าที่เป็นโหลด' },
      { type: 'ecap', pins: ['f15', 'f18'], props: { farad: 1e-4 }, note: 'จ่ายไฟแทนช่วงที่คลื่นตก ลองลดค่าแล้วดูว่ากระเพื่อมมากขึ้น' },
      { type: 'wire', pins: ['i18', 'i20'], props: {} },
      { type: 'wire', pins: ['j20', 'T-16'], props: {} },
      { type: 'meter', pins: ['j15', 'T-11'], props: { mode: 'V' } },
    ],
  },
}];

// รับข้อมูลจากไฟล์หรือที่บันทึกไว้ ตัดสิ่งที่ผิดรูปแบบทิ้ง แล้วบอกจำนวนที่ตัด
function cleanCircuit(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.parts)) return null;
  const b = raw.board || {};
  const board = { size: b.size === 'half' ? 'half' : 'full', split: b.split === true };
  const geo = makeBoard(board), used = new Set(), out = { board, parts: [] };
  let dropped = 0;
  for (const p of raw.parts) {
    const def = p && Object.hasOwn(PARTS, p.type) ? PARTS[p.type] : null;
    const ok = def && Array.isArray(p.pins) && p.pins.length === def.pins.length &&
      p.pins.every((h) => geo.holes.has(h) && !used.has(h)) && new Set(p.pins).size === p.pins.length && !spanError(geo, p.type, p.pins);
    if (!ok) { dropped++; continue; }
    p.pins.forEach((h) => used.add(h));
    const part = { id: 'p' + out.parts.length, type: p.type, name: '', pins: [...p.pins], props: cleanProps(p.type, p.props) };
    const name = typeof p.name === 'string' ? p.name.trim().slice(0, 12) : '';
    part.name = name && !out.parts.some((q) => q.name === name) ? name : nextName(out.parts, p.type);
    if (typeof p.note === 'string' && p.note.trim()) part.note = p.note.trim().slice(0, 400);
    if (p.plot === true) part.plot = true;
    if (def.bench) {
      const okPos = Array.isArray(p.pos) && p.pos.length === 2 && p.pos.every((n) => Number.isFinite(n) && Math.abs(n) < 5000);
      part.pos = okPos ? [...p.pos] : benchPos(out.parts);
    }
    out.parts.push(part);
  }
  return { circuit: out, dropped };
}
function nextName(parts, type) {
  const pre = PARTS[type].prefix, used = new Set(parts.map((p) => p.name));
  let n = 1;
  while (used.has(pre + n)) n++;
  return pre + n;
}
function nextId(parts) {
  let n = parts.length;
  while (parts.some((p) => p.id === 'p' + n)) n++;
  return 'p' + n;
}
function benchPos(parts) {
  // วางเหนือแผ่น เรียงไปทางขวา แผ่นจะได้ใช้ความกว้างจอเต็มที่
  let x = 0;
  while (parts.some((p) => p.pos && Math.abs(p.pos[0] - x) < 170 && Math.abs(p.pos[1] + 190) < 120)) x += 180;
  return [x, -190];
}
// รูของทุกขาเมื่อขาแรกอยู่ที่ hole คืน null ถ้าขาใดตกนอกรู
function footprintPins(geo, type, hole) {
  const d = PARTS[type];
  let h = geo.holes.get(hole);
  if (d.anchorRow) h = /^[a-j]/.test(hole) ? geo.at(h.col, ROW_Y[d.anchorRow]) : null;
  if (!h) return null;
  const pins = d.footprint.map(([c, r]) => geo.at(h.col + c, h.row + r));
  return pins.every(Boolean) ? pins.map((x) => x.id) : null;
}
const flipPins = (type, pins) => (PARTS[type].flip ? PARTS[type].flip(pins) : [...pins].reverse());
function spanError(geo, type, pins) {
  if (PARTS[type].footprint) {
    const same = (p) => { const q = footprintPins(geo, type, p[0]); return q && q.every((h, i) => h === p[i]); };
    return same(pins) || same(flipPins(type, pins)) ? null : PARTS[type].anchorRow ? `${PARTS[type].name}ต้องวางคร่อมร่องกลาง` : `ขา${PARTS[type].name}ต้องเรียงติดกันในแถวเดียว`;
  }
  const d = PARTS[type], [a, b] = pins.map((h) => geo.holes.get(h));
  const span = Math.hypot(a.col - b.col, a.row - b.row);
  if (span < d.minSpan - 0.01) return `ขา${d.name}ชิดเกินไป ต้องห่างอย่างน้อย ${d.minSpan} ช่อง`;
  if (span > d.maxSpan + 0.01) return `ขา${d.name}ยาวไม่ถึง ห่างได้ไม่เกิน ${d.maxSpan} ช่อง ใช้สายจัมเปอร์ช่วย`;
  return null;
}

const store = {
  circuit: { board: { ...DEFAULT_BOARD }, parts: [] },
  prefs: { ...DEFAULT_PREFS },
  geo: makeBoard(DEFAULT_BOARD),
  undoStack: [], redoStack: [], listeners: [], saveOk: true, sim: null,
  get parts() { return this.circuit.parts; },
  part(id) { return this.parts.find((p) => p.id === id); },
  occupant(hole, exceptId) { return this.parts.find((p) => p.id !== exceptId && p.pins.includes(hole)); },
  // เหตุผลที่วางไม่ได้ หรือ null ถ้าวางได้
  pinError(type, pins, exceptId) {
    if (pins.some((h) => !h)) return 'ขาต้องลงรูให้ครบทุกขา';
    if (new Set(pins).size < pins.length) return 'สองขาอยู่รูเดียวกันไม่ได้';
    for (const h of pins) {
      const o = this.occupant(h, exceptId);
      if (o) return `${this.geo.holes.get(h).name} มี ${o.name} เสียบอยู่แล้ว หนึ่งรูเสียบได้ขาเดียว ใช้รูอื่นในแถวเดียวกันแทนได้`;
    }
    return spanError(this.geo, type, pins);
  },
  change(fn) {
    const before = JSON.stringify(this.circuit);
    fn(this.circuit);
    if (JSON.stringify(this.circuit) === before) return;
    this.undoStack.push(before);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.refresh();
  },
  step(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(this.circuit));
    this.circuit = JSON.parse(from.pop());
    this.refresh();
  },
  undo() { this.step(this.undoStack, this.redoStack); },
  redo() { this.step(this.redoStack, this.undoStack); },
  refresh() {
    this.geo = makeBoard(this.circuit.board);
    this.solve();
    this.save();
    this.listeners.forEach((f) => f());
  },
  // คำนวณใหม่ทุกครั้งที่วงจรเปลี่ยน ปิดไฟหรือไม่มีแหล่งจ่าย = ไม่มีผล
  solve() {
    if (!this.prefs.power || !this.parts.some(isSource)) { this.sim = null; clearLive(); return; }
    if (!isDynamic(this.parts)) { this.sim = simulate(this.geo, this.parts); clearLive(); return; }
    // วงจรที่มีเวลา: แก้กลางทางแล้วประจุเดิมต้องอยู่ต่อ
    this.sim = buildSim(this.geo, this.parts, this.sim && this.sim.dynamic && this.sim.ok ? this.sim : null);
    this.sim.step(stepSize());
  },
  result(id) { return this.sim && this.sim.ok ? this.sim.parts.get(id) : undefined; },
  addPart(type, pins, props) {
    const part = { id: nextId(this.parts), type, name: nextName(this.parts, type), pins, props: cleanProps(type, props) };
    if (PARTS[type].bench) part.pos = benchPos(this.parts);
    this.change((c) => c.parts.push(part));
    return part;
  },
  setBoard(cfg) {
    const next = { ...this.circuit.board, ...cfg }, geo = makeBoard(next);
    const bad = this.parts.filter((p) => p.pins.some((h) => !geo.holes.has(h)) || spanError(geo, p.type, p.pins));
    if (bad.length) return `เปลี่ยนไม่ได้ เพราะ ${bad.slice(0, 4).map((p) => p.name).join(', ')}${bad.length > 4 ? ' และอื่นๆ' : ''} จะหลุดออกนอกแผ่น ย้ายหรือลบก่อน`;
    this.change((c) => { c.board = next; });
    return null;
  },
  load(raw) {
    const r = cleanCircuit(raw);
    if (r) { this.sim = null; clearLive(); }
    if (r) this.change((c) => { c.board = r.circuit.board; c.parts = r.circuit.parts; });
    return r;
  },
  toFile() { return JSON.stringify({ app: KEY, format: 1, ...this.circuit }, null, 2); },
  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ circuit: this.circuit, prefs: this.prefs }));
      this.saveOk = true;
    } catch { this.saveOk = false; }
  },
  restore() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (!s) return;
      const r = cleanCircuit(s.circuit);
      if (r) this.circuit = r.circuit;
      for (const k in DEFAULT_PREFS) if (s.prefs && (typeof s.prefs[k] === typeof DEFAULT_PREFS[k] || (k === 'speed' && SPEEDS.some((x) => x[0] === s.prefs[k])))) this.prefs[k] = s.prefs[k];
      this.geo = makeBoard(this.circuit.board);
    } catch { /* ไม่มีของเดิมหรืออ่านไม่ได้ เริ่มแผ่นเปล่า */ }
  },
};
