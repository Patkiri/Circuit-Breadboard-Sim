// ตัวคำนวณวงจรไฟตรง (DC): หาแรงดันทุกจุดด้วยวิธี nodal analysis
// อุปกรณ์ไม่เชิงเส้น (ไดโอด ซีเนอร์ LED) ใช้ Newton-Raphson วนจนค่านิ่ง
const VT = 0.02585;       // แรงดันความร้อนที่ประมาณ 27 °C
const G_WIRE = 100;       // สาย 10 mΩ ให้คำนวณกระแสในสายแต่ละเส้นได้
const G_SUPPLY = 100;     // ความต้านทานภายในแหล่งจ่าย 10 mΩ
const G_LEAK = 1e-9;      // กระแสรั่วเล็กน้อย กันจุดที่ไม่มีทางไป

// ค่าประมาณแบบทั่วไป (typical) ของจริงแต่ละตัวต่างกันได้
const rectifier = { is: 14.11e-9, n: 1.984, rs: 0.034 };
const ledModel = (vf) => ({ n: 2, rs: 5, is: 0.01 / Math.exp((vf - 0.05) / (2 * VT)) });
const LED_MODEL = { red: ledModel(1.9), yellow: ledModel(2.0), green: ledModel(2.1), blue: ledModel(3.0), white: ledModel(3.0) };
// [แรงดันพิกัด, กระแสทดสอบ IZT จาก datasheet, ความชันช่วงเข่า]
const ZENER_MODEL = {
  '1N4728A': [3.3, 0.076, 0.25], '1N4730A': [3.9, 0.064, 0.2], '1N4732A': [4.7, 0.053, 0.15], '1N4733A': [5.1, 0.049, 0.11],
  '1N4734A': [5.6, 0.045, 0.06], '1N4735A': [6.2, 0.041, 0.04], '1N4739A': [9.1, 0.028, 0.04], '1N4742A': [12, 0.021, 0.05],
};
function junctionOf(p) {
  if (p.type === 'led') return LED_MODEL[p.props.color];
  if (p.type === 'diode') return rectifier;
  if (p.type === 'zener') {
    const [vz, izt, s] = ZENER_MODEL[p.props.model];
    return { ...rectifier, rs: 1.5, bv: vz - izt * 1.5, ibv: izt, s };
  }
  return null;
}

function junctionCurrent(m, v) {
  const nvt = m.n * VT, e = Math.exp(Math.min(v / nvt, 200));
  let i = m.is * (e - 1) + G_LEAK * v, g = (m.is * e) / nvt + G_LEAK;
  if (m.bv) {
    const r = m.ibv * Math.exp(Math.min((-v - m.bv) / m.s, 200));
    i -= r;
    g += r / m.s;
  }
  return [i, g];
}
// จำกัดก้าวของแรงดันคร่อมรอยต่อ ไม่ให้ exponential พุ่ง (วิธีเดียวกับ SPICE)
function limitStep(vNew, vOld, nvt, is) {
  const crit = nvt * Math.log(nvt / (Math.SQRT2 * is));
  if (vNew <= crit || Math.abs(vNew - vOld) <= 2 * nvt) return vNew;
  if (vOld <= 0) return nvt * Math.log(Math.max(vNew / nvt, 1.0001));
  const a = 1 + (vNew - vOld) / nvt;
  return a > 0 ? vOld + nvt * Math.log(a) : crit;
}

function solveLinear(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (!(Math.abs(A[p][c]) > 1e-18)) return null;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    for (let k = r + 1; k < n; k++) b[r] -= A[r][k] * b[k];
    b[r] /= A[r][r];
  }
  return b;
}

// คืนค่า { ok, volt(holeId), parts: Map(id -> { v, i, state }) }
// v = แรงดันขาแรกเทียบขาสอง, i = กระแสเข้าขาแรกออกขาสอง (แหล่งจ่าย: กระแสที่จ่ายออกจากขั้ว +)
function simulate(board, parts) {
  const node = new Map(), link = [];
  const id = (k) => { if (!node.has(k)) { node.set(k, link.length); link.push(link.length); } return node.get(k); };
  const root = (n) => { while (link[n] !== n) n = link[n]; return n; };
  const supplies = [], diodes = [], linear = [];
  for (const p of parts) {
    const [a, b] = p.pins.map((h) => id(board.holes.get(h).strip));
    link[root(a)] = root(b);
    const m = junctionOf(p);
    if (m) {
      const mid = id('in:' + p.id);
      link[root(mid)] = root(b);
      diodes.push({ p, a, b, mid, m, v: 0 });
      linear.push({ a: mid, b, g: 1 / m.rs });
    } else if (p.type === 'supply') supplies.push({ p, a, b, state: 'CV' });
    else {
      const g = p.type === 'wire' ? G_WIRE : p.type === 'resistor' ? 1 / p.props.ohm : p.props.mode === 'A' ? 10 : 1e-7;
      linear.push({ p, a, b, g });
    }
  }
  // วงจรแต่ละก้อนที่ไม่ต่อถึงกันต้องมีจุดอ้างอิง 0 V ของตัวเอง ใช้ขั้ว − ของแหล่งจ่ายก่อน
  const ground = new Map();
  for (const s of supplies) if (!ground.has(root(s.b))) ground.set(root(s.b), s.b);
  for (let n = 0; n < link.length; n++) if (!ground.has(root(n))) ground.set(root(n), n);
  const grounded = new Set(ground.values());
  const N = link.length, idx = [];
  let size = 0;
  for (let n = 0; n < N; n++) idx[n] = grounded.has(n) ? -1 : size++;

  let V = new Array(N).fill(0);
  const newton = (scale) => {
    for (let it = 0; it < 300; it++) {
      const A = Array.from({ length: size }, () => new Float64Array(size)), B = new Float64Array(size);
      const gg = (a, b, g) => {
        const i = idx[a], j = idx[b];
        if (i >= 0) A[i][i] += g;
        if (j >= 0) A[j][j] += g;
        if (i >= 0 && j >= 0) { A[i][j] -= g; A[j][i] -= g; }
      };
      const src = (a, b, i) => { if (idx[a] >= 0) B[idx[a]] += i; if (idx[b] >= 0) B[idx[b]] -= i; };
      for (const e of linear) gg(e.a, e.b, e.g);
      for (const s of supplies) {
        gg(s.a, s.b, G_LEAK);
        if (s.state === 'CV') { gg(s.a, s.b, G_SUPPLY); src(s.a, s.b, G_SUPPLY * s.p.props.volt * scale); }
        else if (s.state === 'CC') src(s.a, s.b, (s.p.props.limit / 1000) * scale);
      }
      for (const d of diodes) {
        const [i, g] = junctionCurrent(d.m, d.v);
        gg(d.a, d.mid, g);
        src(d.a, d.mid, g * d.v - i);
      }
      const x = solveLinear(A, B);
      if (!x || x.some((q) => !Number.isFinite(q))) return false;
      const next = V.map((_, n) => (idx[n] < 0 ? 0 : x[idx[n]]));
      // จุดที่แทบไม่มีกระแสมีเศษปัดทศนิยมราว 0.1 mV จึงตัดสินว่านิ่งจากกระแสของไดโอดเป็นหลัก
      let done = next.every((q, n) => Math.abs(q - V[n]) < 1e-3);
      V = next;
      for (const d of diodes) {
        const want = V[d.a] - V[d.mid];
        let v = limitStep(want, d.v, d.m.n * VT, d.m.is);
        if (d.m.bv && want < 0) v = -d.m.bv - limitStep(-want - d.m.bv, -d.v - d.m.bv, d.m.s, d.m.ibv);
        const i0 = junctionCurrent(d.m, d.v)[0], i1 = junctionCurrent(d.m, v)[0];
        if (Math.abs(v - want) > 1e-9 || Math.abs(v - d.v) > 1e-3 || Math.abs(i1 - i0) > 1e-10 + 1e-7 * Math.abs(i1)) done = false;
        d.v = v;
      }
      if (done) return true;
    }
    return false;
  };
  const supplyI = (s) => (s.state === 'CV' ? G_SUPPLY * (s.p.props.volt - V[s.a] + V[s.b]) : s.state === 'CC' ? s.p.props.limit / 1000 : 0);

  // แหล่งจ่ายมีสามสภาพ: CV คุมแรงดัน, CC ชนลิมิตกระแส, OFF มีไฟแรงกว่าดันกลับ
  let ok = false;
  for (let k = 0; k < 40 + supplies.length * 10; k++) {
    if (!newton(1)) {
      // เริ่มจากไฟน้อยแล้วค่อยเพิ่ม ช่วยวงจรที่ลู่เข้ายาก
      V.fill(0);
      diodes.forEach((d) => { d.v = 0; });
      let good = true;
      for (let q = 1; q <= 20 && good; q++) good = newton(q / 20);
      if (!good) break;
    }
    const bad = supplies.find((s) => {
      const i = supplyI(s), v = V[s.a] - V[s.b], set = s.p.props.volt;
      const next = s.state === 'CV' ? (i > s.p.props.limit / 1000 + 1e-7 ? 'CC' : i < -1e-6 ? 'OFF' : 'CV')
        : s.state === 'CC' ? (v > set + 1e-6 ? 'CV' : 'CC') : v < set - 1e-6 ? 'CV' : 'OFF';
      if (next === s.state) return false;
      s.state = next;
      return true;
    });
    if (!bad) { ok = true; break; }
  }

  const out = new Map();
  const put = (p, a, b, i, state) => out.set(p.id, { v: V[a] - V[b], i, state });
  for (const e of linear) if (e.p) put(e.p, e.a, e.b, e.g * (V[e.a] - V[e.b]));
  for (const d of diodes) put(d.p, d.a, d.b, (V[d.mid] - V[d.b]) / d.m.rs);
  for (const s of supplies) put(s.p, s.a, s.b, supplyI(s), s.state);
  const main = supplies.length ? root(supplies[0].b) : -1;
  return {
    ok, parts: out,
    // แรงดันเทียบขั้ว − ของแหล่งจ่ายตัวแรก หรือ null ถ้ารูนั้นไม่ได้อยู่ในวงจรเดียวกัน
    volt(hole) {
      const n = node.get(board.holes.get(hole).strip);
      return ok && n !== undefined && root(n) === main ? V[n] : null;
    },
  };
}

const trim = (n) => String(Number(n.toPrecision(3)));
function fmtUnit(x, unit) {
  const a = Math.abs(x);
  if (a < 5e-7) return `0 ${unit}`;
  if (a >= 0.9995) return `${Number(x.toFixed(a >= 10 ? 2 : 3))} ${unit}`;
  return a >= 9.995e-4 ? `${trim(x * 1e3)} m${unit}` : `${trim(x * 1e6)} µ${unit}`;
}

// เตือนจากผลคำนวณ: เกินพิกัดของอุปกรณ์
function checkRatings(parts, sim) {
  const out = [], add = (level, p, text, why) => out.push({ level, text: `${p.name} ${text}`, why, id: p.id });
  if (!sim.ok) return [{ level: 'error', text: 'คำนวณวงจรนี้ไม่สำเร็จ', why: 'ตัวเลขถูกซ่อนไว้เพราะเชื่อไม่ได้ ลองกดย้อนกลับ แล้วส่งวงจรนี้เป็นข้อความให้ Claude ดู', id: null }];
  for (const p of parts) {
    const r = sim.parts.get(p.id), w = Math.abs(r.v * r.i);
    if (p.type === 'supply' && r.state === 'CC') add('warn', p, 'ชนลิมิตกระแส (CC)', `วงจรอยากได้มากกว่า ${p.props.limit} mA เครื่องจึงลดแรงดันเหลือ ${fmtUnit(r.v, 'V')} ตรวจว่าต่อผิดหรือไม่ก่อนเพิ่มลิมิต`);
    if (p.type === 'supply' && r.state === 'OFF') add('warn', p, 'ถูกดันกลับ', 'มีแหล่งจ่ายอื่นที่แรงดันสูงกว่าต่ออยู่ที่จุดเดียวกัน ตัวนี้จึงไม่จ่ายไฟ');
    if (p.type === 'resistor' && w > p.props.watt) add('error', p, 'ร้อนเกินพิกัด', `กินไฟ ${fmtUnit(w, 'W')} แต่รับได้ ${p.props.watt} W ของจริงจะไหม้ ใช้ค่ามากขึ้นหรือตัวที่ทนวัตต์สูงขึ้น`);
    if (p.type === 'led' && r.i > 0.02) add(r.i > 0.03 ? 'error' : 'warn', p, 'กระแสสูงเกินไป', `ได้ ${fmtUnit(r.i, 'A')} ปกติไม่ควรเกิน 20 mA เพิ่มค่าตัวต้านทาน`);
    if (p.type === 'led' && r.v < -5) add('error', p, 'โดนไฟกลับขั้วแรงเกิน', `รับอยู่ ${fmtUnit(-r.v, 'V')} LED ทั่วไปทนได้ราว 5 V`);
    if (p.type === 'diode' && r.i > 1) add('error', p, 'กระแสเกิน 1 A', `ได้ ${fmtUnit(r.i, 'A')} เกินพิกัดของ 1N400x`);
    if (p.type === 'zener' && w > 1) add('error', p, 'ร้อนเกินพิกัด', `กินไฟ ${fmtUnit(w, 'W')} แต่ 1N47xx รับได้ 1 W เพิ่มค่าตัวต้านทานอนุกรม`);
    if (p.type === 'meter' && p.props.mode === 'A' && Math.abs(r.i) > 10) add('error', p, 'กระแสเกินฟิวส์', 'มิเตอร์จริงฟิวส์จะขาด โหมดวัดกระแสต้องแทรกอนุกรมในวงจร ห้ามคร่อมแหล่งจ่าย');
  }
  return out;
}
