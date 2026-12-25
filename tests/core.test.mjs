import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = ['board', 'parts', 'sim', 'guide', 'store'].map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');
const { makeBoard, makeNets, checkCircuit, cleanCircuit, resistorBands, nearestE24, EXAMPLES, simulate, checkRatings, makeGuide } =
  new Function(src + ';return {makeBoard,makeNets,checkCircuit,cleanCircuit,resistorBands,nearestE24,EXAMPLES,simulate,checkRatings,makeGuide}')();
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
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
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
