// node scripts/test_cross_denso.mjs — kiểm hàm bóc meta Denso bằng HTML dựng sẵn (không cần mạng)
import { readFileSync } from 'fs';
import assert from 'assert';
const src = readFileSync(new URL('../worker_cross.mjs', import.meta.url), 'utf8');
const bocDensoMeta = new Function(src.match(/function bocDensoMeta[\s\S]*?\r?\n}\r?\n/)[0] + '; return bocDensoMeta')();
const meta = (c) => `<head><meta name="description" content="${c}"></head>`;
assert.deepStrictEqual(
  bocDensoMeta(meta('IXEH20TT - Spark Plugs manufactured by DENSO applicable for the CITROËN, DAIHATSU, NISSAN OE makes. Fully compatible with original part numbers 1640078080, 90919-01253, 1N19 18 110')),
  ['1640078080', '90919-01253', '1N19 18 110']);
assert.deepStrictEqual(bocDensoMeta(meta('khong co so goc')), []);
assert.deepStrictEqual(bocDensoMeta('<html></html>'), []);
console.log('OK bocDensoMeta');
