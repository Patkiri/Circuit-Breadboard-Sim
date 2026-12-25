// รายการอุปกรณ์ทั้งหมด เพิ่มอุปกรณ์ใหม่ = เพิ่มหนึ่งก้อนใน PARTS (ดู docs/ADD-PART.md)
// draw(L, props, r) วาดในแกนของตัวเอง: ขาแรกอยู่ (0,0) ขาสองอยู่ (L,0)
// r = ผลคำนวณ { v, i, state } หรือ undefined ตอนยังไม่มีผล, explain(props, r) = เล่าว่าเกิดอะไรขึ้น
const CATEGORIES = [
  { id: 'connect', name: 'สายและสวิตช์' },
  { id: 'power', name: 'แหล่งจ่ายและมิเตอร์' },
  { id: 'passive', name: 'R, C, L' },
  { id: 'semi', name: 'ไดโอดและ LED' },
  { id: 'ic', name: 'ทรานซิสเตอร์และ IC' },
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
function fmtSI(v, unit) {
  const [k, s] = [[1e-12, 'p'], [1e-9, 'n'], [1e-6, 'µ'], [1e-3, 'm'], [1, ''], [1e3, 'k'], [1e6, 'M']].filter((x) => v >= x[0] * 0.9999).at(-1) || [1e-12, 'p'];
  return `${Number((v / k).toPrecision(4))} ${s}${unit}`;
}
const fmtUF = (v) => `${Number((v * 1e6).toPrecision(4))} µF`;
function fmtOhm(v) {
  const [n, u] = v >= 1e6 ? [v / 1e6, 'MΩ'] : v >= 1e3 ? [v / 1e3, 'kΩ'] : [v, 'Ω'];
  return `${Number(n.toPrecision(4))} ${u}`;
}

const lead = (x1, x2) =>
  `<path d="M${x1} 0H${x2}" stroke="#6f767c" stroke-width="4" stroke-linecap="round"/><path d="M${x1} -.6H${x2}" stroke="#d5dade" stroke-width="2" stroke-linecap="round"/>`;
const options = (o) => Object.entries(o).map(([v, x]) => [v, x[0], x[1]]);

// ขาเรียงแถวเดียว n ขา ห่างกัน 1 ช่อง
const inline = (n) => Array.from({ length: n }, (_, i) => [i, 0]);
const UNITS = {
  ohm: [[1, 'Ω'], [1e3, 'kΩ'], [1e6, 'MΩ']], farad: [[1e-12, 'pF'], [1e-9, 'nF'], [1e-6, 'µF']],
  henry: [[1e-6, 'µH'], [1e-3, 'mH'], [1, 'H']], hertz: [[1, 'Hz'], [1e3, 'kHz']],
};
const capExplain = (p, r) => Math.abs(r.i) < 1e-6 ? (Math.abs(r.v) < 1e-3 ? 'ยังไม่มีประจุ' : `เก็บประจุไว้ที่ ${fmtUnit(r.v, 'V')} และนิ่งแล้ว กระแสไฟตรงจึงไม่ไหลผ่าน`)
  : `${r.i * r.v >= 0 ? 'กำลังชาร์จ' : 'กำลังคายประจุ'} ตอนนี้คร่อมอยู่ ${fmtUnit(r.v, 'V')} แรงดันเปลี่ยนทันทีไม่ได้ ต้องค่อยๆ เปลี่ยนตามกระแส`;

// อุปกรณ์หลายขาใช้ footprint = ตำแหน่งแต่ละขาเทียบขาแรก [คอลัมน์, แถว], anchorRow = แถวบังคับของขาแรก,
// axis = ขาที่กำหนดแนวตัว, links(props) = คู่ขาที่ต่อถึงกันข้างใน
const PARTS = {
  wire: {
    name: 'สายจัมเปอร์', prefix: 'W', cat: 'connect', pins: ['ปลาย 1', 'ปลาย 2'],
    conductor: true, repeat: true, minSpan: 1, maxSpan: Infinity,
    fields: [{ key: 'color', label: 'สีสาย', kind: 'swatch', options: options(WIRE_COLORS), def: 'auto' }],
    about: 'เชื่อมสองจุดให้เป็นจุดเดียวกัน เหมือนต่อแถบโลหะให้ยาวขึ้น',
    how: 'สีไม่มีผลกับไฟ แต่ใช้แดงกับฝั่ง + และดำกับฝั่ง − จะไล่วงจรง่ายกว่ามาก แบบอัตโนมัติเลือกสีตามรางไฟให้',
  },
  button: {
    name: 'ปุ่มกด', prefix: 'S', cat: 'connect', pins: ['1', '2', '3', '4'], loose: true, footprint: [[0, 0], [2, 0], [0, 3], [2, 3]], anchorRow: 'f', axis: 1,
    fields: [{ key: 'on', label: 'สถานะปุ่ม', kind: 'toggle', def: false, texts: ['ปล่อยอยู่', 'กดค้างอยู่'] }],
    links: (p) => [[0, 2], [1, 3], ...(p.on ? [[0, 1]] : [])],
    flip: ([a, b, c, d]) => [d, c, b, a],
    about: 'ต่อวงจรเฉพาะตอนกด ในซิมแตะปุ่มที่เลือกอยู่เพื่อกดหรือปล่อย',
    how: 'วางคร่อมร่องกลาง ขา 1 กับ 3 ต่อถึงกันตลอด และ 2 กับ 4 ต่อถึงกันตลอด การกดจะเชื่อมฝั่งซ้าย (1, 3) เข้ากับฝั่งขวา (2, 4)',
    explain: (p, r) => p.on ? `กดอยู่ ฝั่งซ้ายกับขวาต่อถึงกัน กระแสผ่าน ${fmtUnit(Math.abs(r.i), 'A')}` : `ปล่อยอยู่ วงจรขาด มีแรงดันคร่อม ${fmtUnit(Math.abs(r.v), 'V')}`,
    draw(L, p) {
      const m = L / 2;
      return [[0, 0], [L, 0], [0, 3 * U], [L, 3 * U]].map(([x, y]) => `<path d="M${x} ${y}V${y ? y - 12 : 12}" stroke="#aab1b6" stroke-width="5"/>`).join('') +
        `<rect x="${m - 24}" y="6" width="48" height="48" rx="4" fill="#3a3f43" stroke="#17191a"/><rect x="${m - 21}" y="9" width="42" height="42" rx="3" fill="#b6bcc0"/><circle cx="${m}" cy="30" r="14" fill="${p.on ? '#8c1f1a' : '#d3302f'}" stroke="#5d1210" stroke-width="${p.on ? 4 : 1.5}"/>`;
    },
  },
  slide: {
    name: 'สวิตช์เลื่อน', prefix: 'S', cat: 'connect', pins: ['1', '2 (กลาง)', '3'], loose: true, footprint: inline(3), axis: 2,
    fields: [{ key: 'on', label: 'ตำแหน่ง', kind: 'toggle', def: false, texts: ['กลางต่อกับ 1', 'กลางต่อกับ 3'] }],
    links: (p) => [p.on ? [1, 2] : [0, 1]],
    about: 'เลือกว่าจะให้ขากลางต่อกับขา 1 หรือขา 3 ในซิมแตะสวิตช์ที่เลือกอยู่เพื่อเลื่อน',
    how: 'ถ้าใช้เป็นสวิตช์เปิดปิดธรรมดา ใช้แค่ขากลางกับขาริมข้างเดียว',
    explain: (p, r) => `ขากลางต่อกับขา ${p.on ? 3 : 1} กระแสผ่าน ${fmtUnit(Math.abs(r.i), 'A')}`,
    draw: (L, p) => `<rect x="-13" y="-12" width="${L + 26}" height="24" rx="3" fill="#b6bcc0" stroke="#5a6165"/><rect x="${L / 2 - 17}" y="-7" width="34" height="14" rx="2" fill="#23282b"/><rect x="${p.on ? L / 2 + 1 : L / 2 - 15}" y="-9" width="14" height="18" rx="2" fill="#f2f3f2" stroke="#444"/>`,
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
  gen: {
    name: 'กำเนิดสัญญาณ', prefix: 'FG', cat: 'power', pins: ['+', '−'], bench: true, dynamic: true, minSpan: 1, maxSpan: Infinity,
    fields: [
      { key: 'wave', label: 'รูปคลื่น', kind: 'select', def: 'sine', options: [['sine', 'ไซน์'], ['square', 'สี่เหลี่ยม'], ['tri', 'สามเหลี่ยม']] },
      { key: 'freq', label: 'ความถี่', kind: 'unit', units: UNITS.hertz, min: 0.01, max: 1e6, def: 50, fmt: (v) => fmtSI(v, 'Hz'), presets: [1, 50, 1000, 10000] },
      { key: 'amp', label: 'ยอดคลื่น', kind: 'number', unit: 'Vp', min: 0, max: 50, step: 0.1, def: 5 },
      { key: 'offset', label: 'เลื่อนขึ้นลง (offset)', kind: 'number', unit: 'V', min: -50, max: 50, step: 0.1, def: 0 },
    ],
    screen: (p, r) => [fmtSI(p.freq, 'Hz'), r ? `ตอนนี้ ${fmtUnit(r.v, 'V')}` : `${p.amp} Vp`],
    summary: (p) => `${fmtSI(p.freq, 'Hz')} ${p.amp} Vp`,
    about: 'จ่ายไฟที่เปลี่ยนตามเวลา ใช้ดูว่าวงจรตอบสนองต่อสัญญาณอย่างไร',
    how: 'ดูรูปคลื่นได้ในแผงกราฟ มีความต้านทานภายใน 50 Ω เหมือนเครื่องจริง แรงดันจึงตกเมื่อโหลดดึงกระแสมาก',
    explain: (p) => `แกว่งระหว่าง ${fmtUnit(p.offset - p.amp, 'V')} ถึง ${fmtUnit(p.offset + p.amp, 'V')} วินาทีละ ${Number(p.freq.toPrecision(4))} รอบ`,
  },
  meter: {
    name: 'มัลติมิเตอร์', prefix: 'M', cat: 'power', pins: ['แดง (V/A)', 'ดำ (COM)'], bench: true, minSpan: 1, maxSpan: Infinity,
    fields: [{ key: 'mode', label: 'วัดอะไร', kind: 'select', def: 'V', options: [['V', 'แรงดัน DC (V⎓)'], ['A', 'กระแส DC (A⎓)'], ['Vac', 'แรงดัน AC (V~)'], ['Aac', 'กระแส AC (A~)']] }],
    // หน้าจอแสดงค่าเฉลี่ย (DC) หรือ RMS (AC) เหมือนมิเตอร์จริง ไม่ใช่ค่าชั่วขณะ
    screen: (p, r) => [r ? fmtUnit(r.read === undefined ? (p.mode[0] === 'A' ? r.i : r.v) : r.read, p.mode[0]) : 'ปิด', `${p.mode[0] === 'A' ? 'กระแส' : 'แรงดัน'} ${p.mode[1] ? 'AC (RMS)' : 'DC'}`],
    about: 'วัดแรงดันระหว่างสองจุด หรือวัดกระแสที่ไหลผ่านตัวมัน',
    how: 'วัดแรงดัน: แตะคร่อมสองขาของอุปกรณ์ (ขนาน) วัดกระแส: ต้องตัดวงจรแล้วแทรกมิเตอร์เข้าไป (อนุกรม) ห้ามใช้โหมดกระแสคร่อมแหล่งจ่าย เพราะเหมือนลัดวงจร',
    explain: (p, r) => p.mode[1] ? `ค่า RMS ของส่วนที่แกว่ง ไม่รวมไฟตรง ไซน์ยอด 1 V จะอ่านได้ 0.707 V` : p.mode === 'A'
      ? (Math.abs(r.i) < 1e-6 ? 'ไม่มีกระแสผ่านมิเตอร์ ตรวจว่าแทรกอยู่ในเส้นทางกระแสแล้วหรือยัง' : `กระแสไหล${r.i > 0 ? 'เข้าสายแดงออกสายดำ' : 'สวนทาง คือเข้าสายดำ ค่าจึงติดลบ'}`)
      : (r.v < -1e-6 ? 'ค่าติดลบแปลว่าสายแดงอยู่จุดที่แรงดันต่ำกว่าสายดำ' : 'สายแดงเทียบกับสายดำ ในโหมดนี้มิเตอร์แทบไม่ดึงกระแส (10 MΩ)'),
  },
  resistor: {
    name: 'ตัวต้านทาน', prefix: 'R', cat: 'passive', pins: ['1', '2'], minSpan: 3, maxSpan: 12,
    fields: [{ key: 'ohm', label: 'ค่าความต้านทาน', kind: 'unit', units: UNITS.ohm, fmt: fmtOhm, bands: true, min: 0.1, max: 1e8, def: 470, presets: [100, 220, 330, 470, 1000, 4700, 10000, 100000] },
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
  pot: {
    name: 'ตัวต้านทานปรับค่า', prefix: 'VR', cat: 'passive', pins: ['1', '2 (กลาง)', '3'], loose: true, footprint: inline(3), axis: 2,
    fields: [{ key: 'pos', label: 'หมุนไปที่', kind: 'range', unit: '%', min: 0, max: 100, step: 1, def: 50 },
      { key: 'ohm', label: 'ค่าเต็ม (ขา 1 ถึง 3)', kind: 'unit', units: UNITS.ohm, fmt: fmtOhm, min: 100, max: 1e6, def: 10000, presets: [1000, 10000, 100000] }],
    summary: (p) => `${fmtOhm(p.ohm)} ${p.pos}%`,
    about: 'หมุนแล้วขากลางเลื่อนไปมาระหว่างขา 1 กับ 3 ใช้แบ่งแรงดันหรือปรับกระแส',
    how: 'แบ่งแรงดัน: ขา 1 กับ 3 ต่อ + และ − แล้วเอาไฟจากขากลาง ปรับกระแส: ใช้ขากลางกับขาริมข้างเดียว และต่อตัวต้านทานคงที่ไว้ด้วยเผื่อหมุนสุด',
    explain: (p) => `ขา 1 ถึงกลางมี ${fmtOhm(Math.max(1, p.ohm * p.pos / 100))} กลางถึงขา 3 มี ${fmtOhm(Math.max(1, p.ohm * (1 - p.pos / 100)))}`,
    draw: (L, p) => `<rect x="${L / 2 - 33}" y="-33" width="66" height="44" rx="3" fill="#2c62b4" stroke="#173a70"/><circle cx="${L / 2}" cy="-11" r="15" fill="#e9ebea" stroke="#5c656a"/><path d="M${L / 2} -11m0 11v-22" stroke="#30383c" stroke-width="4" transform="rotate(${-135 + p.pos * 2.7} ${L / 2} -11)"/>`,
  },
  cap: {
    name: 'C เซรามิก', prefix: 'C', cat: 'passive', pins: ['1', '2'], dynamic: true, minSpan: 1, maxSpan: 5,
    fields: [{ key: 'farad', label: 'ค่าความจุ', kind: 'unit', units: UNITS.farad, fmt: (v) => fmtSI(v, 'F'), min: 1e-12, max: 1e-5, def: 1e-7, presets: [1e-10, 1e-9, 1e-8, 1e-7, 1e-6] },
      { key: 'vmax', label: 'ทนแรงดัน', kind: 'select', def: 50, options: [[50, '50 V'], [100, '100 V']] }],
    summary: (p) => fmtSI(p.farad, 'F'),
    about: 'เก็บประจุ ไม่มีขั้ว ใช้กรองสัญญาณรบกวนหรือจับเวลาสั้นๆ', how: 'เลขบนตัวอ่านแบบ 104 = 10 ตามด้วยศูนย์ 4 ตัว หน่วย pF คือ 100 nF',
    explain: capExplain,
    draw: (L) => lead(0, L) + `<ellipse cx="${L / 2}" cy="0" rx="19" ry="8.5" fill="#d08a3c" stroke="#7d4c18"/><ellipse cx="${L / 2 - 4}" cy="-3" rx="10" ry="2.4" fill="#fff" fill-opacity=".35"/>`,
  },
  ecap: {
    name: 'C อิเล็กโทรไลต์', prefix: 'C', cat: 'passive', pins: ['+', '−'], polar: true, dynamic: true, minSpan: 1, maxSpan: 5,
    fields: [{ key: 'farad', label: 'ค่าความจุ', kind: 'unit', units: UNITS.farad, fmt: fmtUF, min: 1e-7, max: 0.01, def: 1e-4, presets: [1e-6, 1e-5, 1e-4, 4.7e-4, 1e-3] },
      { key: 'vmax', label: 'ทนแรงดัน', kind: 'select', def: 25, options: [[16, '16 V'], [25, '25 V'], [50, '50 V']] }],
    summary: (p) => fmtUF(p.farad),
    about: 'เก็บประจุได้มาก ใช้กรองไฟให้เรียบหรือหน่วงเวลา', how: 'ขายาวคือ + แถบสีอ่อนข้างตัวคือฝั่ง − กลับขั้วแล้วบวมหรือระเบิดได้',
    explain: capExplain,
    draw: (L) => { const m = L / 2; return lead(0, L) + `<circle cx="${m}" r="25" fill="#22385c" stroke="#0f1c31"/><path d="M${m + 15} -20A25 25 0 0 1 ${m + 15} 20z" fill="#cfd8e4"/><circle cx="${m}" r="17" fill="#c3c8cc" stroke="#8d9499"/><path d="M${m - 11} 0h22M${m} -11v22" stroke="#8d9499" stroke-width="1.6"/>`; },
  },
  coil: {
    name: 'ตัวเหนี่ยวนำ', prefix: 'L', cat: 'passive', pins: ['1', '2'], dynamic: true, minSpan: 3, maxSpan: 12,
    fields: [{ key: 'henry', label: 'ค่าความเหนี่ยวนำ', kind: 'unit', units: UNITS.henry, fmt: (v) => fmtSI(v, 'H'), min: 1e-7, max: 10, def: 1e-3, presets: [1e-5, 1e-4, 1e-3, 1e-2, 0.1] }],
    summary: (p) => fmtSI(p.henry, 'H'),
    about: 'เก็บพลังงานในสนามแม่เหล็ก ต้านการเปลี่ยนแปลงของกระแส', how: 'ตัดกระแสทันทีจะเกิดไฟกระชากแรงดันสูง ถ้าใช้กับสวิตช์หรือทรานซิสเตอร์ให้ใส่ไดโอดคร่อมกลับขั้ว',
    explain: (p, r) => `กระแส ${fmtUnit(r.i, 'A')} ${Math.abs(r.v - r.i * 0.1) < 1e-3 ? 'นิ่งแล้ว จึงเหมือนสายไฟเส้นหนึ่ง' : 'กำลังเปลี่ยน จึงมีแรงดันคร่อม ' + fmtUnit(r.v, 'V')}`,
    draw: (L) => { const m = L / 2; return lead(0, L) + `<rect x="${m - 27}" y="-9.5" width="54" height="19" rx="9" fill="#3d7d5a" stroke="#1f4a33"/>` + [-16, -8, 0, 8, 16].map((x) => `<path d="M${m + x} -9V9" stroke="#b5713a" stroke-width="4"/>`).join(''); },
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
Object.assign(PARTS, {
  bjt: {
    name: 'ทรานซิสเตอร์', prefix: 'Q', cat: 'ic', footprint: inline(3), axis: 2, labelOff: 34, pins: ['1', '2', '3'],
    // ลำดับขาต่างกันตามเบอร์ นับจากซ้ายเมื่อหันด้านแบนเข้าหาตัว
    pinsFor: (p) => (p.model.startsWith('BC') ? ['C', 'B', 'E'] : ['E', 'B', 'C']).map((x) => `${x} (${{ C: 'คอลเลกเตอร์', B: 'เบส', E: 'อิมิตเตอร์' }[x]})`),
    fields: [{ key: 'model', label: 'เบอร์', kind: 'select', def: '2N3904', options: [['2N3904', '2N3904 (NPN)'], ['PN2222A', 'PN2222A (NPN)'], ['BC547B', 'BC547B (NPN)'], ['2N3906', '2N3906 (PNP)'], ['BC557B', 'BC557B (PNP)']] }],
    summary: (p) => p.model,
    about: 'ใช้กระแสเบสนิดเดียวคุมกระแสคอลเลกเตอร์ที่มากกว่า เป็นได้ทั้งสวิตช์และตัวขยาย',
    how: 'หันด้านแบนเข้าหาตัวแล้วนับขาจากซ้าย ลำดับขาต่างกันตามเบอร์ (BC547 เรียง C B E ส่วน 2N3904 เรียง E B C) ต้องมีตัวต้านทานที่ขา B เสมอ',
    explain: (p, r) => r.state === 'OFF' ? 'ปิดอยู่ แรงดันระหว่าง B กับ E ยังไม่ถึงราว 0.6 V กระแสจึงไม่ไหลผ่าน C–E'
      : r.state === 'SAT' ? `เปิดเต็มที่ (อิ่มตัว) เหมือนสวิตช์ปิดวงจร คร่อม C–E เหลือ ${fmtUnit(Math.abs(r.v), 'V')} กระแสเบส ${fmtUnit(Math.abs(r.ib), 'A')}`
        : `อยู่ช่วงขยาย กระแสเบส ${fmtUnit(Math.abs(r.ib), 'A')} คุมกระแสคอลเลกเตอร์ ${fmtUnit(Math.abs(r.i), 'A')}`,
    draw: (L, p) => `<path d="M${L / 2 - 23} 8H${L / 2 + 23}A24.5 24.5 0 1 0 ${L / 2 - 23} 8z" fill="#25282a" stroke="#0c0d0e"/><path d="M${L / 2 - 23} 8H${L / 2 + 23}" stroke="#6d757a" stroke-width="3"/><text x="${L / 2}" y="-8" font-size="10" fill="#cfd5d8" text-anchor="middle">${p.model}</text>`,
  },
  reg: {
    name: 'เรกูเลเตอร์', prefix: 'U', cat: 'ic', pins: ['IN', 'GND', 'OUT'], footprint: inline(3), axis: 2, labelOff: 46,
    volts: { 7805: 5, 7809: 9, 7812: 12 },
    fields: [{ key: 'model', label: 'เบอร์', kind: 'select', def: '7805', options: [['7805', '7805 (5 V)'], ['7809', '7809 (9 V)'], ['7812', '7812 (12 V)']] }],
    summary: (p) => p.model,
    about: 'รับไฟที่สูงกว่า แล้วจ่ายออกเป็นแรงดันคงที่ตามเบอร์',
    how: 'หันด้านที่มีตัวหนังสือเข้าหาตัว ขาจากซ้ายคือ IN, GND, OUT ไฟเข้าต้องสูงกว่าไฟออกราว 2 V ขึ้นไป ของจริงควรใส่ C 0.33 µF ที่ขาเข้าและ 0.1 µF ที่ขาออก',
    explain: (p, r) => r.state === 'REG' ? `เข้า ${fmtUnit(r.vin, 'V')} ออกคงที่ ${fmtUnit(r.v, 'V')} ส่วนต่างกลายเป็นความร้อน ${fmtUnit(r.w, 'W')}`
      : r.state === 'DROP' ? `ไฟเข้า ${fmtUnit(r.vin, 'V')} ไม่พอ จึงออกได้แค่ ${fmtUnit(r.v, 'V')}` : r.state === 'LIM' ? 'ชนลิมิตกระแสในตัว 1.5 A' : 'ไม่ได้จ่าย เพราะขาออกมีไฟสูงกว่าอยู่แล้วหรือไม่มีไฟเข้า',
    draw: (L, p) => `<rect x="${L / 2 - 40}" y="-24" width="80" height="9" fill="#b9bfc3" stroke="#70787d"/><rect x="${L / 2 - 40}" y="-16" width="80" height="25" rx="2" fill="#25282a" stroke="#0c0d0e"/><text x="${L / 2}" y="1" font-size="13" fill="#e0e4e6" text-anchor="middle">${p.model}</text>`,
  },
  opamp: {
    name: 'Op-amp', prefix: 'U', cat: 'ic', pins: ['1', '2', '3', '4', '5', '6', '7', '8'], loose: true,
    footprint: [[0, 0], [1, 0], [2, 0], [3, 0], [3, -3], [2, -3], [1, -3], [0, -3]], anchorRow: 'e', axis: 3, labelOff: 88,
    pinsFor: (p) => (p.model === 'LM358' ? ['OUT A', 'IN− A', 'IN+ A', 'V−', 'IN+ B', 'IN− B', 'OUT B', 'V+'] : ['ไม่ใช้', 'IN−', 'IN+', 'V−', 'ไม่ใช้', 'OUT', 'V+', 'ไม่ใช้']).map((x, i) => `${i + 1} ${x}`),
    flip: (p) => [...p.slice(4), ...p.slice(0, 4)],
    fields: [{ key: 'model', label: 'เบอร์', kind: 'select', def: 'LM358', options: [['LM358', 'LM358 (2 ตัวในชิป)'], ['LM741', 'LM741 (1 ตัว)']] }],
    summary: (p) => p.model,
    about: 'ขยายผลต่างของ IN+ กับ IN− ใช้ทำวงจรขยาย วงจรตาม หรือเปรียบเทียบแรงดัน',
    how: 'วางคร่อมร่องกลาง รอยบากอยู่ซ้าย ขา 1 อยู่ล่างซ้าย ต้องต่อไฟเลี้ยง V+ และ V− ก่อนเสมอ ป้อนกลับจาก OUT มา IN− เพื่อให้ขยายเป็นสัดส่วน',
    explain: (p, r) => r.units.some((u) => u.state === 'BAD') ? 'ทำงานไม่ได้ ขาออกน่าจะต่อชนไฟเลี้ยงหรือกราวด์' : r.state === 'OFF' ? 'ยังไม่มีไฟเลี้ยงพอ' : r.units.map((u, i) => `${r.units.length > 1 ? 'ตัว ' + 'AB'[i] + ': ' : ''}${u.state === 'LIN' ? `ขยายอยู่ ออก ${fmtUnit(u.v, 'V')} และพยายามให้ IN+ กับ IN− เท่ากัน` : u.state === 'HI' ? `สุดฝั่งบน ${fmtUnit(u.v, 'V')} เพราะ IN+ สูงกว่า IN−` : `สุดฝั่งล่าง ${fmtUnit(u.v, 'V')} เพราะ IN+ ไม่สูงกว่า IN−`}`).join(' · ') + ' (แรงดันเทียบขา V−)',
    draw: (L, p) => [0, 1, 2, 3].map((i) => `<path d="M${i * U} 0v-12M${i * U} ${-3 * U}v12" stroke="#aab1b6" stroke-width="6"/>`).join('') +
      `<rect x="-11" y="${-2.6 * U}" width="${L + 22}" height="${2.2 * U}" rx="2" fill="#25282a" stroke="#0c0d0e"/><path d="M-11 ${-1.5 * U - 7}a7 7 0 0 1 0 14" fill="#50575b"/><circle cx="0" cy="-16" r="3" fill="#7b8387"/><text x="${L / 2 + 3}" y="${-1.5 * U + 5}" font-size="14" fill="#e0e4e6" text-anchor="middle">${p.model}</text>`,
  },
});
const pinNames = (p) => { const d = PARTS[p.type]; return d.pinsFor ? d.pinsFor(p.props) : d.pins; };
const pinLabel = (p, i) => { const n = pinNames(p)[i]; return PARTS[p.type].conductor || PARTS[p.type].bench ? n : 'ขา ' + n; };

function dBody(L, fill, edge, band) {
  const m = L / 2;
  return lead(0, L) + `<rect x="${m - 21}" y="-10.5" width="42" height="21" rx="3" fill="${fill}" stroke="${edge}"/>` +
    `<rect x="${m + 9}" y="-10.5" width="6" height="21" fill="${band}"/><path d="M${m - 17} -6H${m + 6}" stroke="#fff" stroke-opacity=".3" stroke-width="2.6" stroke-linecap="round"/>`;
}

function cleanProps(type, src) {
  const out = {};
  for (const f of PARTS[type].fields) {
    const v = src && src[f.key];
    if (f.kind === 'toggle') out[f.key] = v === true;
    else if (f.options) out[f.key] = f.options.some((o) => o[0] === v) ? v : f.def;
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
