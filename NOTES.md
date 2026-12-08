# CATALOG API PROJECT — NOTES (cập nhật 04/06/2026)

## QUAN TRỌNG — ĐỌC TRƯỚC KHI LÀM

### sendChat trong index.html
- Hàm `sendChat` ở pos ~76152 là **PLACEHOLDER chưa implement** — KHÔNG tự ý sửa
- Logic chat thật do user đang xây dở ở pos ~82393 (`sendChatWithImage`)
- Thông báo "Vui lòng cấu hình API AI..." là hardcode chưa implement — user biết, đang xây
- Luồng chat: Classifier GPT-4o-mini → type → tra DB → Formatter GPT-4o viết câu intro → JS render bảng
- **KHÔNG dùng GPT tự bịa mã phụ tùng** — phải tra DB thật qua `catalog.routes.ts`

### OpenAI API
- Key đã có trong `.env`: `OPENAI_API_KEY=sk-proj-...`
- Proxy endpoint: `POST /api/ai/chat` (trong server.ts, nhận GET → 404)
- Vision endpoint: `POST /api/ai/vision` dùng GPT-4o đọc VIN từ ảnh
- Test: `curl -X POST http://localhost:3001/api/ai/chat -H "Content-Type: application/json" -d "{\"model\":\"gpt-4o-mini\",\"messages\":[{\"role\":\"user\",\"content\":\"test\"}],\"max_tokens\":50}"`

---

## catalog_synonyms — Bảng synonym tên thợ/vùng miền

### Mục đích
Cho phép search bằng tên thợ, tên vùng miền, tiếng Anh đều ra kết quả.
Ví dụ: `má phanh`, `bo thang`, `brake pad` → đều ra phụ tùng đúng.

### Cấu trúc
- `product_name` = tên khớp với `name` trong `catalog_product_base` (PHẢI khớp)
- `synonym` = cách gọi khác (tên thợ, vùng miền, tiếng Anh)

### Logic resolvePartName (catalog.routes.ts)
```
1. Chuẩn hóa chính tả input
2. Tìm trong catalog_synonyms.synonym → ra product_name
3. Tìm trong catalog_synonyms.product_name → ra thêm synonyms
4. Trả về mảng [input, ...product_names, ...synonyms]
5. fallbackByName dùng mảng đó để ILIKE + similarity search trong catalog_products
```

### Đã insert ~250 synonym (file: insert_synonyms_full.sql)
Bao gồm: piston/séc măng/biên/balie, gioăng đại tu, lọc dầu/gió/nhiên liệu,
bơm dầu/nước, bugi/môbin/kim phun, turbo, curoa/xích, két nước, máy phát/đề,
hộp số, cây láp, bi tê/đĩa côn/bàn ép, trục các đăng, giảm xóc/phuộc,
càng A/rô tuyn, thước lái, má phanh/guốc phanh/đĩa phanh, ắc quy, cảm biến,
điều hòa (lốc lạnh/dàn nóng/dàn lạnh), cản xe, gạt mưa...

### LƯU Ý QUAN TRỌNG
- Innova GUN142L dùng phanh tang trống sau → KHÔNG có má phanh sau, chỉ có GUỐC phanh sau
- `má phanh sau` → synonym → `Bộ guốc sau phanh` (tên trong DB)

---

## Dịch tên phụ tùng tiếng Anh → tiếng Việt

### Tiến độ hiện tại (04/06/2026)
- Tổng: 1,368,785 sản phẩm
- Đã dịch: 585,737 (42.8%)
- Còn tiếng Anh: 783,048 (57.2%)

### Phân bố theo hãng (còn tiếng Anh)
- Toyota: 379,010
- Hyundai: 95,797
- Mazda: 94,022
- Infiniti: 93,016
- Kia: 55,950
- Jeep: 48,341
- Peugeot: 38,557
- Dodge: 29,435
- Lexus: 13,670

### Các file SQL đã tạo (trong CHATAI\)
- `update_vi_names_innova_v4.sql` — dịch tên OEM Innova GUN142L (2,679 mã)
- `update_vi_names_innova_final.sql` — file dịch từ Excel Innova
- `update_innova_v5.sql`, `v6.sql`, `v6b.sql` — fix tên còn tiếng Anh Innova
- `update_all_english_v2.sql` — dịch toàn DB (350+ lệnh regexp_replace)
- `fix_uppercase_v3.sql` — dịch FRONT/REAR/BACK/SIDE... toàn DB
- `insert_synonyms_full.sql` — 250 synonym tên thợ/vùng miền
- `insert_synonyms.sql` — synonym Toyota Innova cụ thể

### Model đã dịch tốt
- **GUN142L-MDMLYV** (Toyota Innova 2015-2018) — dịch ~90%, còn vài từ lẻ

### Chiến lược dịch
- Toyota có file Excel phụ tùng → dịch chính xác từ cột "Tên phụ tùng (VI)"
- Hãng khác (Hyundai/Kia/Mazda) → dùng regexp_replace toàn DB
- Không cần dịch 100% — dùng `catalog_synonyms` để search tiếng Việt

### Format oem_code trong DB
- DB lưu: `09111-0K180` (5 ký tự + dấu - + 5 ký tự)
- File Excel 10 ký tự: `091110K180` → thêm dấu - sau 5 ký tự
- File Excel 12 ký tự: `131010E01001` → bỏ 2 ký tự cuối rồi thêm dấu -

---

## Tình trạng AI chat

### Vấn đề chưa giải quyết
- `sendChat` placeholder chưa implement — user đang xây
- Cần cài `unaccent` extension để search không dấu hoạt động:
  ```sql
  -- Chạy với user postgres:
  CREATE EXTENSION IF NOT EXISTS unaccent;
  ```
- Sau khi cài unaccent, search trong code dùng: `unaccent(name) ILIKE unaccent('%...')`

### Đã hoạt động
- `/api/ai/chat` POST → proxy OpenAI GPT-4o-mini ✅
- `/api/ai/vision` POST → GPT-4o đọc VIN từ ảnh ✅
- `catalog_synonyms` đã có 5,000+ synonym ✅

---

## Lệnh hay dùng

```cmd
# Vào psql với encoding đúng
chcp 65001 && "C:\Program Files\PostgreSQL\16\bin\psql" -U crmuser -d zalocrm

# Chạy file SQL lớn
set PGCLIENTENCODING=UTF8 && "C:\Program Files\PostgreSQL\16\bin\psql" -U crmuser -d zalocrm -f "C:\Users\Administrator\Desktop\CHATAI\file.sql"

# Kiểm tra tiến độ dịch
SELECT COUNT(*) as tong, COUNT(*) FILTER (WHERE name ~ '[A-Z]{3,}') as con_tieng_anh,
ROUND(COUNT(*) FILTER (WHERE name !~ '[A-Z]{3,}') * 100.0 / COUNT(*), 1) as phan_tram
FROM catalog_product_base;

# Test synonym
SELECT * FROM catalog_synonyms WHERE unaccent(lower(synonym)) ILIKE '%piston%' LIMIT 5;

# Tìm phụ tùng theo xe + tên
SELECT p.oem_code, p.name FROM catalog_product_base p
JOIN catalog_fitments f ON p.id = f.product_id
JOIN catalog_vehicles v ON f.vehicle_id = v.id
WHERE v.model_code = 'GUN142L-MDMLYV'
AND p.name ILIKE '%piston%' LIMIT 10;
```

---

## File Excel phụ tùng Toyota
- `Toyota_INNOVA_GUN142L_PhuTung_V2.xlsx` — 4,245 phụ tùng Innova
- Format: cột A=Danh mục, B=Nhóm, C=Mã OEM (10/12 ký tự), D=Tên EN, E=Tên VI
- Header ở row 2 (row 1 là tiêu đề lớn)
- Nếu có file Excel model khác → dùng cùng script để dịch

---

## Khảo sát nguồn mã thay thế (2026-12-07, Firecrawl CLI keyless)

### Amayama (amayama.com) — ứng viên tốt
- URL theo mã: `https://www.amayama.com/en/part/<make>/<ma-khong-gach-thap>` (vd `/part/toyota/90915yzze1`).
- curl trần bị Cloudflare 403; Firecrawl scrape qua được. Worker hàng loạt cần Playwright qua CDP (như `worker_substitutes.mjs`) hoặc Firecrawl.
- 2 khối cần bóc: `Original replacements` (mã chính hãng thay thế, vd 90915YZZE1 -> 9091510009) và `Aftermarket alternatives` (hãng ngoài: Bosch 0986452028, NITTO 4TP139, Mann W71283...). Dòng: `Hãng[Mã](url) — Tên`.
- Mẫu 6 mã Toyota: 5 có trang, 4 có khối thay thế/tương đương, 1 mã không có trang (563 ký tự).
- Mã hãng ngoài là hàng phụ tùng, không phải hãng xe -> không bắc cầu (quy tắc `catalog_car_makes`).

- ĐO TRÊN WORKER THẬT (2026-12-08, Chrome CDP, 98 mã Toyota/Honda ngẫu nhiên có fitment): 6/98 có mã thay thế (6.1%), nhưng 4/6 ĐÃ CÓ SẴN từ `partsouq:substitutes` -> chỉ thêm 2 dòng mới. Amayama phần lớn trùng PartSouq; giá trị thêm thấp, tốn Chrome + Cloudflare. Chưa đáng seed lô lớn; chỉ dùng cho mã PartSouq không có kết quả.
- ĐO LỌC DẦU/LỌC GIÓ (2026-12-08, 100 mã Toyota/Mazda/Lexus/Honda, tên có oil filter/air filter/element...): chỉ 2/100 có mã thay thế (3 mã: Nitto, Pitwork). Giả thuyết "lọc có nhiều hãng ngoài" SAI. Kiểm 12 mã không trúng: trang có đủ 2 khối nhưng khối rỗng -> kết quả đúng, không phải lỗi bóc.
- KẾT LUẬN Amayama: tỷ lệ 2-6%, trùng PartSouq, tốn Chrome. KHÔNG đáng seed lô lớn. Giữ code làm nguồn dự phòng.
- DOM thật từ Chrome dùng link TƯƠNG ĐỐI `/en/part/<hang>/<ma>`, HTML từ Firecrawl dùng URL đầy đủ; hàm `bocAmayama` (worker_cross.mjs) chấp nhận cả hai. Test: `node scripts/test_cross_amayama.mjs`.
- Chạy: Chrome `--remote-debugging-port=9222 --user-data-dir=C:\chrome-cao`; seed `{nguon:"amayama"}` (cột `hang` = lower(brand), chỉ toyota/honda/lexus/infiniti/nissan/mazda/hyundai/kia); `node worker_cross.mjs --nguon amayama --delay 1500`.

### 7zap (7zap.com) — LOẠI
- Ô tìm kiếm chạy bằng JS; `/en/search/?keyword=<mã>` chỉ trả trang chủ (không có mã).
- Trang nói rõ: số phụ tùng đầy đủ nằm sau gói trả phí (premium). Không đáng cào.

### Febest (catalog.febest.eu) — dùng được, API JSON công khai, trúng ít
- Hãng phụ tùng. Trang web render bằng JS nhưng có API JSON KHÔNG cần trình duyệt/Firecrawl/key; curl trần chạy được (HTTP 200, không Cloudflare).
- Tra mã OE -> mã Febest + toàn bộ mã OE khác của bài viết:
  `GET https://catalog.febest.eu/api/v3/articles/strict-search?value=<MA_OE>` (header `locale: en`)
  -> `[{name:"MCP-001", description, analogues:[{name:"MD198128", brand:"MITSUBISHI", matched:true}, ...]}]`
  `matched:true` = mã mình hỏi. Không trúng -> HTTP 400 `{"messages":["Not found"]}` hoặc `[]`.
- Kiểm nhanh có mã không: `GET /api/v3/articles/short-search?filter[value]=<MA>` -> `[{sku, brand, analogue}]`.
- Mỗi bài viết trả về mã OE của NHIỀU hãng xe (Toyota, Daihatsu, Mitsubishi, Subaru...). Nối được mã chính hãng <-> mã chính hãng, đúng quy tắc bắc cầu qua `catalog_car_makes`. Mã Febest (MCP-001, 0101-ACV40F) là hãng ngoài: lưu `make='Febest'`, không bắc cầu.
- Tỷ lệ trúng đo 2026-12-07: 3/40 mã Toyota mẫu (7.5%), toàn má phanh 04465-xxxxx. Febest mạnh ở treo/phanh/cao su; không có lọc dầu. 40 mã là mẫu tự chọn, đo lại trên mã thật trong DB trước khi quyết.
- ĐO LẠI TRÊN MÃ THẬT TRONG DB (2026-12-08, 300 mã/mẫu, có fitment, is_for_sale): ngẫu nhiên 2/300 (0.7%); lọc mã phanh/treo 38/300 (12.7%). => seed Febest chỉ nhóm phanh/treo/cao su (xem NGUON_CROSS trong catalog.routes.ts), không seed tất cả.
- CẢNH BÁO strict-search: chỉ trả MẪU ~6 mã NGẪU NHIÊN mỗi bài mỗi lần gọi (cùng 1 mã hỏi, 12 lần ra 148 mã khác nhau). Chạy lại sẽ thêm dòng mới -> không idempotent. Danh sách ĐẦY ĐỦ, ổn định: `GET /api/v3/articles/<TEN_FEBEST>` -> `analogues.oem[]` (vd FERKB-001: 320 mã). worker_cross.mjs gọi strict-search để tìm bài, rồi articles/<tên> để lấy đủ.
- Thử 200 mã thật (2026-12-08): 14 mã có kết quả, 504 dòng vào catalog_oem_codes, chạy lại lần 2 vẫn 504 (idempotent). Dữ liệu thử `febest:cross` đã giữ lại trong DB.
- Chi phí: 0 credit, ~0.3s/mã, chưa thấy giới hạn tốc độ -> nên giữ <=2 req/s.

### Denso (denso-am.eu) — dùng được, CHỈ BUGI, API JSON công khai
- API tìm theo mã OE, curl trần chạy được (không Cloudflare, không key):
  `GET https://www.denso-am.eu/api/v1/search?q=<MA>&country=null` -> `{data:{parts:[{val:"DENSO Spark Plugs: IXEH20TT", url:".../catalog/part/IXEH20TT", part_name}], products:[], other:[]}}`. Không trúng -> `parts:[]`.
- Mã Denso = đuôi `url` (IXEH20TT). Danh sách mã OE ĐẦY ĐỦ của bài KHÔNG có trong JSON; nằm trong `<meta name="description">` của trang `/catalog/part/<MA>`: "...applicable for the CITROËN, DAIHATSU, NISSAN OE makes. Fully compatible with original part numbers 1640078080, 90919-01253, 1N19 18 110". Chưa có link OE theo hãng riêng, chỉ có list số -> hãng của từng số không rõ.
- ĐO (2026-12-08, mã thật trong DB có fitment): tên có spark plug 16/60 (26.7%); ngẫu nhiên 0/100 (0%). Denso trong catalog này chỉ có bugi (kiểm tra thêm nhóm khác chưa làm) -> chỉ seed nhóm bugi.
- ĐÃ TÍCH HỢP (worker_cross.mjs `--nguon denso`, hàm `bocDensoMeta`, test `node scripts/test_cross_denso.mjs`). Chạy thật 100 bugi: 21 trúng (21%), 183 dòng `denso:cross`, chạy lại vẫn 183 (idempotent). 74 dòng make='Denso' (mã Denso), 109 dòng make=NULL (mã OE của hãng xe, hãng không rõ). Cả hai loại KHÔNG bắc cầu (chỉ make thuộc catalog_car_makes mới bắc cầu) -> an toàn, nhưng 109 mã NULL chưa tách được hãng để dùng cho tra chéo chính hãng.
- 0 credit, nên giữ <=2 req/s.

### NGK — LOẠI
- ngk.com là cửa hàng bán lẻ (AWS WAF, curl 405), tìm mã Toyota 90919-01253 ra 0 kết quả; ngksparkplugs.com/part-finder tìm theo xe (ngk.mypartfinder.com), chỉ có PDF cross-reference cho động cơ nhỏ. Không có API tra theo mã OE.

### Aisin — LOẠI
- aisin-europe/aisinaftermarket.eu: trang marketing WordPress, tra cứu nằm ở TecAlliance (web.tecalliance.net/aisin-europe, cổng TecDoc cần đăng ký). aisinaftermarket.com bị 403. aisin.mypartfinder.com là app tìm theo xe, API api.mypartfinder.com cần token OAuth (clientPassID...) -> không công khai; không đụng vào.

### oilfilter-crossreference.com / sparkplug-crossreference.com — DÙNG ĐƯỢC, đã tích hợp (anh quyết định cào, 2026-12-08)
- robots.txt: `User-agent: *` được phép; `Content-Signal: search=yes, ai-train=no, use=reference`; chặn riêng ClaudeBot/CCBot/Bytespider/Diffbot/Amazonbot. Worker dùng User-Agent tự khai `catalog-crossref-worker/1.0` (KHÔNG giả trình duyệt), <=1 req/s/trang. Nếu họ yêu cầu dừng hoặc đổi điều khoản thì dừng ngay.
- URL: `https://www.<oilfilter|sparkplug>-crossreference.com/convert/<HÃNG_XE_HOA>/<MÃ_KHÔNG_GẠCH>`; không có -> HTTP 404. Mã tương đương là link `/convert/<hãng>/<mã>` SAU thẻ `<h1>` (trước h1 là link điều hướng, KHÔNG lấy). curl trần chạy được, không Cloudflare. Sparkplug có hậu tố `_PN` ở tên hãng (DENSO_PN) -> bỏ.
- ĐO TRÊN MÃ THẬT (100 mã/nguồn): bugi 25% (25/100); lọc dầu 64% (64/100) khi chọn đúng lọc dầu. CẢNH BÁO: regex seed cũ `oil filter` bắt cả phụ kiện (UNION/RING/BRACKET FOR OIL FILTER) -> chỉ 2%. Đã sửa `NGUON_CROSS.oilfilter` chỉ lấy lọc dầu thật (FILTER,OIL / CARTRIDGE,OIL FILTER / ELEMENT KIT...). Seed theo TÊN phải kiểm lại bằng cách xem tên mẫu trước khi tin tỷ lệ.
- Hàm bóc `bocCrossRef` (worker_cross.mjs), test `node scripts/test_cross_crossref.mjs`. Chạy: `node worker_cross.mjs --nguon oilfilter|sparkplug --delay 1000`. Seed chỉ toyota/honda/lexus/nissan/mazda (đã kiểm hãng URL).
- Kết quả thử: 2325 dòng oilfilter:cross (89 sp) + 251 dòng sparkplug:cross; chạy lại không tăng (idempotent). Có dòng mang make là HÃNG XE (mazda 26, toyota 19, FORD 20, ... -> bắc cầu được, khớp catalog_car_makes) và phần lớn là hãng phụ tùng (Bosch, NGK, Fram, ... -> không bắc cầu). Make viết thường/lẫn hoa ('mazda','FORD'): chạy `scripts/normalize-oem-make.cjs` khi nạp lớn.
- Oilfilter chỉ 8 mã, bugi 34 mã có sẵn trong kho (is_for_sale) -> giá trị cho tra chéo đến từ mã hãng xe + tên hàng ngoài để khách tham khảo.

### Còn lại chưa khảo sát
Autodoc, eBay Motors. Firecrawl keyless đã chạm giới hạn tốc độ 2026-12-08: dùng curl khi có thể.
