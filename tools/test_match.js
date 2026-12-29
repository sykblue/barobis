// 이름 시험. 실행: node tools/test_match.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(root, 'prototype/data.js'), 'utf8'), ctx);
const M = require(path.join(root, 'prototype/match.js')).make(ctx.window.BARO_DATA);
const rows = fs.readFileSync(path.join(root, 'data/name_tests.tsv'), 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => l.split('\t'));
let ok = 0, pos = 0, posOk = 0, neg = 0, negOk = 0; const bad = [];
for (const [name, want = ''] of rows) {
  const got = M.match(name);
  const hit = got.item === want; ok += hit;
  if (want) { pos++; posOk += hit; } else { neg++; negOk += hit; }
  if (!hit) bad.push(`  ${name}  →  ${got.item || '(없음)'} [${got.how}]   맞는 답: ${want || '(없음)'}`);
}
console.log(`이름 ${rows.length}개 중 ${ok}개 맞음. 맞춰야 하는 이름 ${posOk}/${pos}, 맞추면 안 되는 이름 ${negOk}/${neg}`);
if (bad.length) console.log('틀린 것\n' + bad.join('\n'));
if (process.argv.includes('--json')) fs.writeFileSync(path.join(root, 'data/name_tests_js.json'), JSON.stringify(rows.map(([n]) => [n, M.match(n).item])));
