// Dọn dữ liệu nạp từ file (dmvthh, Product.xlsx) cho khớp chuẩn PartSouq:
//  1. Xoá mã OE rác của dmvthh ("0", < 5 ký tự).
//  2. SP chính hãng (brand là hãng xe) chưa có mã OE: thêm mã nội bộ bỏ đuôi -CC/-NM...
//     làm mã OE (source 'dmvthh:ma noi bo'), kể cả mã PartSouq chưa có.
//  3. Mã OE viết về dạng PartSouq (bỏ gạch/khoảng trắng, in hoa); trùng trong cùng SP thì giữ dòng có make.
//  4. catalog_products.brand: "TOYOTA" -> "Toyota" (theo cách viết phổ biến nhất có chữ thường).
// node scripts/clean-dmvthh.cjs          : chạy thử, chỉ đếm
// node scripts/clean-dmvthh.cjs --apply  : backup *_clean_bak rồi ghi
require('dotenv').config();
const { Pool } = require('pg');

const DUOI = `'-(CC|NM|GG|BH|JP|CN)$'`;
const strip = (r) => r.replace(/-(CC|NM|GG|BH|JP|CN)$/i, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
if (strip('90363-28013-CC') !== '903632801' + '3' || strip('44050-02J70') !== '4405002J70') throw new Error('strip');

(async () => {
  const pool = new Pool({ host: process.env.DB_HOST, port: process.env.DB_PORT, database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD });
  const c = await pool.connect();
  const apply = process.argv.includes('--apply');
  const q = async (label, sql, args) => { const r = await c.query(sql, args); console.log(label, r.rowCount); return r; };
  try {
    await c.query('BEGIN');
    if (apply) {
      await c.query(`CREATE TABLE IF NOT EXISTS catalog_oem_codes_clean_bak AS SELECT * FROM catalog_oem_codes WHERE source NOT LIKE 'partsouq%'`);
      await c.query(`CREATE TABLE IF NOT EXISTS catalog_products_brand_bak AS SELECT id, brand FROM catalog_products WHERE brand IS NOT NULL AND brand <> initcap(brand)`);
    }

    await q('1. xoá mã rác:', `DELETE FROM catalog_oem_codes WHERE source LIKE 'dmvthh%' AND (oem_norm IS NULL OR length(oem_norm) < 5)`);

    await q('2. thêm mã nội bộ làm OE:', `
      INSERT INTO catalog_oem_codes (product_id, oem_code, make, source)
      SELECT pr.id, upper(regexp_replace(regexp_replace(pr.internal_ref, ${DUOI}, '', 'i'), '[^A-Za-z0-9]', '', 'g')), pr.brand, 'dmvthh:ma noi bo'
      FROM catalog_products pr JOIN catalog_car_makes m ON m.make = lower(pr.brand)
      WHERE (pr.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = '2026-09-03'
        AND NOT EXISTS (SELECT 1 FROM catalog_oem_codes o WHERE o.product_id = pr.id)
        AND length(regexp_replace(regexp_replace(pr.internal_ref, ${DUOI}, '', 'i'), '[^A-Za-z0-9]', '', 'g')) >= 5
      ON CONFLICT DO NOTHING`);

    // 3. Trùng oem_norm trong cùng SP: giữ 1 dòng (ưu tiên có make, rồi partsouq), xoá phần còn lại
    await q('3a. xoá mã trùng cách viết:', `
      DELETE FROM catalog_oem_codes o USING (
        SELECT ctid, row_number() OVER (PARTITION BY product_id, oem_norm
          ORDER BY (make IS NULL), (source NOT LIKE 'partsouq%'), oem_code) rn
        FROM catalog_oem_codes WHERE oem_norm IN (
          SELECT oem_norm FROM catalog_oem_codes WHERE oem_code <> oem_norm)) d
      WHERE o.ctid = d.ctid AND d.rn > 1`);
    await q('3b. bỏ gạch/khoảng trắng:', `UPDATE catalog_oem_codes SET oem_code = oem_norm WHERE oem_code <> oem_norm AND oem_norm IS NOT NULL`);

    // 3c. Mã OEM (hãng xe) gắn với SP nạp từ file mà chưa có SP OEM nào -> tạo SP OEM (chưa có xe).
    //     Hãng: make của dòng mã, hoặc brand của SP nếu SP là hàng chính hãng. Không rõ hãng xe thì bỏ.
    await q('3c. tạo SP OEM còn thiếu:', `
      INSERT INTO catalog_products (name, name_vi, internal_ref, oem_code, brand, product_type, notes)
      SELECT DISTINCT ON (o.oem_norm) pr.name, coalesce(pr.name_vi, pr.name), o.oem_norm, o.oem_norm, m.make_ok, 'genuine', 'nguon: dmvthh (ma OEM bo sung, chua co xe)'
      FROM catalog_oem_codes o JOIN catalog_products pr ON pr.id = o.product_id
      CROSS JOIN LATERAL (SELECT CASE WHEN lower(o.make) IN (SELECT make FROM catalog_car_makes) THEN o.make
                                      WHEN o.make IS NULL AND lower(pr.brand) IN (SELECT make FROM catalog_car_makes) THEN pr.brand END make_ok) m
      WHERE (pr.notes LIKE 'nguon: dmvthh.xlsx%' OR o.source LIKE 'dmvthh%') AND m.make_ok IS NOT NULL AND length(o.oem_norm) >= 5
        AND NOT EXISTS (SELECT 1 FROM catalog_products x WHERE x.ref_norm = o.oem_norm)
        AND NOT EXISTS (SELECT 1 FROM catalog_products x WHERE x.oem_norm = o.oem_norm)
      ORDER BY o.oem_norm, (o.make IS NULL)`);

    // 4. brand: cách viết phổ biến nhất có chữ thường cho mỗi UPPER(brand)
    await q('4. chuẩn hoá hãng SP:', `
      WITH b AS (SELECT brand, count(*) n FROM catalog_products WHERE brand IS NOT NULL GROUP BY 1),
      best AS (SELECT DISTINCT ON (upper(brand)) upper(brand) u, brand FROM b WHERE brand <> upper(brand) ORDER BY upper(brand), n DESC)
      UPDATE catalog_products p SET brand = best.brand FROM best
      WHERE upper(p.brand) = best.u AND p.brand <> best.brand`);

    // 5. Hãng xe viết kiểu "Toyota": viết tắt giữ hoa, hãng gộp/công ty con về hãng chính.
    const GOP = { 'hyundai / kia': 'Hyundai', 'mobis': 'Hyundai', 'peugeot / citroen': 'Peugeot', 'vag': 'Volkswagen',
      'mazda (faw)': 'Mazda', 'mazda (changan)': 'Mazda', 'saab scania': 'Scania', 'nissan ud': 'Nissan', 'mopar': 'Chrysler',
      'faw-vw': 'Volkswagen', 'wuling (sgmw)': 'Wuling', 'baojun (sgmw)': 'Baojun', 'gaz / uaz': 'GAZ',
      'renault samsung': 'Renault', 'gac motor': 'GAC' };
    const HOA = ['bmw', 'gm', 'mg', 'byd', 'jac', 'faw', 'daf', 'gaz', 'uaz', 'jmc', 'saic', 'baic', 'gac'];
    // Áp cho cả hãng SP lẫn hãng của mã OE (tab Mã thay thế)
    for (const [bang, cot] of [['catalog_products', 'brand'], ['catalog_oem_codes', 'make']]) {
      const ten = `CASE WHEN g.t IS NOT NULL THEN g.t WHEN lower(p.${cot}) = ANY($3) THEN upper(p.${cot}) ELSE initcap(p.${cot}) END`;
      await q(`5. tên hãng xe (${bang}):`, `
        UPDATE ${bang} p SET ${cot} = ${ten}
        FROM catalog_car_makes hx LEFT JOIN unnest($1::text[], $2::text[]) g(f, t) ON g.f = hx.make
        WHERE hx.make = lower(p.${cot}) AND p.${cot} IS DISTINCT FROM ${ten}`,
        [Object.keys(GOP), Object.values(GOP), HOA]);
    }
    // Bỏ tên gộp khỏi danh sách hãng xe, giữ hãng chính
    await c.query(`INSERT INTO catalog_car_makes SELECT lower(t) FROM unnest($1::text[]) t ON CONFLICT DO NOTHING`, [Object.values(GOP)]);
    await c.query(`DELETE FROM catalog_car_makes WHERE make = ANY($1)`, [Object.keys(GOP).filter(k => k.includes('/') || k.includes('('))]);

    // 6. Hãng phụ tùng: cùng hãng khác hoa/thường/dấu cách ("DENSO"/"Denso", "NEWERA"/"New Era")
    //    -> 1 tên: TEN_CHUAN nếu có, không thì kiểu có chữ thường phổ biến nhất, không có thì giữ.
    const TEN_CHUAN = { NIBK: 'NiBK', FEBIBILSTEIN: 'Febi Bilstein', JPGROUP: 'JP Group', LUK: 'LuK', BERU: 'Beru' };
    await c.query(`CREATE TEMP TABLE ten AS
      WITH a AS (SELECT brand v, count(*) n FROM catalog_products WHERE brand IS NOT NULL GROUP BY 1
                 UNION ALL SELECT make, count(*) FROM catalog_oem_codes WHERE make IS NOT NULL GROUP BY 1),
      b AS (SELECT v, regexp_replace(upper(v), '[^A-Z0-9]', '', 'g') k, sum(n) n FROM a
            WHERE lower(v) NOT IN (SELECT make FROM catalog_car_makes) GROUP BY 1),
      nhom AS (SELECT k FROM b GROUP BY k HAVING count(*) > 1),
      chon AS (SELECT DISTINCT ON (k) k, v FROM b WHERE k IN (SELECT k FROM nhom)
               ORDER BY k, (v = upper(v)), n DESC)
      SELECT b.v tu, coalesce(t.ten, chon.v) den FROM b JOIN chon USING (k)
      LEFT JOIN unnest($1::text[], $2::text[]) t(k, ten) ON t.k = b.k
      WHERE b.v <> coalesce(t.ten, chon.v)`, [Object.keys(TEN_CHUAN), Object.values(TEN_CHUAN)]);
    for (const r of (await c.query(`SELECT * FROM ten ORDER BY den`)).rows) console.log(`   ${r.tu} -> ${r.den}`);
    await q('6. hãng phụ tùng SP:', `UPDATE catalog_products p SET brand = t.den FROM ten t WHERE p.brand = t.tu`);
    await q('6. hãng phụ tùng mã:', `UPDATE catalog_oem_codes o SET make = t.den FROM ten t WHERE o.make = t.tu`);
    await c.query(`DROP TABLE ten`);

    // 7. Mã chưa có hãng (dmvthh/Product.xlsx không kèm cột hãng): lấy hãng của SP OEM trùng mã,
    //    không thì hãng mã đó ở dòng khác, không thì brand SP nếu SP là hàng chính hãng.
    await q('7. bổ sung hãng cho mã:', `
      UPDATE catalog_oem_codes o SET make = coalesce(
        (SELECT x.brand FROM catalog_products x JOIN catalog_car_makes h ON h.make = lower(x.brand) WHERE x.ref_norm = o.oem_norm LIMIT 1),
        (SELECT x.make FROM catalog_oem_codes x WHERE x.oem_norm = o.oem_norm AND x.make IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC LIMIT 1),
        (SELECT pr.brand FROM catalog_products pr JOIN catalog_car_makes h ON h.make = lower(pr.brand) WHERE pr.id = o.product_id))
      WHERE o.make IS NULL`);

    await c.query(apply ? 'COMMIT' : 'ROLLBACK');
    console.log(apply ? 'Đã ghi.' : 'Chạy thử, đã ROLLBACK. Thêm --apply để ghi.');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); await pool.end(); }
})();
