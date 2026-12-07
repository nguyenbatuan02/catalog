-- Hãng xe của mã gốc (slug nguồn dùng trong URL, vd Amayama: /part/<hang>/<ma>).
-- Febest tra theo mã thuần nên để NULL.
ALTER TABLE crawl_cross_queue ADD COLUMN IF NOT EXISTS hang text;
