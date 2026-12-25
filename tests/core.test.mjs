import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = ['board', 'parts', 'sim', 'guide', 'live', 'store', 'schem'].map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');
const { makeBoard, makeNets, checkCircuit, cleanCircuit, resistorBands, nearestE24, EXAMPLES, simulate, checkRatings, makeGuide, buildSim, footprintPins, flipPins, slowFactor, PARTS, layoutSchem } =
  new Function(src + ';return {makeBoard,makeNets,checkCircuit,cleanCircuit,resistorBands,nearestE24,EXAMPLES,simulate,checkRatings,makeGuide,buildSim,footprintPins,flipPins,slowFactor,PARTS,layoutSchem}')();
const load = (parts, board = {}) => { const r = cleanCircuit({ board, parts }); return { ...r, geo: makeBoard(r.circuit.board), parts: r.circuit.parts }; };

test('จำนวนรูตรงกับแผ่นจริง', () => {
  assert.equal(makeBoard({ size: 'full', split: false }).holes.size, 830);
  assert.equal(makeBoard({ size: 'half', split: false }).holes.size, 400);
});
test('แถวเดียวกันต่อถึงกัน ร่องกลางแยกฝั่ง และรางขาดกลางได้', () => {
  const n = makeNets(makeBoard({ size: 'full', split: false }), []), s = makeNets(makeBoard({ size: 'full', split: true }), []);
  assert.equal(n.of('a5'), n.of('e5'));
  assert.notEqual(n.of('e5'), n.of('f5'));
  assert.notEqual(n.of('a5'), n.of('a6'));
  assert.equal(n.of('T+1'), n.of('T+50'));
  assert.equal(s.of('T+1'), s.of('T+25'));
  assert.notEqual(s.of('T+25'), s.of('T+26'));
});
test('สายรวมจุดต่อเป็นวงได้โดยไม่ค้าง', () => {
  const c = load([['a1', 'a2'], ['b2', 'b3'], ['c3', 'c1']].map((pins) => ({ type: 'wire', pins })));
  assert.equal(makeNets(c.geo, c.parts).of('e1'), makeNets(c.geo, c.parts).of('e3'));
});
test('แถบสีตัวต้านทาน', () => {
  const b = (v) => resistorBands(v).map((x) => x[0]).join(' ');
  assert.equal(b(470), 'เหลือง ม่วง น้ำตาล ทอง');
  assert.equal(b(1000), 'น้ำตาล ดำ แดง ทอง');
  assert.equal(b(4.7), 'เหลือง ม่วง ทอง ทอง');
  assert.equal(b(100000), 'น้ำตาล ดำ เหลือง ทอง');
  assert.equal(nearestE24(500), 510);
  assert.equal(nearestE24(980), 1000);
});
test('ตรวจลัดวงจร LED ไม่มีตัวต้านทาน และขาอยู่แถวเดียวกัน', () => {
  const s = { type: 'supply', pins: ['T+1', 'T-1'] };
  const short = load([s, { type: 'wire', pins: ['T+2', 'T-2'] }]);
  assert.match(checkCircuit(short.geo, short.parts)[0].text, /ลัดวงจร/);
  const led = load([s, { type: 'wire', pins: ['T+2', 'j5'] }, { type: 'wire', pins: ['T-6', 'j7'] }, { type: 'led', pins: ['g5', 'g7'] }]);
  assert.match(checkCircuit(led.geo, led.parts)[0].text, /ต่อตรงกับ PS1/);
  const row = load([{ type: 'resistor', pins: ['a5', 'e5'] }]);
  assert.match(checkCircuit(row.geo, row.parts)[0].text, /จุดเดียวกัน/);
});
test('ตัวอย่างทุกวงจรสมบูรณ์และไม่มีคำเตือน', () => {
  for (const x of EXAMPLES) {
    const c = load(x.data.parts, x.data.board);
    assert.equal(c.dropped, 0);
    assert.deepEqual(checkCircuit(c.geo, c.parts), []);
  }
});
test('ไฟล์เสียหรือแปลกปลอมไม่ทำให้พัง', () => {
  assert.equal(cleanCircuit(null), null);
  assert.equal(cleanCircuit({ parts: 'x' }), null);
  const c = load([null, { type: '__proto__', pins: [] }, { type: 'constructor', pins: ['a1', 'a2'] }, { type: 'resistor', pins: ['a1', 'a99'] },
    { type: 'resistor', pins: ['a1', 'a6'], props: { ohm: '<b>' } }, { type: 'wire', pins: ['a1', 'b9'] }]);
  assert.equal(c.parts.length, 1);
  assert.equal(c.parts[0].props.ohm, 470);
  assert.equal(c.dropped, 5);
});

// ---------- ตัวคำนวณ ----------
const run = (parts) => { const c = load(parts); assert.equal(c.dropped, 0); const sim = simulate(c.geo, c.parts); assert.ok(sim.ok, 'ต้องคำนวณสำเร็จ'); return { ...c, sim, r: (n) => sim.parts.get(c.parts.find((p) => p.name === n).id) }; };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `ได้ ${a} แต่ควรได้ ${b} ± ${tol}`);
const PS = (volt, limit = 1000, pins = ['T+1', 'T-1']) => ({ type: 'supply', pins, props: { volt, limit } });
const R = (ohm, ...pins) => ({ type: 'resistor', pins, props: { ohm } });
const W = (...pins) => ({ type: 'wire', pins });
const series = (extra, volt, limit) => [PS(volt, limit), W('T+2', 'j5'), R(470, 'h5', 'h10'), W('j15', 'T-6'), ...extra];

test('แบ่งแรงดันและมิเตอร์', () => {
  const c = run([...series([R(1000, 'g10', 'g15')], 9), { type: 'meter', pins: ['j10', 'T-7'], props: { mode: 'V' } }]);
  near(c.r('M1').v, 9 * 1000 / 1470, 0.002);
  near(c.r('R1').i, 9 / 1470, 1e-6);
  near(c.r('PS1').i, 9 / 1470, 2e-6);
  near(c.sim.volt('f10'), 6.122, 0.002);
  assert.equal(c.sim.volt('a40'), null);
});
test('แอมมิเตอร์อนุกรมอ่านทิศถูก', () => {
  const c = run([PS(5), R(500, 'T+2', 'j5'), { type: 'meter', pins: ['h5', 'h9'], props: { mode: 'A' } }, W('j9', 'T-6')]);
  near(c.r('M1').i, 0.01, 2e-5);
});
test('LED และไดโอดสอดคล้องกับสมการ Shockley', () => {
  const c = run(series([{ type: 'led', pins: ['g10', 'g15'] }], 5)), i = c.r('LED1').i, v = c.r('LED1').v;
  near(i, (5 - v) / 470, 1e-5);
  near(v, 1.85 + 2 * 0.02585 * Math.log(i / 0.01) + 5 * i, 1e-3);
  const d = run(series([{ type: 'diode', pins: ['g10', 'g15'] }], 9)).r('D1');
  near(d.v, 0.72, 0.03);
  const rev = run(series([{ type: 'led', pins: ['g15', 'g10'] }], 5)).r('LED1');
  assert.ok(Math.abs(rev.i) < 1e-7);
  near(rev.v, -5, 0.01);
});
test('ซีเนอร์รักษาแรงดัน หลุดเมื่อโหลดหนัก และนำเมื่อหันหน้า', () => {
  const z = { type: 'zener', pins: ['g15', 'g10'] };
  const c = run(series([z], 9)).r('Z1');
  assert.ok(-c.v > 4.6 && -c.v < 5.1, String(c.v));
  near(-c.i, (9 + c.v) / 470, 1e-5);
  const heavy = run(series([z, R(220, 'i10', 'i15')], 9)).r('Z1');
  near(-heavy.v, 9 * 220 / 690, 0.01);
  assert.ok(-heavy.i < 1e-4);
  const fwd = run(series([{ type: 'zener', pins: ['g10', 'g15'] }], 9)).r('Z1');
  near(fwd.v, 0.74, 0.05);
  // ที่กระแสทดสอบตาม datasheet ต้องได้แรงดันตามเบอร์
  const izt = run([PS(20, 49), { type: 'zener', pins: ['T-6', 'T+6'] }].map((p) => p.type === 'zener' ? { ...p, pins: ['j9', 'j5'] } : p).concat(W('T+3', 'i5'), W('i9', 'T-9')));
  near(-izt.r('Z1').v, 5.1, 0.01);
});
test('ลัดวงจรชนลิมิต และแหล่งจ่ายสองตัวขนานกัน', () => {
  const s = run([PS(5, 100), W('T+2', 'T-2')]).r('PS1');
  assert.equal(s.state, 'CC');
  near(s.i, 0.1, 1e-9);
  near(s.v, 0.001, 1e-4);
  const two = run([PS(9), PS(5, 1000, ['T+3', 'T-3']), R(1000, 'T+10', 'j20'), W('i20', 'T-20')]);
  assert.equal(two.r('PS2').state, 'OFF');
  near(two.r('PS1').v, 9, 0.001);
});
test('เตือนเมื่อเกินพิกัด', () => {
  const c = run([PS(9, 5000), R(100, 'T+2', 'j5'), W('i5', 'T-6')]);
  assert.match(checkRatings(c.parts, c.sim)[0].text, /ร้อนเกิน/);
});
test('วงจรสุ่ม 400 แบบ: คำนวณสำเร็จและกระแสเข้าออกทุกจุดเท่ากัน', () => {
  let seed = 7, fail = 0, worst = 0;
  const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * n); };
  const kinds = ['wire', 'resistor', 'resistor', 'diode', 'zener', 'led', 'led', 'meter'];
  for (let t = 0; t < 400; t++) {
    const parts = [PS(1 + rnd(30), 20 + rnd(2000), ['j1', 'j2'])];
    if (t % 4 === 0) parts.push(PS(1 + rnd(20), 100 + rnd(500), ['j3', 'j' + (4 + rnd(3))]));
    for (let k = 0; k < 4 + rnd(12); k++) parts.push({ type: kinds[rnd(8)], pins: ['fghi'[rnd(4)] + (1 + rnd(9)), 'fghi'[rnd(4)] + (1 + rnd(9))],
      props: { ohm: 10 ** (1 + rnd(5)), mode: rnd(2) ? 'A' : 'V', color: ['red', 'blue'][rnd(2)] } });
    const c = load(parts), sim = simulate(c.geo, c.parts), sum = {};
    if (!sim.ok) { fail++; continue; }
    for (const p of c.parts) {
      const i = sim.parts.get(p.id).i * (p.type === 'supply' ? -1 : 1), [a, b] = p.pins.map((h) => c.geo.holes.get(h).strip);
      sum[a] = (sum[a] || 0) + i; sum[b] = (sum[b] || 0) - i;
    }
    for (const k in sum) worst = Math.max(worst, Math.abs(sum[k]));
  }
  assert.equal(fail, 0, `คำนวณไม่สำเร็จ ${fail} วงจร`);
  assert.ok(worst < 2e-6, `กระแสไม่สมดุล ${worst} A`);
});

test('โหมดสอนต่อ: ครบทุกชิ้น ชิ้นละครั้ง ไล่จากขั้ว + และแหล่งจ่ายอยู่ท้าย', () => {
  const c = run(EXAMPLES[0].data.parts), g = makeGuide(c.geo, c.parts, c.sim);
  const names = g.filter((s) => s.id).map((s) => c.parts.find((p) => p.id === s.id).name);
  assert.deepEqual(names, ['W1', 'R1', 'LED1', 'W2', 'PS1']);
  assert.ok(g.at(-1).last && g.at(-1).rows.length === 3);
  const loose = load([W('a1', 'a5'), R(100, 'b20', 'b25')]);
  assert.equal(makeGuide(loose.geo, loose.parts, null).filter((s) => s.id).length, 2);
});

// ---------- อุปกรณ์หลายขา ----------
const B = (model, hole = 'f10') => ({ type: 'bjt', pins: ['', '', ''].map((_, i) => hole[0] + (Number(hole.slice(1)) + i)), props: { model } });
test('footprint: คร่อมร่องกลาง กลับด้านได้ และไฟล์ที่ขาผิดตำแหน่งถูกปฏิเสธ', () => {
  const g = makeBoard({ size: 'full', split: false }), p = footprintPins(g, 'opamp', 'c10');
  assert.deepEqual(p, ['e10', 'e11', 'e12', 'e13', 'f13', 'f12', 'f11', 'f10']);
  assert.equal(footprintPins(g, 'opamp', 'a62'), null);
  for (const type of ['opamp', 'button', 'bjt']) {
    const q = footprintPins(g, type, 'f20');
    assert.equal(load([{ type, pins: flipPins(type, q) }]).dropped, 0, type);
  }
  assert.equal(load([{ type: 'bjt', pins: ['a1', 'a2', 'a4'] }]).dropped, 1);
});
test('ทรานซิสเตอร์: อัตราขยาย อิ่มตัว และ PNP', () => {
  // E B C = f10 f11 f12
  const act = run([PS(10), W('T-6', 'j10'), R(1e6, 'T+7', 'j11'), R(1000, 'T+8', 'j12'), B('2N3904')]).r('Q1');
  assert.equal(act.state, 'ACT');
  near(act.i / act.ib, 200, 1);
  const sat = run([PS(5), W('T-6', 'j10'), R(10000, 'T+7', 'j11'), R(1000, 'T+8', 'j12'), B('2N3904')]).r('Q1');
  assert.equal(sat.state, 'SAT');
  assert.ok(sat.v < 0.25 && sat.v > 0);
  const pnp = run([PS(5), W('T+6', 'j10'), R(10000, 'T-7', 'j11'), R(1000, 'T-8', 'j12'), B('2N3906')]).r('Q1');
  assert.equal(pnp.state, 'SAT');
  near(-pnp.i, 0.0049, 1e-4);
});
test('7805: คงที่ 5 V, ไฟเข้าต่ำ, และชนลิมิต', () => {
  const u = (v, ohm) => run([PS(v, 5000), { type: 'reg', pins: ['f10', 'f11', 'f12'], props: { model: '7805' } }, W('T+7', 'j10'), W('T-7', 'j11'), R(ohm, 'j12', 'T-12')]).r('U1');
  const a = u(9, 100);
  near(a.v, 5, 0.01); near(a.i, 0.05, 1e-3); near(a.w, 0.2 + 9 * 0.0045, 0.01);
  const b = u(5, 100);
  assert.equal(b.state, 'DROP'); near(b.v, 3.3, 0.01);
  assert.equal(u(9, 1).state, 'LIM');
});
const amp = { type: 'opamp', pins: ['e10', 'e11', 'e12', 'e13', 'f13', 'f12', 'f11', 'f10'], props: { model: 'LM358' } };
const power = [PS(12), W('T+6', 'j10'), W('B-8', 'a13'), W('T-50', 'B-50')];
test('op-amp: ขยาย 3 เท่า และเปรียบเทียบแบบ Schmitt ไม่ค้างกลาง', () => {
  // IN+ ได้ 12 × 1k/12k = 1 V
  const div = [W('T+12', 'j20'), R(11000, 'h20', 'h25'), W('j25', 'd12'), R(1000, 'c12', 'B-10')];
  const c = run([...power, amp, ...div, R(2000, 'd10', 'd16'), W('c16', 'c11'), R(1000, 'b11', 'B-5')]);
  near(c.r('U1').v, 3, 0.01);
  // ใช้ op-amp คู่แค่ตัวเดียว ร่วมกับ 7805 และทรานซิสเตอร์ที่ลอยอยู่ เคยคำนวณไม่สำเร็จ
  const mixed = run([...power, amp, ...div, R(2000, 'd10', 'd16'), W('c16', 'c11'), R(1000, 'b11', 'B-5'), { type: 'reg', pins: ['f30', 'f31', 'f32'] }, W('T+26', 'j30'), W('j31', 'T-27'), R(330, 'h32', 'h37'), W('j37', 'T-33'), B('2N3906', 'c40')]);
  near(mixed.r('U1').v, 3, 0.01);
  near(mixed.r('U2').v, 5, 0.01);
  // ป้อนกลับบวก: OUT ไป IN+ ต้องไปสุดฝั่งใดฝั่งหนึ่ง
  const s = run([...power, amp, ...div, R(1000, 'd10', 'd16'), W('c16', 'b12'), R(10000, 'd11', 'B-14')]).r('U1');
  assert.notEqual(s.state, 'LIN');
});

// ---------- เวลา ----------
const runFor = (parts, time, n) => { const c = load(parts); assert.equal(c.dropped, 0); const sim = buildSim(c.geo, c.parts, null); for (let i = 0; i < n; i++) assert.ok(sim.step(time / n)); return { ...c, sim, r: (x) => sim.parts.get(c.parts.find((p) => p.name === x).id) }; };
test('RC ชาร์จตาม 1 − e^(−t/RC) และแก้วงจรแล้วประจุยังอยู่', () => {
  const parts = [PS(5), R(10000, 'T+2', 'j5'), { type: 'ecap', pins: ['h5', 'h8'], props: { farad: 1e-4 } }, W('j8', 'T-6')];
  const c = runFor(parts, 1, 1000);
  near(c.r('C1').v, 5 * (1 - Math.exp(-1)), 0.003);
  const again = buildSim(c.geo, c.parts, c.sim);
  again.step(0.001);
  near(again.parts.get(c.parts[2].id).v, c.r('C1').v, 0.01);
  near(run(parts).r('C1').v, 5, 0.001);
});
test('RL และวงจรสั่น LC: เวลาคงตัว ความถี่ และแอมพลิจูดถูก', () => {
  const rl = runFor([PS(5), R(100, 'T+2', 'j5'), { type: 'coil', pins: ['h5', 'h10'], props: { henry: 0.1 } }, W('j10', 'T-6')], 1e-3, 500);
  near(rl.r('L1').i, (5 / 100.1) * (1 - Math.exp(-1.001)), 1e-4);
  // RLC อนุกรม R=60 (รวม 50 Ω ในเครื่องกำเนิดสัญญาณ) L=10mH C=1µF เทียบผลเฉลยตรง
  const L = 0.01, C = 1e-6, Rt = 60.11, a = Rt / 2 / L, w = Math.sqrt(1 / L / C - a * a), t = 1.3e-3;
  const x = runFor([{ type: 'gen', pins: ['T+1', 'T-1'], props: { freq: 1, amp: 0, offset: 5 } }, R(10, 'T+2', 'j5'), { type: 'coil', pins: ['h5', 'h10'], props: { henry: L } }, { type: 'cap', pins: ['g10', 'g13'], props: { farad: C } }, W('j13', 'T-10')], t, 6000);
  near(x.r('C1').v, 5 * (1 - Math.exp(-a * t) * (Math.cos(w * t) + (a / w) * Math.sin(w * t))), 0.06);
});
test('ความเร็วเวลาอัตโนมัติทำให้สัญญาณดูทัน', () => {
  const g = (freq) => [{ type: 'gen', props: { freq } }];
  assert.equal(slowFactor(g(50), 'auto'), 100);
  assert.equal(slowFactor(g(1000), 'auto'), 1000);
  assert.equal(slowFactor(g(1000), 1), 1000);
  assert.equal(slowFactor([], 'auto'), 1);
});
test('สุ่มรวมทุกอุปกรณ์: ไฟตรง 1500 วงจร และเดินเวลา 150 วงจร', () => {
  let seed = 11, fail = [], worst = 0;
  const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * n); };
  const kinds = Object.keys(PARTS).filter((k) => k !== 'supply'), geo = makeBoard({ size: 'full', split: false });
  const kcl = (c, sim) => { const sum = {}; for (const p of c.parts) sim.parts.get(p.id).pins.forEach((i, k) => { const s = c.geo.holes.get(p.pins[k]).strip; sum[s] = (sum[s] || 0) + i; }); return Math.max(...Object.values(sum).map(Math.abs)); };
  for (let t = 0; t < 1650; t++) {
    const parts = [PS(1 + rnd(24), 50 + rnd(1500), ['j1', 'j2'])];
    for (let k = 0; k < 4 + rnd(10); k++) {
      const type = kinds[rnd(kinds.length)], h = 'abcdefghi'[rnd(9)] + (1 + rnd(9));
      const pins = PARTS[type].footprint ? footprintPins(geo, type, h) : [h, 'abcdefghi'[rnd(9)] + (1 + rnd(9))];
      const m = PARTS[type].fields.find((f) => f.key === 'model');
      if (pins) parts.push({ type, pins, props: { ohm: 10 ** (2 + rnd(4)), on: !!rnd(2), pos: rnd(101), model: m && m.options[rnd(m.options.length)][0], freq: 50, amp: 5 } });
    }
    const c = load(parts), live = t >= 1500;
    const sim = live ? buildSim(c.geo, c.parts, null) : simulate(c.geo, c.parts);
    if (live) for (let i = 0; i < 60 && sim.ok; i++) sim.step(1e-3 / 3);
    if (!sim.ok) { fail.push(`${live ? 'เวลา' : 'นิ่ง'}: ${c.parts.map((p) => p.type + ':' + p.pins.join('-')).join(' ')}`); continue; }
    worst = Math.max(worst, kcl(c, sim));
  }
  // วงจรสุ่มมีแบบที่ต่อผิดจนไร้ความหมาย ยอมให้ไม่สำเร็จได้ไม่เกิน 1 ใน 500 และซิมต้องบอกผู้ใช้ตรงๆ
  assert.ok(fail.length <= 3, `คำนวณไม่สำเร็จ ${fail.length} วงจร เช่น ${fail.slice(0, 3).join(' | ')}`);
  assert.ok(worst < 1e-3, `กระแสไม่สมดุล ${worst} A`);
});

test('ผังวงจร: ตรงกับแผ่น และเส้นต่างจุดต่อไม่แตะกัน (400 วงจรสุ่ม)', () => {
  let seed = 5;
  const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * n); };
  const kinds = Object.keys(PARTS), geo = makeBoard({ size: 'full', split: false });
  const lists = EXAMPLES.map((x) => x.data.parts);
  for (let t = 0; t < 400; t++) {
    const parts = [];
    for (let k = 0; k < 1 + rnd(14); k++) {
      const type = kinds[rnd(kinds.length)], h = 'abcdefghi'[rnd(9)] + (1 + rnd(12));
      const pins = PARTS[type].footprint ? footprintPins(geo, type, h) : [h, 'abcdefghi'[rnd(9)] + (1 + rnd(12))];
      if (pins) parts.push({ type, pins });
    }
    lists.push(parts);
  }
  for (const list of lists) {
    const c = load(list), s = layoutSchem(c.geo, c.parts), real = c.parts.filter((p) => !PARTS[p.type].conductor);
    // ทุกชิ้นอยู่ในผัง และสองขาอยู่เส้นเดียวกันก็ต่อเมื่อต่อถึงกันบนแผ่น (ไม่นับหน้าสัมผัสสวิตช์)
    assert.deepEqual(new Set(s.items.map((i) => i.p.id)), new Set(real.map((p) => p.id)));
    const nets = makeNets(c.geo, c.parts.map((p) => (p.type === 'slide' ? { ...p, type: 'pot', props: {} } : p.type === 'button' ? { ...p, props: { on: false } } : p)));
    const ports = s.items.flatMap((i) => i.ports);
    for (const a of ports) for (const b of ports) if (a !== b) {
      if (a.net && b.net) assert.equal(a.net === b.net, nets.of(a.hole) === nets.of(b.hole));
      else assert.notEqual(nets.of(a.hole), nets.of(b.hole));
    }
    const segs = [...s.rows.map((r) => [r.net, r.conns[0].x, r.y, r.conns.at(-1).x, r.y]),
      ...ports.flatMap((q, n) => q.pts.slice(1).map((e, k) => [q.net || 'open' + n, ...q.pts[k], ...e]))].map(([n, x0, y0, x1, y1]) => [n, Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]);
    for (const [i, a] of segs.entries()) for (const b of segs.slice(i + 1)) if (a[0] !== b[0]) {
      const cross = a[1] <= b[3] && b[1] <= a[3] && a[2] <= b[4] && b[2] <= a[4];
      if (!cross) continue;
      // ตัดกันแบบกากบาทได้ แต่ห้ามปลายเส้นแตะหรือทับแนวเดียวกัน เพราะจะอ่านว่าต่อกัน
      const [h, v] = a[2] === a[4] ? [a, b] : [b, a];
      assert.ok(h[2] === h[4] && v[1] === v[3] && h[1] < v[1] && v[1] < h[3] && v[2] < h[2] && h[2] < v[4], `เส้น ${a} แตะ ${b}`);
    }
  }
});
