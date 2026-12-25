// โหมดสอนต่อ: แปลงวงจรใดก็ได้เป็นขั้นตอนต่อจริง พร้อมเหตุผล
// ลำดับ: เตรียมของ > ไล่อุปกรณ์จากขั้ว + ตามทางไฟ > มิเตอร์ > แหล่งจ่าย > ตรวจ > เปิดไฟเทียบค่า
function fullName(p) {
  const d = PARTS[p.type];
  return `${p.name}${d.name === d.prefix ? '' : ' ' + d.name}${d.summary ? ' ' + d.summary(p.props) : ''}`;
}
function buildOrder(board, parts) {
  const strip = (h) => board.holes.get(h).strip;
  const todo = parts.filter((p) => !PARTS[p.type].bench), supplies = parts.filter(isSource);
  const queue = supplies.map((p) => strip(p.pins[0])), seen = new Set(queue), out = [];
  while (todo.length) {
    if (!queue.length) { const s = strip(todo[0].pins[0]); queue.push(s); seen.add(s); }
    const s = queue.shift();
    for (const p of [...todo]) if (p.pins.some((h) => strip(h) === s)) {
      out.push(p);
      todo.splice(todo.indexOf(p), 1);
      for (const h of p.pins) if (!seen.has(strip(h))) { seen.add(strip(h)); queue.push(strip(h)); }
    }
  }
  return [...out, ...parts.filter((p) => p.type === 'meter'), ...supplies];
}
function whyPart(board, parts, p) {
  const strip = (h) => board.holes.get(h).strip, nets = makeNets(board, parts), d = PARTS[p.type];
  const supplies = parts.filter(isSource);
  const plus = supplies.map((s) => nets.of(s.pins[0])), minus = supplies.map((s) => nets.of(s.pins[1]));
  const mates = (h) => parts.filter((q) => q.id !== p.id && !PARTS[q.type].bench && q.pins.some((x) => strip(x) === strip(h))).map((q) => q.name).join(', ');
  if (d.conductor) {
    const [a, b] = p.pins, net = nets.of(a);
    const isRail = (h) => /^[TB]/.test(h), far = isRail(a) ? b : a;
    if (isRail(a) && isRail(b)) return `เชื่อม${stripName(strip(a))}กับ${stripName(strip(b))} ให้เป็นจุดเดียวกัน`;
    const who = mates(far);
    if (isRail(a) || isRail(b)) {
      if (plus.includes(net)) return `พาไฟ + จากรางมาที่${stripName(strip(far))}${who ? ' ส่งให้ ' + who : ''}`;
      if (minus.includes(net)) return `พากระแส${who ? 'จาก ' + who + ' ' : ''}กลับลงราง − กระแสต้องมีทางกลับถึงจะครบวงจร`;
    }
    return `เชื่อม${stripName(strip(a))}กับ${stripName(strip(b))} ให้เป็นจุดเดียวกัน${mates(a) && mates(b) ? ` จึงเท่ากับต่อ ${mates(a)} เข้ากับ ${mates(b)}` : ''}`;
  }
  const join = p.pins.map((h, i) => {
    const who = mates(h);
    return who ? `${pinLabel(p, i)} อยู่${stripName(strip(h))} เดียวกับ ${who} จึงต่อถึงกันเองโดยไม่ต้องใช้สายเพิ่ม` : '';
  }).filter(Boolean);
  return [d.about, ...(d.bench ? [] : join)].join('\n');
}
function makeGuide(board, parts, sim) {
  if (!parts.length) return [];
  const count = new Map();
  for (const p of parts) {
    const d = PARTS[p.type], k = d.conductor ? d.name : `${d.name}${d.summary ? ' ' + d.summary(p.props) : ''}`;
    count.set(k, (count.get(k) || 0) + 1);
  }
  const steps = [{ title: 'เตรียมของ', rows: [...count].map(([k, n]) => [k, `${n} ${k === PARTS.wire.name ? 'เส้น' : 'ชิ้น'}`]),
    why: 'หยิบให้ครบก่อนเริ่ม และปิดเอาต์พุตแหล่งจ่ายไว้จนกว่าจะต่อเสร็จ ถ้าเสียบพลาดระหว่างทางจะไม่มีอะไรเสีย' }];
  for (const p of buildOrder(board, parts)) {
    const d = PARTS[p.type], rows = p.pins.map((h, i) => [pinLabel(p, i), board.holes.get(h).name]);
    if (p.type === 'resistor') rows.push(['แถบสี', resistorBands(p.props.ohm).map((b) => b[0]).join(' ')]);
    if (p.type === 'supply') rows.push(['ตั้งแรงดัน', `${p.props.volt} V`], ['จำกัดกระแส', `${p.props.limit} mA`]);
    if (p.type === 'meter') rows.push(['โหมด', d.fields[0].options.find((o) => o[0] === p.props.mode)[1]]);
    if (p.type === 'gen') rows.push(['รูปคลื่น', d.fields[0].options.find((o) => o[0] === p.props.wave)[1]], ['ความถี่', fmtSI(p.props.freq, 'Hz')], ['ยอดคลื่น', `${p.props.amp} Vp`], ['offset', `${p.props.offset} V`]);
    steps.push({ id: p.id, title: (d.bench ? 'ต่อ ' : 'เสียบ ') + (d.conductor ? `${p.name} ${d.name}` : fullName(p)), rows, note: p.note,
      why: isSource(p) ? 'ต่อแหล่งจ่ายเป็นลำดับท้าย โดยยังไม่เปิดเอาต์พุต' : whyPart(board, parts, p),
      care: d.footprint ? d.how : d.polar ? 'มีขั้ว ห้ามเสียบกลับ: ' + d.how : p.type === 'meter' ? d.how : '' });
  }
  steps.push({ check: true, title: 'ตรวจก่อนเปิดไฟ', rows: [], why: 'ไล่ดูทุกขาบนแผ่นจริงว่าลงเลขแถวตรงกับในซิม ผิดแค่หนึ่งแถววงจรก็ขาดแล้ว' });
  const rows = [], moving = isDynamic(parts);
  if (sim && sim.ok) for (const p of parts) {
    const r = sim.parts.get(p.id), d = PARTS[p.type];
    if (d.conductor || d.links || (moving && p.type !== 'meter')) continue;
    rows.push([p.name, p.type === 'meter' ? d.screen(p.props, readMeter(p) || r)[0] : p.type === 'opamp' ? `ออก ${fmtUnit(r.v, 'V')}` : p.type === 'pot' ? fmtUnit(Math.abs(r.v), 'V') : `${fmtUnit(r.v, 'V')} · ${fmtUnit(r.i, 'A')}`]);
  }
  steps.push({ last: true, title: 'เปิดไฟแล้วเทียบค่า', rows, why: moving ? 'วงจรนี้ค่าเปลี่ยนตามเวลา ดูรูปคลื่นในแผงกราฟ และเทียบกับค่าที่มิเตอร์อ่านได้' : rows.length ? 'นี่คือค่าที่คาดว่าจะได้ ของจริงต่างได้บ้างตามความคลาดเคลื่อนของอุปกรณ์ ถ้าต่างมากให้ปิดไฟก่อนแล้วไล่ตรวจจากขั้ว +' : 'เปิดไฟในซิมและใส่แหล่งจ่ายก่อน จึงจะเห็นค่าที่คาดไว้' });
  return steps;
}
