-- Hàng đợi chung cho các nguồn cross-reference mã thay thế (Febest, Amayama...).
-- Một bảng, khóa (ref_norm, nguon): mỗi nguồn có tiến độ riêng cho cùng một mã gốc.
-- Kết quả ghi vào catalog_oem_codes với source = '<nguon>:cross'.
CREATE TABLE IF NOT EXISTS crawl_cross_queue (
  nguon        text NOT NULL,
  ref_norm     text NOT NULL,
  ma_goc       text NOT NULL,
  status       text NOT NULL DEFAULT 'pending',   -- pending | claimed | done | error
  worker_id    text,
  claimed_at   timestamptz,
  completed_at timestamptz,
  total_found  integer DEFAULT 0,
  error_msg    text,
  PRIMARY KEY (nguon, ref_norm)
);
CREATE INDEX IF NOT EXISTS idx_cross_status ON crawl_cross_queue(nguon, status, claimed_at);
