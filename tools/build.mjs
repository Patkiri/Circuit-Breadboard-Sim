// รวม src/ ทั้งหมดเป็นไฟล์เดียว breadboard-sim.html ที่ดับเบิลคลิกเปิดได้โดยไม่ต้องใช้เน็ต
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const { version } = JSON.parse(read('package.json'));
const js = ['board', 'parts', 'sim', 'guide', 'live', 'store', 'schem', 'view', 'ui'].map((f) => `// ===== ${f}.js =====\n` + read(`src/${f}.js`)).join('\n');
const html = read('src/index.html')
  .replace('/*CSS*/', () => '\n' + read('src/style.css'))
  .replace('/*VERSION*/', () => `รุ่นทดสอบ ${version}`)
  .replace('/*JS*/', () => `\n'use strict';\n{\n${js}\n}\n`);
writeFileSync(new URL('breadboard-sim.html', root), html);
console.log(`สร้าง breadboard-sim.html รุ่น ${version} (${Math.round(html.length / 1024)} KB)`);
