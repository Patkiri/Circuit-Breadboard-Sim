// รายการอุปกรณ์ทั้งหมด เพิ่มอุปกรณ์ใหม่ = เพิ่มหนึ่งก้อนใน PARTS (ดู docs/ADD-PART.md)
// draw(L, props, r) วาดในแกนของตัวเอง: ขาแรกอยู่ (0,0) ขาสองอยู่ (L,0)
// r = ผลคำนวณ { v, i, state } หรือ undefined ตอนยังไม่มีผล, explain(props, r) = เล่าว่าเกิดอะไรขึ้น
const CATEGORIES = [
  { id: 'connect', name: 'สายต่อ' },
  { id: 'power', name: 'แหล่งจ่ายและมิเตอร์' },
  { id: 'passive', name: 'ตัวต้านทาน' },
  { id: 'semi', name: 'ไดโอดและ LED' },
];

const WIRE_COLORS = {
  auto: ['อัตโนมัติ', null], red: ['แดง', '#d3302f'], black: ['ดำ', '#2b2d30'], blue: ['น้ำเงิน', '#2467c9'],
  green: ['เขียว', '#2c9350'], yellow: ['เหลือง', '#e9b91c'], orange: ['ส้ม', '#e67422'], white: ['ขาว', '#eef0ee'],
};
const LED_COLORS = {
  red: ['แดง', '#e5352d'], green: ['เขียว', '#35b04a'], yellow: ['เหลือง', '#f0bf26'], blue: ['น้ำเงิน', '#2f6fe4'], white: ['ขาว', '#e9eff5'],
};
const BAND = [
  ['ดำ', '#1c1c1c'], ['น้ำตาล', '#7a4320'], ['แดง', '#cc2a22'], ['ส้ม', '#ec7a1c'], ['เหลือง', '#eec81e'],
  ['เขียว', '#2f8f46'], ['น้ำเงิน', '#2a5fbe'], ['ม่วง', '#7c46a8'], ['เทา', '#85888c'], ['ขาว', '#f5f5f2'],
];
const GOLD = ['ทอง', '#c79a35'], SILVER = ['เงิน', '#b9bec4'];
const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];

function nearestE24(ohm) {
  const e = Math.floor(Math.log10(ohm)) - 1;
  let best = null;
  for (const k of [e - 1, e, e + 1]) for (const m of E24) {
    const v = Number((m * 10 ** k).toPrecision(2));
    if (best === null || Math.abs(v - ohm) < Math.abs(best - ohm)) best = v;
  }
  return best;
}
function resistorBands(ohm) {
  const v = nearestE24(ohm);
  const exp = Math.floor(Math.log10(v) + 1e-9) - 1;
  const digits = Math.round(v / 10 ** exp);
  const mult = exp >= 0 ? BAND[exp] : exp === -1 ? GOLD : SILVER;
  return [BAND[Math.floor(digits / 10)], BAND[digits % 10], mult, GOLD];
}
function fmtOhm(v) {
  const [n, u] = v >= 1e6 ? [v / 1e6, 'MΩ'] : v >= 1e3 ? [v / 1e3, 'kΩ'] : [v, 'Ω'];
  return `${Number(n.toPrecision(4))} ${u}`;
}

const lead = (x1, x2) =>
  `<path d="M${x1} 0H${x2}" stroke="#6f767c" stroke-width="4" stroke-linecap="round"/><path d="M${x1} -.6H${x2}" stroke="#d5dade" stroke-width="2" stroke-linecap="round"/>`;
const options = (o) => Object.entries(o).map(([v, x]) => [v, x[0], x[1]]);

const PARTS = {
  wire: {
    name: 'สายจัมเปอร์', prefix: 'W', cat: 'connect', pins: ['ปลาย 1', 'ปลาย 2'],
    conductor: true, repeat: true, minSpan: 1, maxSpan: Infinity,
    fields: [{ key: 'color', label: 'สีสาย', kind: 'swatch', options: options(WIRE_COLORS), def: 'auto' }],
    about: 'เชื่อมสองจุดให้เป็นจุดเดียวกัน เหมือนต่อแถบโลหะให้ยาวขึ้น',
    how: 'สีไม่มีผลกับไฟ แต่ใช้แดงกับฝั่ง + และดำกับฝั่ง − จะไล่วงจรง่ายกว่ามาก แบบอัตโนมัติเลือกสีตามรางไฟให้',
  },
  supply: {
    name: 'แหล่งจ่าย DC', prefix: 'PS', cat: 'power', pins: ['+', '−'], bench: true, minSpan: 1, maxSpan: Infinity,
    fields: [
      { key: 'volt', label: 'แรงดัน', kind: 'number', unit: 'V', min: 0, max: 60, step: 0.1, def: 5 },
      { key: 'limit', label: 'จำกัดกระแส', kind: 'number', unit: 'mA', min: 1, max: 5000, step: 1, def: 100 },
    ],
    screen: (p, r) => (r ? [fmtUnit(r.v, 'V'), `${fmtUnit(r.i, 'A')} ${r.state === 'OFF' ? '' : r.state}`] : ['ปิด', `ตั้ง ${p.volt} V`]),
    explain: (p, r) => r.state === 'CC' ? `วงจรดึงกระแสถึงลิมิต ${p.limit} mA เครื่องจึงลดแรงดันลงเอง (โหมด CC)`
      : r.state === 'OFF' ? 'มีไฟแรงดันสูงกว่าดันกลับมา ตัวนี้จึงไม่ได้จ่าย'
        : r.i < 1e-6 ? 'มีแรงดันพร้อมจ่าย แต่ยังไม่มีทางให้กระแสไหลครบรอบ' : `คุมแรงดันไว้ที่ ${p.volt} V (โหมด CV) ส่วนกระแสขึ้นกับวงจรที่มาต่อ`,
    about: 'จ่ายไฟให้วงจร สายแดงคือ + สายดำคือ −',
    how: 'เสียบสายแดงที่ราง + และสายดำที่ราง − แล้วค่อยดึงไฟจากรางไปใช้ ตั้งจำกัดกระแสไว้ต่ำก่อนเสมอ ถ้าต่อผิดเครื่องจะช่วยลดความเสียหาย',
  },
  meter: {
    name: 'มัลติมิเตอร์', prefix: 'M', cat: 'power', pins: ['แดง (V/A)', 'ดำ (COM)'], bench: true, minSpan: 1, maxSpan: Infinity,
    fields: [{ key: 'mode', label: 'วัดอะไร', kind: 'select', def: 'V', options: [['V', 'แรงดัน DC (V)'], ['A', 'กระแส DC (A)']] }],
    screen: (p, r) => [r ? fmtUnit(p.mode === 'A' ? r.i : r.v, p.mode) : 'ปิด', p.mode === 'A' ? 'กระแส DC' : 'แรงดัน DC'],
    about: 'วัดแรงดันระหว่างสองจุด หรือวัดกระแสที่ไหลผ่านตัวมัน',
    how: 'วัดแรงดัน: แตะคร่อมสองขาของอุปกรณ์ (ขนาน) วัดกระแส: ต้องตัดวงจรแล้วแทรกมิเตอร์เข้าไป (อนุกรม) ห้ามใช้โหมดกระแสคร่อมแหล่งจ่าย เพราะเหมือนลัดวงจร',
    explain: (p, r) => p.mode === 'A'
      ? (Math.abs(r.i) < 1e-6 ? 'ไม่มีกระแสผ่านมิเตอร์ ตรวจว่าแทรกอยู่ในเส้นทางกระแสแล้วหรือยัง' : `กระแสไหล${r.i > 0 ? 'เข้าสายแดงออกสายดำ' : 'สวนทาง คือเข้าสายดำ ค่าจึงติดลบ'}`)
      : (r.v < -1e-6 ? 'ค่าติดลบแปลว่าสายแดงอยู่จุดที่แรงดันต่ำกว่าสายดำ' : 'สายแดงเทียบกับสายดำ ในโหมดนี้มิเตอร์แทบไม่ดึงกระแส (10 MΩ)'),
  },
  resistor: {
    name: 'ตัวต้านทาน', prefix: 'R', cat: 'passive', pins: ['1', '2'], minSpan: 3, maxSpan: 12,
    fields: [{ key: 'ohm', label: 'ค่าความต้านทาน', kind: 'ohm', min: 0.1, max: 1e8, def: 470, presets: [100, 220, 330, 470, 1000, 4700, 10000, 100000] },
      { key: 'watt', label: 'ทนกำลัง', kind: 'select', def: 0.25, options: [[0.25, '1/4 W (ตัวทั่วไป)'], [0.5, '1/2 W'], [1, '1 W']] }],
    explain: (p, r) => Math.abs(r.i) < 1e-6 ? 'ไม่มีกระแสไหลผ่าน แรงดันคร่อมจึงเป็น 0 ตามกฎของโอห์ม'
      : `กฎของโอห์ม: I = V ÷ R = ${fmtUnit(Math.abs(r.v), 'V')} ÷ ${fmtOhm(p.ohm)} = ${fmtUnit(Math.abs(r.i), 'A')}`,
    summary: (p) => fmtOhm(p.ohm),
    about: 'จำกัดกระแสหรือแบ่งแรงดัน ไม่มีขั้ว เสียบกลับด้านได้',
    how: 'อ่านค่าจากแถบสี เริ่มจากฝั่งตรงข้ามแถบทอง ขาทั้งสองต้องอยู่คนละแถวกัน',
    draw(L, p) {
      const m = L / 2, b = resistorBands(p.ohm);
      const xs = [-15, -6, 3, 16], hs = [9.4, 7.6, 7.6, 9.4];
      return lead(0, L) +
        `<path d="M${m - 25} 0c0-7 3-10 8-10 5 0 6 2 10 2h14c4 0 5-2 10-2 5 0 8 3 8 10s-3 10-8 10c-5 0-6-2-10-2h-14c-4 0-5 2-10 2-5 0-8-3-8-10z" fill="#dcbf8f" stroke="#927448" stroke-width="1"/>` +
        b.map((c, i) => `<rect x="${m + xs[i] - 2.2}" y="${-hs[i]}" width="4.4" height="${hs[i] * 2}" fill="${c[1]}"/>`).join('') +
        `<path d="M${m - 18} -6.2H${m + 18}" stroke="#fff" stroke-opacity=".38" stroke-width="2.4" stroke-linecap="round"/>`;
    },
  },
  diode: {
    name: 'ไดโอด', prefix: 'D', cat: 'semi', pins: ['A (+)', 'K (−)'], polar: true, minSpan: 3, maxSpan: 12,
    fields: [{ key: 'model', label: 'เบอร์', kind: 'select', def: '1N4004', options: ['1N4001', '1N4004', '1N4007'].map((x) => [x, x]) }],
    summary: (p) => p.model,
    about: 'ให้กระแสไหลทางเดียว จาก A ไป K ใช้กันต่อไฟกลับขั้วได้',
    how: 'ขาฝั่งแถบสีเงินคือ K กระแสไหลเข้าทาง A แล้วออกทาง K',
    explain: (p, r) => r.i > 1e-6 ? `นำกระแสอยู่ มีแรงดันตกคร่อมราว ${fmtUnit(r.v, 'V')} แรงดันหลังไดโอดจึงต่ำลงเท่านี้`
      : r.v < -0.01 ? `ต่อกลับขั้วอยู่ จึงกั้นกระแสไว้ รับแรงดันย้อน ${fmtUnit(-r.v, 'V')}` : 'แรงดันยังไม่พอให้นำกระแส (ต้องราว 0.6–0.7 V)',
    draw: (L) => dBody(L, '#2a2c2f', '#0f1011', '#ced4d9'),
  },
  zener: {
    name: 'ซีเนอร์ไดโอด', prefix: 'Z', cat: 'semi', pins: ['A (+)', 'K (−)'], polar: true, minSpan: 3, maxSpan: 12,
    fields: [{
      key: 'model', label: 'เบอร์', kind: 'select', def: '1N4733A',
      options: [['1N4728A', 3.3], ['1N4730A', 3.9], ['1N4732A', 4.7], ['1N4733A', 5.1], ['1N4734A', 5.6], ['1N4735A', 6.2], ['1N4739A', 9.1], ['1N4742A', 12]].map(([m, v]) => [m, `${m} (${v} V)`]),
    }],
    summary: (p) => p.model,
    about: 'ใช้รักษาแรงดันให้ใกล้ค่าคงที่ โดยต่อกลับขั้ว',
    how: 'งานรักษาแรงดันให้ขา K (ฝั่งแถบดำ) อยู่ด้าน + และต้องมีตัวต้านทานอนุกรมเสมอ',
    explain: (p, r) => {
      const [vz, izt] = ZENER_MODEL[p.model];
      if (r.i > 1e-6) return 'ต่อหันขั้วไปหน้า จึงทำตัวเหมือนไดโอดธรรมดา ถ้าจะใช้รักษาแรงดันให้สลับขา';
      if (-r.i < 0.001) return `กระแสย้อนยังน้อยกว่า 1 mA จึงยังรักษาแรงดันไม่ได้จริง แรงดันก่อนถึงซีเนอร์อาจต่ำไป หรือโหลดดึงกระแสไปหมด`;
      return `กำลังรักษาแรงดันไว้ที่ ${fmtUnit(-r.v, 'V')} ค่า ${vz} V ตามเบอร์วัดที่ ${izt * 1000} mA กระแสน้อยกว่านั้นจะได้แรงดันต่ำลงบ้าง`;
    },
    draw: (L) => dBody(L, '#d9772f', '#8d4313', '#1d1d1d'),
  },
  led: {
    name: 'LED', prefix: 'LED', cat: 'semi', pins: ['A (+)', 'K (−)'], polar: true, minSpan: 1, maxSpan: 5,
    fields: [{ key: 'color', label: 'สี', kind: 'swatch', options: options(LED_COLORS), def: 'red' }],
    summary: (p) => 'สี' + LED_COLORS[p.color][0],
    about: 'ไดโอดเปล่งแสง ติดเมื่อกระแสไหลจาก A ไป K',
    how: 'ขายาวคือ A (+) ขอบตัดเรียบคือฝั่ง K (−) ต้องมีตัวต้านทานอนุกรมเสมอ',
    explain: (p, r) => r.i > 1e-3 ? `ติดอยู่ กระแส ${fmtUnit(r.i, 'A')} และมีแรงดันตกคร่อม ${fmtUnit(r.v, 'V')} ส่วนที่เหลือไปตกที่ตัวต้านทาน`
      : r.i > 5e-5 ? 'ติดริบหรี่ เพราะกระแสไม่ถึง 1 mA ลดค่าตัวต้านทานได้ถ้าอยากให้สว่างขึ้น'
        : r.v < -0.01 ? 'ไม่ติด เพราะต่อกลับขั้ว ลองสลับขา' : 'ไม่ติด เพราะยังไม่มีกระแสไหลพอ ตรวจว่าครบวงจรและแรงดันสูงพอหรือยัง',
    draw(L, p, r) {
      const m = L / 2, c = LED_COLORS[p.color][1], glow = r && r.i > 2e-5 ? Math.min(1, Math.sqrt(r.i / 0.015)) : 0;
      return (glow ? `<circle cx="${m}" r="${26 + 26 * glow}" fill="url(#glow-${p.color})" opacity="${0.35 + 0.65 * glow}"/>` : '') + lead(0, L) +
        `<path d="M${m + 16} -11.5V11.5A19.7 19.7 0 1 1 ${m + 16} -11.5z" fill="${c}" fill-opacity=".86" stroke="#000" stroke-opacity=".38" stroke-width="1.2"/>` +
        `<circle cx="${m}" r="13.5" fill="${c}" stroke="#fff" stroke-opacity=".35"/><ellipse cx="${m - 5}" cy="-6" rx="5" ry="3.4" fill="#fff" fill-opacity=".65"/>` +
        (glow ? `<circle cx="${m}" r="11" fill="#fff" opacity="${0.75 * glow}"/>` : '');
    },
  },
};
function dBody(L, fill, edge, band) {
  const m = L / 2;
  return lead(0, L) + `<rect x="${m - 21}" y="-10.5" width="42" height="21" rx="3" fill="${fill}" stroke="${edge}"/>` +
    `<rect x="${m + 9}" y="-10.5" width="6" height="21" fill="${band}"/><path d="M${m - 17} -6H${m + 6}" stroke="#fff" stroke-opacity=".3" stroke-width="2.6" stroke-linecap="round"/>`;
}

function cleanProps(type, src) {
  const out = {};
  for (const f of PARTS[type].fields) {
    const v = src && src[f.key];
    if (f.options) out[f.key] = f.options.some((o) => o[0] === v) ? v : f.def;
    else out[f.key] = typeof v === 'number' && isFinite(v) ? Math.min(f.max, Math.max(f.min, v)) : f.def;
  }
  return out;
}
function wireColor(part) {
  if (part.props.color !== 'auto') return WIRE_COLORS[part.props.color][1];
  const s = part.pins.map((h) => (/^[TB][+-]/.test(h) ? h[1] : ''));
  if (s.includes('+')) return WIRE_COLORS.red[1];
  if (s.includes('-')) return WIRE_COLORS.black[1];
  return ['green', 'yellow', 'orange', 'blue'].map((c) => WIRE_COLORS[c][1])[(parseInt(part.name.slice(1), 10) || 0) % 4];
}
