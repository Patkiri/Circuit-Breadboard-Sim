// เดินเวลาให้วงจรที่มี C, L หรือเครื่องกำเนิดสัญญาณ และเก็บประวัติไว้วาดกราฟ
const WINDOW = 5;           // กราฟแสดงย้อนหลัง 5 วินาทีบนจอ
const STEPS = 20;           // คำนวณกี่ก้าวต่อ 1/60 วินาทีบนจอ
const SPEEDS = [['auto', 'อัตโนมัติ'], [0.1, 'เร็วขึ้น 10 เท่า'], [1, 'เท่าจริง'], [10, 'ช้าลง 10 เท่า'], [100, 'ช้าลง 100 เท่า'], [1e3, 'ช้าลง 1,000 เท่า'], [1e4, 'ช้าลง 10,000 เท่า'], [1e5, 'ช้าลง 100,000 เท่า'], [1e6, 'ช้าลง 1,000,000 เท่า']];
const live = { paused: false, hist: new Map(), times: [], debt: 0 };

// สัญญาณเร็วเกิน 5 รอบต่อวินาทีบนจอจะดูไม่ออก จึงช้าลงให้เองเมื่อจำเป็น
function slowFactor(parts, speed) {
  const f = Math.max(0, ...parts.filter((p) => p.type === 'gen').map((p) => p.props.freq));
  const p10 = (x) => 10 ** Math.ceil(Math.log10(x) - 1e-9);
  if (speed === 'auto') return f ? p10(f) : 1;
  return f / speed > 5 ? p10(f / 5) : speed;
}
const stepSize = () => 1 / 60 / STEPS / slowFactor(store.parts, store.prefs.speed);
const plotted = () => store.parts.filter((p) => p.type === 'meter' || p.type === 'gen' || p.plot);
const plotUnit = (p) => (p.type === 'meter' && p.props.mode[0] === 'A' ? 'A' : 'V');

function record() {
  live.times.push(store.sim.t);
  for (const p of plotted()) {
    if (!live.hist.has(p.id)) live.hist.set(p.id, new Array(live.times.length - 1).fill(NaN));
    const r = store.sim.parts.get(p.id);
    live.hist.get(p.id).push(plotUnit(p) === 'A' ? r.i : r.v);
  }
  const max = (WINDOW * 60 * STEPS) / 4;
  const cut = live.times.length - max;
  for (const [k, h] of live.hist) {
    if (!plotted().some((p) => p.id === k)) live.hist.delete(k);
    else while (h.length < live.times.length) h.push(NaN);
  }
  if (cut > 200) { live.times.splice(0, cut); for (const h of live.hist.values()) h.splice(0, cut); }
}
function clearLive() { live.hist.clear(); live.times.length = 0; live.debt = 0; }
function restartLive() { store.sim = null; clearLive(); store.solve(); }

// เดินเวลาตามเวลาจริงที่ผ่านไป ms มิลลิวินาที คืน true ถ้ามีอะไรเปลี่ยน
function advance(ms) {
  if (!store.sim || !store.sim.dynamic || !store.sim.ok || live.paused) return false;
  live.debt += (Math.min(ms, 50) / 1000) * 60 * STEPS;
  const h = stepSize(), n = Math.floor(live.debt);
  live.debt -= n;
  for (let i = 1; i <= n; i++) {
    const keep = i % 4 === 0 || i === n;
    if (!store.sim.step(h, !keep)) return true;
    if (i % 4 === 0) record();
  }
  return n > 0;
}
// ค่าที่มิเตอร์แสดง: เฉลี่ยหรือ RMS ในช่วงจำนวนรอบเต็มของสัญญาณ
function readMeter(p) {
  const r = store.result(p.id);
  if (!r) return undefined;
  const ac = !!p.props.mode[1], now = p.props.mode[0] === 'A' ? r.i : r.v, h = live.hist.get(p.id);
  if (!store.sim.dynamic || !h) return { ...r, read: ac ? 0 : now };
  const f = store.parts.filter((q) => q.type === 'gen').map((q) => q.props.freq), t = live.times, end = t.at(-1);
  if (!f.length) return { ...r, read: ac ? 0 : now };
  const period = 1 / Math.min(...f), span = period * Math.max(1, Math.floor((end - t[0]) / period / 2));
  let s = 0, s2 = 0, n = 0;
  for (let i = t.length - 1; i >= 0 && t[i] > end - span; i--) if (!Number.isNaN(h[i])) { s += h[i]; s2 += h[i] * h[i]; n++; }
  if (!n) return { ...r, read: now };
  const mean = s / n;
  return { ...r, read: ac ? Math.sqrt(Math.max(0, s2 / n - mean * mean)) : mean };
}
