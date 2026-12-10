// Xuất N loại phụ tùng phổ biến nhất (theo tên, bỏ trái/phải) cần ảnh minh họa.
// node scripts/xuat-loai-can-anh.cjs [N=1000] → data/1000-loai-can-anh.csv (cột link_anh để điền)
require('dotenv').config();
const fs = require('fs');
const { Pool } = require('pg');
const N = +process.argv[2] || 1000;

(async () => {
  const pool = new Pool({ host: process.env.DB_HOST, port: process.env.DB_PORT, database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD });
  const r = await pool.query(`
    WITH a AS (SELECT btrim(regexp_replace(lower(coalesce(name_vi, name)), '\\s+', ' ', 'g')) t, name, internal_ref FROM catalog_products),
    b AS (SELECT btrim(regexp_replace(t, '\\s*,?\\s*(trái|phải|lh|rh|no\\.?\\s*\\d+)$', '', 'i')) loai, name, internal_ref FROM a)
    SELECT loai, count(*)::int so_sp, mode() WITHIN GROUP (ORDER BY name) ten_en, min(internal_ref) ma_vd
    FROM b GROUP BY 1 ORDER BY 2 DESC LIMIT $1`, [N]);
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  const dong = r.rows.map((x, i) => [i + 1, q(x.loai), x.so_sp, q(x.ten_en), q(x.ma_vd), ''].join(','));
  fs.writeFileSync(`data/${N}-loai-can-anh.csv`, '﻿' + ['stt,loai,so_sp,ten_en,ma_vd,link_anh', ...dong].join('\n'));
  console.log('SP được phủ:', r.rows.reduce((s, x) => s + x.so_sp, 0));
  console.log(r.rows.slice(0, 40).map((x, i) => `${i + 1}. ${x.loai} | ${x.ten_en} (${x.so_sp})`).join('\n'));
  await pool.end();
})();
