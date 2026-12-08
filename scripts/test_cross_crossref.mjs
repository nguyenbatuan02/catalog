// node scripts/test_cross_crossref.mjs — kiểm hàm bóc oilfilter/sparkplug-crossreference bằng HTML dựng sẵn
import { readFileSync } from 'fs';
import assert from 'assert';
const src = readFileSync(new URL('../worker_cross.mjs', import.meta.url), 'utf8');
const boc = new Function(src.match(/function bocCrossRef[\s\S]*?\r?\n}\r?\n/)[0] + '; return bocCrossRef')();
const html = `<head><link href="/convert/KHONG/LAY"></head><h1>Toyota 90915YZZE1</h1>
<a href="/convert/Fram/PH4967">a</a> <a href="/convert/Mann-Filter/W683">b</a> <a href="/convert/Fram/PH4967">dup</a>
<a href="/convert/DENSO_PN/SC20HR11">c</a> <a href="/convert/eyquem/0911007478">d</a>`;
assert.deepStrictEqual(boc(html), [
  { ma: 'PH4967', hang: 'Fram' }, { ma: 'W683', hang: 'Mann Filter' },
  { ma: 'SC20HR11', hang: 'DENSO' }, { ma: '0911007478', hang: 'eyquem' }]);
assert.deepStrictEqual(boc('<html>khong co h1</html>'), []);
console.log('OK bocCrossRef');
