import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = ['board', 'parts', 'store'].map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('\n');
const { makeBoard, makeNets, checkCircuit, cleanCircuit, resistorBands, nearestE24, EXAMPLES } =
  new Function(src + ';return {makeBoard,makeNets,checkCircuit,cleanCircuit,resistorBands,nearestE24,EXAMPLES}')();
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
