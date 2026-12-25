// ตัวคำนวณวงจร: หาแรงดันทุกจุดด้วยวิธี nodal analysis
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

const isSource = (p) => p.type === 'supply' || p.type === 'gen';
const isDynamic = (parts) => parts.some((p) => PARTS[p.type].dynamic);
// ทรานซิสเตอร์: [ชนิด (1 = NPN, -1 = PNP), Is, อัตราขยาย, อัตราขยายย้อน, กระแสสูงสุด A, กำลังสูงสุด W]
const BJT_MODEL = {
  '2N3904': [1, 6.7e-15, 200, 0.74, 0.2, 0.625], '2N3906': [-1, 1.4e-15, 180, 4.98, 0.2, 0.625],
  'BC547B': [1, 1.8e-14, 290, 6, 0.1, 0.5], 'BC557B': [-1, 1.8e-14, 290, 6, 0.1, 0.5], 'PN2222A': [1, 1.4e-14, 200, 3, 0.6, 0.625],
};
// op-amp: [out, in−, in+] ของแต่ละตัวในชิป, ขา V−, ขา V+, ระยะที่ขาออกขึ้นไม่ถึงไฟบวก, ลงไม่ถึงไฟลบ
const OPAMP_MODEL = {
  LM358: { units: [[0, 1, 2], [6, 5, 4]], vn: 3, vp: 7, hi: 1.5, lo: 0.02 },
  LM741: { units: [[5, 1, 2]], vn: 3, vp: 6, hi: 1, lo: 1 },
};
const OPAMP_GAIN = 1e5, G_OPAMP = 1 / 50, G_REG = 20, REG_DROP = 1.7, REG_LIMIT = 1.5, G_REG_IQ = 1 / 2000; // ตัว 78xx กินไฟเองราว 4–6 mA
const waveAt = (p, t) => {
  const x = (t * p.freq) % 1;
  const w = p.wave === 'square' ? (x < 0.5 ? 1 : -1) : p.wave === 'tri' ? (x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4) : Math.sin(2 * Math.PI * x);
  return p.offset + p.amp * w;
};

// ประกอบวงจรเป็นสมการ แล้วใช้ได้สองแบบ: dc() หาค่านิ่ง หรือ step(h) เดินเวลาไป h วินาที
// parts: Map(id -> { v, i, state, pins }) v = แรงดันขาแรกเทียบขาสอง, i = กระแสเข้าขาแรก (แหล่งจ่าย: กระแสที่จ่ายออก)
// pins = กระแสที่ไหลเข้าแต่ละขา ใช้ตรวจว่ากระแสเข้าออกเท่ากัน
function buildSim(board, parts, prev) {
  const node = new Map(), link = [];
  const id = (k) => { if (!node.has(k)) { node.set(k, link.length); link.push(link.length); } return node.get(k); };
  const root = (n) => { while (link[n] !== n) n = link[n]; return n; };
  const join = (a, b) => { link[root(a)] = root(b); };
  const old = (p) => (prev && prev.mem.get(p.id)) || {};
  const linear = [], diodes = [], bjts = [], supplies = [], gens = [], regs = [], amps = [], caps = [], coils = [], switches = [];
  for (const p of parts) {
    const n = p.pins.map((h) => id(board.holes.get(h).strip)), [a, b] = n, o = old(p), m = junctionOf(p), q = p.props;
    n.forEach((x) => join(x, a));
    if (m) {
      const mid = id('in:' + p.id);
      join(mid, b);
      diodes.push({ p, a, b, mid, m, v: o.v || 0 });
      linear.push({ a: mid, b, g: 1 / m.rs });
    } else if (p.type === 'supply') supplies.push({ p, a, b, state: o.state || 'CV' });
    else if (p.type === 'gen') gens.push({ p, a, b });
    else if (p.type === 'cap' || p.type === 'ecap') caps.push({ p, a, b, c: q.farad, x1: o.x1 || 0, x2: 0, fresh: true });
    else if (p.type === 'coil') coils.push({ p, a, b, l: q.henry, r: 0.1, x1: o.x1 || 0, x2: 0, fresh: true });
    else if (p.type === 'pot') {
      const f = q.pos / 100;
      linear.push({ a, b, g: 1 / Math.max(1, q.ohm * f), pot: p, k: 0 }, { a: b, b: n[2], g: 1 / Math.max(1, q.ohm * (1 - f)), pot: p, k: 1 });
    } else if (PARTS[p.type].links) {
      const s = { p, n, ways: PARTS[p.type].links(q).map(([x, y]) => ({ a: n[x], b: n[y], x, y, g: G_WIRE, fixed: p.type === 'button' && y !== 1 })) };
      switches.push(s);
      linear.push(...s.ways);
    } else if (p.type === 'bjt') {
      const [sign, is, bf, br] = BJT_MODEL[q.model], pin = (x) => n[PARTS.bjt.pinsFor(q).findIndex((t) => t[0] === x)];
      const base = id('in:' + p.id);
      join(base, a);
      linear.push({ a: pin('B'), b: base, g: 0.1 });
      bjts.push({ p, n, c: pin('C'), b: base, b0: pin('B'), e: pin('E'), sign, is, bf, br, vbe: o.vbe || 0, vbc: o.vbc || 0 });
    } else if (p.type === 'reg') regs.push({ p, i: a, g: b, o: n[2], set: PARTS.reg.volts[q.model], state: o.state || 'OFF' });
    else if (p.type === 'opamp') {
      const k = OPAMP_MODEL[q.model];
      k.units.forEach((u, j) => amps.push({ p, k, j, n, o: n[u[0]], im: n[u[1]], ip: n[u[2]], vn: n[k.vn], vp: n[k.vp], state: (o.states && o.states[j] !== 'BAD' && o.states[j]) || 'LO', source: true, tried: 0 }));
    } else linear.push({ p, a, b, g: p.type === 'wire' ? G_WIRE : p.type === 'resistor' ? 1 / q.ohm : q.mode[0] === 'A' ? 10 : 1e-7 });
  }
  // วงจรแต่ละก้อนที่ไม่ต่อถึงกันต้องมีจุดอ้างอิง 0 V ของตัวเอง ใช้ขั้ว − ของแหล่งจ่ายก่อน
  const ground = new Map(), sources = [...supplies, ...gens];
  for (const s of sources) if (!ground.has(root(s.b))) ground.set(root(s.b), s.b);
  for (let n = 0; n < link.length; n++) if (!ground.has(root(n))) ground.set(root(n), n);
  const grounded = new Set(ground.values()), N = link.length, idx = [];
  let size = 0;
  for (let n = 0; n < N; n++) idx[n] = grounded.has(n) ? -1 : size++;
  const main = sources.length ? root(sources[0].b) : -1;

  const sim = { ok: true, t: prev ? prev.t : 0, dynamic: isDynamic(parts), mem: new Map() };
  let V = new Array(N).fill(0);
  if (prev) for (const [k, n] of node) if (prev.nodes.has(k)) V[n] = prev.nodes.get(k);

  // ตัวเก็บประจุและตัวเหนี่ยวนำ: แปลงอนุพันธ์เป็นผลต่างย้อนหลัง (BDF2) ก้าวแรกหลังวงจรเปลี่ยนใช้ backward Euler
  const back = (e, h) => (e.fresh ? [1 / h, e.x1 / h] : [1.5 / h, (4 * e.x1 - e.x2) / (2 * h)]);

  // damp = ก้าวของแรงดันสูงสุดต่อรอบ ใช้เมื่อวิธีปกติแกว่งไม่ลงตัว
  function newton(scale, h, t, damp = Infinity) {
    for (let it = 0; it < (damp < Infinity ? 400 : 120); it++) {
      const A = Array.from({ length: size }, () => new Float64Array(size)), B = new Float64Array(size);
      const gg = (a, b, g) => {
        const i = idx[a], j = idx[b];
        if (i >= 0) A[i][i] += g;
        if (j >= 0) A[j][j] += g;
        if (i >= 0 && j >= 0) { A[i][j] -= g; A[j][i] -= g; }
      };
      const src = (a, b, i) => { if (idx[a] >= 0) B[idx[a]] += i; if (idx[b] >= 0) B[idx[b]] -= i; };
      // กระแสออกจากจุด n = ผลรวม coef × แรงดัน + k
      const row = (n, terms, k) => {
        const i = idx[n];
        if (i < 0) return;
        for (const [m, c] of terms) if (idx[m] >= 0) A[i][idx[m]] += c;
        B[i] -= k;
      };
      for (const e of linear) gg(e.a, e.b, e.g);
      for (const s of supplies) {
        gg(s.a, s.b, G_LEAK);
        if (s.state === 'CV') { gg(s.a, s.b, G_SUPPLY); src(s.a, s.b, G_SUPPLY * s.p.props.volt * scale); }
        else if (s.state === 'CC') src(s.a, s.b, (s.p.props.limit / 1000) * scale);
      }
      for (const s of gens) { gg(s.a, s.b, 0.02); src(s.a, s.b, 0.02 * scale * (h ? waveAt(s.p.props, t) : s.p.props.offset)); }
      for (const s of switches) for (let k = 1; k < s.n.length; k++) gg(s.n[0], s.n[k], G_LEAK);
      for (const c of caps) {
        gg(c.a, c.b, G_LEAK);
        if (h) { const [k, x] = back(c, h); gg(c.a, c.b, c.c * k); src(c.a, c.b, c.c * x); }
      }
      for (const c of coils) {
        const [k, x] = h ? back(c, h) : [0, 0], g = 1 / (c.r + c.l * k);
        gg(c.a, c.b, g + 1e-5);
        src(c.a, c.b, -g * c.l * x);
      }
      for (const d of diodes) {
        const [i, g] = junctionCurrent(d.m, d.v);
        gg(d.a, d.mid, g);
        src(d.a, d.mid, g * d.v - i);
      }
      for (const q of bjts) {
        const c = bjtCurrent(q, q.vbe, q.vbc), s = q.sign, gc = c.gr * (1 + 1 / q.br), gb = c.gr / q.br;
        gg(q.b, q.e, G_LEAK); gg(q.b, q.c, G_LEAK); gg(q.c, q.e, G_LEAK);
        const ic = [[q.b, c.gf - gc], [q.e, -c.gf], [q.c, gc]], ib = [[q.b, c.gf / q.bf + gb], [q.e, -c.gf / q.bf], [q.c, -gb]];
        const kc = s * (c.ic - c.gf * q.vbe + gc * q.vbc), kb = s * (c.ib - (c.gf / q.bf) * q.vbe - gb * q.vbc);
        row(q.c, ic, kc); row(q.b, ib, kb);
        row(q.e, [...ic, ...ib].map(([m, x]) => [m, -x]), -kc - kb);
      }
      for (const r of regs) {
        gg(r.o, r.g, 1e-7); gg(r.i, r.g, G_REG_IQ);
        if (r.state === 'REG') { row(r.o, [[r.o, G_REG], [r.g, -G_REG]], -G_REG * r.set * scale); row(r.i, [[r.o, -G_REG], [r.g, G_REG]], G_REG * r.set * scale); }
        else if (r.state === 'DROP') { gg(r.i, r.o, G_REG); src(r.o, r.i, -REG_DROP * G_REG * scale); }
        else if (r.state === 'LIM') src(r.o, r.i, REG_LIMIT * scale);
      }
      for (const u of amps) {
        if (!u.j) u.n.forEach((x) => gg(x, u.vn, G_LEAK));
        gg(u.o, u.vn, 1e-7);
        if (u.state === 'OFF' || u.state === 'BAD') continue;
        u.source = ampOut(u) >= 0;
        const G = G_OPAMP, [terms, k] = u.state === 'HI' ? [[[u.vp, 1]], -u.k.hi] : u.state === 'LO' ? [[[u.vn, 1]], u.k.lo]
          : [[[u.vn, 1], [u.ip, OPAMP_GAIN], [u.im, -OPAMP_GAIN]], 0];
        const out = [[u.o, G], ...terms.map(([m, c]) => [m, -G * c])];
        row(u.o, out, -G * k * scale);
        row(u.source ? u.vp : u.vn, out.map(([m, c]) => [m, -c]), G * k * scale);
      }
      const x = solveLinear(A, B);
      if (!x || x.some((q) => !Number.isFinite(q))) return false;
      const next = V.map((_, n) => {
        const q = idx[n] < 0 ? 0 : x[idx[n]];
        return Math.abs(q - V[n]) > damp ? V[n] + damp * Math.sign(q - V[n]) : q;
      });
      // จุดที่แทบไม่มีกระแสมีเศษปัดทศนิยมราว 0.1 mV จึงตัดสินว่านิ่งจากกระแสของรอยต่อเป็นหลัก
      let done = next.every((q, n) => Math.abs(q - V[n]) < 1e-3);
      V = next;
      const settle = (want, was, v, i0, i1) => { if (Math.abs(v - want) > 1e-9 || Math.abs(v - was) > 1e-3 || Math.abs(i1 - i0) > 1e-10 + 1e-7 * Math.abs(i1)) done = false; };
      for (const d of diodes) {
        const want = V[d.a] - V[d.mid];
        let v = limitStep(want, d.v, d.m.n * VT, d.m.is);
        if (d.m.bv && want < 0) v = -d.m.bv - limitStep(-want - d.m.bv, -d.v - d.m.bv, d.m.s, d.m.ibv);
        settle(want, d.v, v, junctionCurrent(d.m, d.v)[0], junctionCurrent(d.m, v)[0]);
        d.v = v;
      }
      for (const q of bjts) {
        const be = q.sign * (V[q.b] - V[q.e]), bc = q.sign * (V[q.b] - V[q.c]);
        const vbe = limitStep(be, q.vbe, VT, q.is), vbc = limitStep(bc, q.vbc, VT, q.is);
        const c0 = bjtCurrent(q, q.vbe, q.vbc), c1 = bjtCurrent(q, vbe, vbc);
        settle(be, q.vbe, vbe, c0.ic, c1.ic); settle(bc, q.vbc, vbc, c0.ib, c1.ib);
        q.vbe = vbe; q.vbc = vbc;
      }
      if (done) return true;
    }
    return false;
  }
  const supplyI = (s) => (s.state === 'CV' ? G_SUPPLY * (s.p.props.volt - V[s.a] + V[s.b]) : s.state === 'CC' ? s.p.props.limit / 1000 : 0);
  const regI = (r) => (r.state === 'REG' ? G_REG * (r.set - V[r.o] + V[r.g]) : r.state === 'DROP' ? G_REG * (V[r.i] - REG_DROP - V[r.o]) : r.state === 'LIM' ? REG_LIMIT : 0);
  // อ้างอิงจาก V− เพื่อให้ตัวที่ไม่ได้ใช้ (ขาเข้าลอย ผลต่าง = 0) นิ่งที่ฝั่งล่าง ไม่ค้างช่วงขยายซึ่งไวต่อเศษปัดทศนิยม
  const ampLin = (u) => OPAMP_GAIN * (V[u.ip] - V[u.im]);
  const ampOut = (u) => (u.state === 'OFF' || u.state === 'BAD' ? 0 : G_OPAMP * ((u.state === 'HI' ? V[u.vp] - u.k.hi : u.state === 'LO' ? V[u.vn] + u.k.lo : V[u.vn] + ampLin(u)) - V[u.o]));

  // อุปกรณ์ที่เปลี่ยนสภาพเป็นขั้น คืนสภาพถัดไป ถ้าเท่าเดิมแปลว่าสอดคล้องกับผลแล้ว
  // แหล่งจ่าย: CV คุมแรงดัน, CC ชนลิมิตกระแส, OFF มีไฟแรงกว่าดันกลับ
  const nextSupply = (s) => {
    const i = supplyI(s), v = V[s.a] - V[s.b], set = s.p.props.volt;
    if (s.state === 'CV') return i > s.p.props.limit / 1000 + 1e-7 ? 'CC' : i < -1e-6 ? 'OFF' : 'CV';
    if (s.state === 'CC') return v > set + 1e-6 ? 'CV' : 'CC';
    return v < set - 1e-6 ? 'CV' : 'OFF';
  };
  const nextReg = (r) => {
    const vin = V[r.i] - V[r.g] - REG_DROP, vo = V[r.o] - V[r.g], i = regI(r), on = vin < r.set ? 'DROP' : 'REG';
    if (vin <= 0) return 'OFF';
    if (r.state === 'OFF') return Math.min(vin, r.set) > vo + 1e-4 ? on : 'OFF';
    if (r.state === 'LIM') return vo > Math.min(vin, r.set) + 1e-4 ? on : 'LIM';
    if (i < -1e-6) return 'OFF';
    if (r.state === 'REG' && vin < r.set - 1e-4) return 'DROP';
    if (i > REG_LIMIT + 1e-6) return 'LIM';
    if (r.state === 'REG') return 'REG';
    return vo > r.set + 1e-4 ? 'REG' : 'DROP';
  };
  // op-amp ป้อนกลับบวก (comparator) มีจุดสมดุลปลอมตรงกลาง จึงลองสุดฝั่งตรงข้ามก่อน แล้วค่อยใช้ช่วงขยาย
  // BAD = ต่อจนไม่มีสภาพใดเป็นไปได้ เช่น ขาออกชนไฟเลี้ยง หรือไฟเลี้ยงอ่อนจนทรุด ถือว่าไม่ทำงาน
  const nextAmp = (u) => {
    if (u.state === 'BAD' || u.tried > 8) return 'BAD';
    const pw = V[u.vp] - V[u.vn];
    if (pw < 2.9) { if (pw >= 2.8 || u.state === 'OFF') return u.state; u.tried++; return 'OFF'; }
    if (u.state === 'OFF') return 'LO';
    const x = ampLin(u), hi = pw - u.k.hi, lo = u.k.lo;
    if (u.state === 'LIN') { if (x >= lo && x <= hi) return 'LIN'; u.tried++; return x > hi ? 'HI' : 'LO'; }
    if (u.state === 'LO' ? x <= lo : x >= hi) return u.state;
    return u.tried++ ? 'LIN' : u.state === 'LO' ? 'HI' : 'LO';
  };
  const machines = [...supplies.map((s) => [s, nextSupply]), ...regs.map((r) => [r, nextReg]), ...amps.map((u) => [u, nextAmp])];

  function settle(h, t) {
    amps.forEach((u) => { u.tried = 0; });
    for (let k = 0; k < 40 + machines.length * 12; k++) {
      if (!newton(1, h, t)) {
        // เริ่มจากไฟน้อยแล้วค่อยเพิ่ม ช่วยวงจรที่ลู่เข้ายาก
        V.fill(0);
        diodes.forEach((d) => { d.v = 0; });
        bjts.forEach((q) => { q.vbe = 0; q.vbc = 0; });
        for (let q = 1; q <= 20; q++) if (!newton(q / 20, h, t) && !newton(q / 20, h, t, 0.5) && !newton(q / 20, h, t, 0.05)) return false;
      }
      let moved = false;
      for (const [m, next] of machines) {
        const s = next(m);
        if (s !== m.state) { m.state = s; moved = true; break; }
      }
      if (!moved) return true;
    }
    return false;
  }

  function collect() {
    const out = new Map();
    const two = (p, a, b, i, more) => out.set(p.id, { v: V[a] - V[b], i, pins: [i, -i], ...more });
    for (const e of linear) if (e.p) two(e.p, e.a, e.b, e.g * (V[e.a] - V[e.b]));
    for (const d of diodes) two(d.p, d.a, d.b, (V[d.mid] - V[d.b]) / d.m.rs);
    for (const s of supplies) { const i = supplyI(s); two(s.p, s.a, s.b, i, { state: s.state, pins: [-i, i] }); }
    for (const s of gens) { const i = 0.02 * ((sim.live ? waveAt(s.p.props, sim.t) : s.p.props.offset) - V[s.a] + V[s.b]); two(s.p, s.a, s.b, i, { pins: [-i, i] }); }
    for (const c of caps) two(c.p, c.a, c.b, c.i || 0);
    for (const c of coils) two(c.p, c.a, c.b, c.i || 0);
    for (const s of switches) {
      const pins = s.n.map(() => 0);
      let i = 0;
      for (const w of s.ways) { const x = w.g * (V[w.a] - V[w.b]); pins[w.x] += x; pins[w.y] -= x; if (!w.fixed) i = x; }
      out.set(s.p.id, { v: V[s.n[0]] - V[s.n[1]], i, pins });
    }
    for (const e of linear) if (e.pot) {
      const i = e.g * (V[e.a] - V[e.b]), r = out.get(e.pot.id) || { v: 0, i: 0, w: 0, pins: [0, 0, 0] };
      r.v += V[e.a] - V[e.b]; r.w += i * (V[e.a] - V[e.b]); r.pins[e.k] += i; r.pins[e.k + 1] -= i;
      if (e.k === 0) r.i = i;
      out.set(e.pot.id, r);
    }
    for (const q of bjts) {
      const c = bjtCurrent(q, q.vbe, q.vbc), s = q.sign, ic = s * c.ic, ib = s * c.ib, v = V[q.c] - V[q.e];
      const state = c.ic < 1e-6 && c.ib < 1e-6 ? 'OFF' : q.vbc > 0.3 ? 'SAT' : 'ACT';
      out.set(q.p.id, { v, i: ic, ib, vbe: V[q.b0] - V[q.e], state, w: Math.abs(v * ic), pins: q.n.map((n, k) => ({ C: ic, B: ib, E: -ic - ib })[PARTS.bjt.pinsFor(q.p.props)[k][0]]) });
    }
    for (const r of regs) {
      const i = regI(r), iq = G_REG_IQ * (V[r.i] - V[r.g]), vin = V[r.i] - V[r.g], v = V[r.o] - V[r.g];
      out.set(r.p.id, { v, i, vin, state: r.state, w: Math.max(0, (vin - v) * i + vin * iq), pins: [i + iq, -iq, -i] });
    }
    for (const u of amps) {
      const r = out.get(u.p.id) || { pins: u.n.map(() => 0), units: [], states: [], w: 0 }, i = ampOut(u);
      r.units.push({ v: V[u.o] - V[u.vn], i, state: u.state, d: V[u.ip] - V[u.im] });
      r.states.push(u.state);
      r.pins[u.k.units[u.j][0]] -= i;
      r.pins[u.source ? u.k.vp : u.k.vn] += i;
      if (!u.j) { r.v = V[u.o] - V[u.vn]; r.i = i; r.state = u.state; }
      out.set(u.p.id, r);
    }
    sim.parts = out;
    sim.mem = new Map();
    for (const d of [...diodes, ...supplies, ...regs, ...caps, ...coils]) sim.mem.set(d.p.id, { v: d.v, state: d.state, x1: d.x1 });
    for (const q of bjts) sim.mem.set(q.p.id, { vbe: q.vbe, vbc: q.vbc });
    for (const [k, r] of out) if (r.states) sim.mem.set(k, { states: r.states });
    sim.nodes = new Map([...node].map(([k, n]) => [k, V[n]]));
  }
  sim.dc = () => { sim.ok = settle(0, 0); for (const c of coils) c.i = (V[c.a] - V[c.b]) / c.r; collect(); return sim; };
  sim.step = (h, quiet) => {
    sim.live = true;
    const t = sim.t + h;
    if (!settle(h, t)) { sim.ok = false; collect(); return false; }
    sim.t = t;
    for (const c of caps) { const [k, x] = back(c, h), v = V[c.a] - V[c.b]; c.i = c.c * (k * v - x); c.x2 = c.x1; c.x1 = v; c.fresh = false; }
    for (const c of coils) { const [k, x] = back(c, h), i = (V[c.a] - V[c.b] + c.l * x) / (c.r + c.l * k); c.i = i; c.x2 = c.x1; c.x1 = i; c.fresh = false; }
    if (!quiet) collect();
    return true;
  };
  // แรงดันเทียบขั้ว − ของแหล่งจ่ายตัวแรก หรือ null ถ้ารูนั้นไม่ได้อยู่ในวงจรเดียวกัน
  sim.volt = (hole) => {
    const n = node.get(board.holes.get(hole).strip);
    return sim.ok && n !== undefined && root(n) === main ? V[n] : null;
  };
  return sim;
}
function bjtCurrent(q, vbe, vbc) {
  const ef = Math.exp(Math.min(vbe / VT, 200)), er = Math.exp(Math.min(vbc / VT, 200)), f = q.is * (ef - 1), r = q.is * (er - 1);
  return { ic: f - r * (1 + 1 / q.br), ib: f / q.bf + r / q.br, gf: (q.is * ef) / VT, gr: (q.is * er) / VT };
}
const simulate = (board, parts) => buildSim(board, parts, null).dc();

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
    const r = sim.parts.get(p.id), w = r.w === undefined ? Math.abs(r.v * r.i) : r.w;
    if (p.type === 'supply' && r.state === 'CC') add('warn', p, 'ชนลิมิตกระแส (CC)', `วงจรอยากได้มากกว่า ${p.props.limit} mA เครื่องจึงลดแรงดันเหลือ ${fmtUnit(r.v, 'V')} ตรวจว่าต่อผิดหรือไม่ก่อนเพิ่มลิมิต`);
    if (p.type === 'supply' && r.state === 'OFF') add('warn', p, 'ถูกดันกลับ', 'มีแหล่งจ่ายอื่นที่แรงดันสูงกว่าต่ออยู่ที่จุดเดียวกัน ตัวนี้จึงไม่จ่ายไฟ');
    if (p.type === 'resistor' && w > p.props.watt) add('error', p, 'ร้อนเกินพิกัด', `กินไฟ ${fmtUnit(w, 'W')} แต่รับได้ ${p.props.watt} W ของจริงจะไหม้ ใช้ค่ามากขึ้นหรือตัวที่ทนวัตต์สูงขึ้น`);
    if (p.type === 'led' && r.i > 0.02) add(r.i > 0.03 ? 'error' : 'warn', p, 'กระแสสูงเกินไป', `ได้ ${fmtUnit(r.i, 'A')} ปกติไม่ควรเกิน 20 mA เพิ่มค่าตัวต้านทาน`);
    if (p.type === 'led' && r.v < -5) add('error', p, 'โดนไฟกลับขั้วแรงเกิน', `รับอยู่ ${fmtUnit(-r.v, 'V')} LED ทั่วไปทนได้ราว 5 V`);
    if (p.type === 'diode' && r.i > 1) add('error', p, 'กระแสเกิน 1 A', `ได้ ${fmtUnit(r.i, 'A')} เกินพิกัดของ 1N400x`);
    if (p.type === 'zener' && w > 1) add('error', p, 'ร้อนเกินพิกัด', `กินไฟ ${fmtUnit(w, 'W')} แต่ 1N47xx รับได้ 1 W เพิ่มค่าตัวต้านทานอนุกรม`);
    if (p.type === 'pot' && w > 0.5) add('error', p, 'ร้อนเกินพิกัด', `กินไฟ ${fmtUnit(w, 'W')} แต่ตัวเล็กรับได้ราว 0.5 W`);
    if (p.type === 'bjt') {
      const [, , , , imax, wmax] = BJT_MODEL[p.props.model];
      if (Math.abs(r.i) > imax) add('error', p, 'กระแสเกินพิกัด', `คอลเลกเตอร์ได้ ${fmtUnit(Math.abs(r.i), 'A')} แต่ ${p.props.model} รับได้ ${fmtUnit(imax, 'A')}`);
      else if (w > wmax) add('error', p, 'ร้อนเกินพิกัด', `กินไฟ ${fmtUnit(w, 'W')} แต่รับได้ ${wmax} W`);
      if (Math.abs(r.ib) > 0.05) add('error', p, 'กระแสเบสสูงเกินไป', `ได้ ${fmtUnit(Math.abs(r.ib), 'A')} ต้องมีตัวต้านทานที่ขา B เช่น 1–10 kΩ`);
    }
    if (p.type === 'reg') {
      if (r.state === 'DROP' && r.vin > 1) add('warn', p, 'ไฟเข้าต่ำไป', `เข้า ${fmtUnit(r.vin, 'V')} จึงออกได้แค่ ${fmtUnit(r.v, 'V')} ต้องป้อนอย่างน้อยราว ${PARTS.reg.volts[p.props.model] + 2} V`);
      if (r.state === 'LIM') add('error', p, 'จ่ายกระแสเต็มที่แล้ว', 'โหลดดึงเกิน 1.5 A หรือขาออกลัดวงจร');
      else if (w > 1) add('warn', p, 'ร้อนมาก', `ทิ้งความร้อน ${fmtUnit(w, 'W')} เกินราว 1 W ควรติดแผ่นระบายความร้อน`);
      if (r.vin > 35) add('error', p, 'ไฟเข้าสูงเกินไป', 'รับได้ไม่เกิน 35 V');
    }
    if (p.type === 'opamp') {
      if (r.state === 'OFF') add('warn', p, 'ยังไม่มีไฟเลี้ยง', 'ต่อขา V+ และ V− ให้ห่างกันอย่างน้อย 3 V');
      if (r.units.some((u) => u.state === 'BAD')) add('error', p, 'ทำงานไม่ได้', 'ขาออกน่าจะต่อชนไฟเลี้ยงหรือกราวด์ หรือไฟเลี้ยงอ่อนเกินไป ตรวจการต่อขาทีละขา');
      if (r.units.some((u) => Math.abs(u.i) > 0.02)) add('warn', p, 'จ่ายกระแสออกมากเกินไป', 'op-amp ทั่วไปจ่ายได้ราว 20 mA ของจริงแรงดันออกจะตก ใช้ทรานซิสเตอร์ช่วยขยายกระแส');
    }
    if (p.type === 'cap' || p.type === 'ecap') {
      if (Math.abs(r.v) > p.props.vmax) add('error', p, 'แรงดันเกินพิกัด', `คร่อมอยู่ ${fmtUnit(Math.abs(r.v), 'V')} แต่ทนได้ ${p.props.vmax} V`);
      if (p.type === 'ecap' && r.v < -0.5) add('error', p, 'ต่อกลับขั้ว', 'ตัวเก็บประจุอิเล็กโทรไลต์กลับขั้วแล้วบวมหรือระเบิดได้ ให้สลับขา');
    }
    if (p.type === 'meter' && p.props.mode[0] === 'A' && Math.abs(r.i) > 10) add('error', p, 'กระแสเกินฟิวส์', 'มิเตอร์จริงฟิวส์จะขาด โหมดวัดกระแสต้องแทรกอนุกรมในวงจร ห้ามคร่อมแหล่งจ่าย');
  }
  return out;
}
