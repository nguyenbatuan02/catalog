// node scripts/test_cross_amayama.mjs  — kiểm hàm bóc Amayama bằng HTML dựng sẵn (không cần mạng)
import { readFileSync } from 'fs';
import assert from 'assert';
const src = readFileSync(new URL('../worker_cross.mjs', import.meta.url), 'utf8');
const fn = src.match(/function bocAmayama[\s\S]*?\r?\n}\r?\n/)[0];
const bocAmayama = new Function(fn + '; return bocAmayama')();

const L = (h, m) => `<a href="https://www.amayama.com/en/part/${h}/${m}">x</a>`;
const html = `<div class="j_partOriginalReplacements">${L('toyota', '9091510009')}${L('toyota', '9091510009')}</div>
<div class="j_partNonOriginalReplacements">${L('bosch', '0986452028')}${L('nitto', '4tp139')}</div>
<div id="x">Compatibility ${L('toyota', 'KHONGLAY')}</div>`;
const r = bocAmayama(html);
assert.deepStrictEqual(r.map((x) => x.hang + '/' + x.ma), ['toyota/9091510009', 'bosch/0986452028', 'nitto/4TP139']);
assert.deepStrictEqual(bocAmayama('<html>khong co khoi</html>'), []);
// DOM thật từ Chrome: link tương đối; /diagrams và ảnh static không được lọt vào
const rel = `<div class="j_partOriginalReplacements"><a href="/en/part/toyota/9091510009">a</a><a href="/en/part/toyota/9091510009/diagrams">d</a></div>
<div class="j_partNonOriginalReplacements"><a href="/en/part/bosch/0986452028">b</a><img src="https://static.amayama.com/part/toyota-1-big.jpg"></div>`;
assert.deepStrictEqual(bocAmayama(rel).map((x) => x.hang + '/' + x.ma), ['toyota/9091510009', 'bosch/0986452028']);
console.log('OK bocAmayama', r.length);
