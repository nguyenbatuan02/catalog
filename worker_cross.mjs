/**
 * worker_cross.mjs — cào mã thay thế từ nguồn cross-reference chung (hiện: febest).
 *
 *   node worker_cross.mjs --nguon febest --server http://localhost:3001 --worker-id may-1
 *
 * Mỗi nguồn là 1 hàm trong NGUON: (ma) -> [{ma, hang}] (mảng rỗng = nguồn không có mã này).
 * Febest có API JSON công khai, không cần trình duyệt/key (khảo sát: NOTES.md).
 * Amayama bị Cloudflare chặn fetch → cần Chrome mở tay (--remote-debugging-port=9222), như
 * worker_substitutes.mjs. Nguồn nào đặt `.canTrinhDuyet = true` thì worker nối CDP và đưa `page` vào ctx.
 */
const args = process.argv.slice(2);
const getArg = (k, d) => { const i = args.indexOf('--' + k); return i !== -1 && args[i + 1] ? args[i + 1] : d; };

const NGUON_TEN = getArg('nguon', 'febest');
const SERVER = getArg('server', 'http://localhost:3001').replace(/\/$/, '');
const WORKER = getArg('worker-id', `cross-${Math.random().toString(36).slice(2, 7)}`);
const BATCH = parseInt(getArg('batch', '50'));
const DELAY = parseInt(getArg('delay', '500'));   // ms/mã; Febest: giữ <= 2 req/s
const API = `${SERVER}/api/v1/catalog/crawl/cross`;

const CDP_URL = getArg('cdp', 'http://127.0.0.1:9222');

// Bóc HTML trang part Amayama (hàm THUẦN — test được không cần mạng).
// Hai khối: j_partOriginalReplacements (mã chính hãng thay thế) và j_partNonOriginalReplacements
// (hàng ngoài). Link dạng /en/part/<slug-hang>/<ma>. Khối 1 nằm trước khối 2 trong HTML.
function bocAmayama(html) {
  const a = html.indexOf('j_partOriginalReplacements');
  const b = html.indexOf('j_partNonOriginalReplacements');
  if (a < 0 && b < 0) return [];
  const cuoi = b >= 0 ? html.indexOf('Compatibility', b) : -1;
  const khoi = [];
  if (a >= 0) khoi.push([html.slice(a, b > a ? b : a + 60000), 'chinh-hang']);
  if (b >= 0) khoi.push([html.slice(b, cuoi > b ? cuoi : b + 80000), 'hang-ngoai']);
  const out = [], thay = new Set();
  // DOM thật từ Chrome dùng link TƯƠNG ĐỐI (/en/part/toyota/9091510009), HTML do Firecrawl trả về
  // dùng URL đầy đủ → chấp nhận cả hai. Đuôi " bắt buộc ngay sau mã: loại /diagrams, #info...
  const re = /href="(?:https:\/\/www\.amayama\.com)?\/en\/part\/([a-z0-9-]+)\/([a-z0-9]+)"/gi;
  for (const [doan] of khoi) {
    let m;
    while ((m = re.exec(doan))) {
      const k = m[1].toLowerCase() + '/' + m[2].toLowerCase();
      if (thay.has(k)) continue;
      thay.add(k);
      out.push({ ma: m[2].toUpperCase(), hang: m[1].toLowerCase() });
    }
  }
  return out;
}

// Denso: mã OE đầy đủ của 1 bugi nằm trong <meta name="description"> của trang chi tiết:
// "...applicable for the CITROËN, DAIHATSU OE makes. Fully compatible with original part numbers
//  1640078080, 90919-01253, 1N19 18 110". Hàm THUẦN, test không cần mạng.
// Hãng của từng số KHÔNG có trong trang → trả hang:null (chỉ tên hãng chung ở câu "applicable for").
function bocDensoMeta(html) {
  const m = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  if (!m) return [];
  const t = m[1].match(/original part numbers\s+(.+?)\.?$/i);
  if (!t) return [];
  return t[1].split(',').map((x) => x.trim()).filter((x) => x.length >= 4 && /[0-9]/.test(x));
}

// oilfilter-crossreference.com / sparkplug-crossreference.com (cùng một mẫu trang, cùng tác giả).
// Trang /convert/<HÃNG_XE>/<MÃ> liệt kê mã tương đương dạng link /convert/<hãng>/<mã> SAU thẻ <h1>.
// robots.txt: User-agent * được phép, Content-Signal search=yes, ai-train=no, use=reference; chặn riêng
// ClaudeBot/CCBot/Bytespider... -> dùng User-Agent tự khai (không giả trình duyệt), <=1 req/s.
// Hàm THUẦN, test không cần mạng. `_PN` là hậu tố của sparkplug (DENSO_PN → Denso).
function bocCrossRef(html) {
  const i = html.search(/<h1[^>]*>/);
  if (i < 0) return [];
  const out = [], thay = new Set();
  for (const m of html.slice(i).matchAll(/href="\/convert\/([^\/"]+)\/([^"]+)"/g)) {
    let hang, ma;
    try { hang = decodeURIComponent(m[1]); ma = decodeURIComponent(m[2]); } catch { continue; }
    hang = hang.replace(/_PN$/i, '').replace(/-/g, ' ').trim();
    const k = hang.toLowerCase() + '/' + ma.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!ma || thay.has(k)) continue;
    thay.add(k);
    out.push({ ma, hang });
  }
  return out;
}
const UA_CROSS = 'catalog-crossref-worker/1.0';
const crossRef = (domain) => async (ma, { hang }) => {
  if (!hang) throw new Error('thieu hang (chay lai seed)');
  const r = await fetch(`https://${domain}/convert/${encodeURIComponent(hang.toUpperCase())}/${encodeURIComponent(ma)}`,
    { headers: { 'User-Agent': UA_CROSS }, signal: AbortSignal.timeout(25000) });
  if (r.status === 404) return [];                        // mã không có trong nguồn
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const goc = ma.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return bocCrossRef(await r.text()).filter((x) => x.ma.replace(/[^A-Za-z0-9]/g, '').toUpperCase() !== goc);
};

const NGUON = {
  oilfilter: crossRef('www.oilfilter-crossreference.com'),
  sparkplug: crossRef('www.sparkplug-crossreference.com'),

  async denso(ma) {
    const H = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
    const r = await fetch('https://www.denso-am.eu/api/v1/search?country=null&q=' + encodeURIComponent(ma),
      { headers: H, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const parts = (await r.json())?.data?.parts || [];
    const out = [], thay = new Set();
    for (const p of parts) {
      const ten = String(p.url || '').split('/').pop();        // IXEH20TT
      if (!ten) continue;
      out.push({ ma: ten, hang: 'Denso' });                    // mã Denso = hãng ngoài
      const d = await fetch(p.url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
      if (!d.ok) throw new Error(`HTTP ${d.status}`);
      for (const so of bocDensoMeta(await d.text())) {
        const k = so.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        if (k && !thay.has(k)) { thay.add(k); out.push({ ma: so, hang: null }); }
      }
    }
    return out;
  },

  async amayama(ma, { hang, page }) {
    if (!hang) throw new Error('thieu hang (hang doi cu: chay lai seed amayama)');
    await page.goto(`https://www.amayama.com/en/part/${hang}/${ma.toLowerCase()}`,
      { waitUntil: 'domcontentloaded', timeout: 30000 });
    // Đợi Cloudflare như worker_substitutes.mjs
    for (let i = 0; i < 15; i++) {
      if (!/just a moment|attention required|checking your browser/i.test(await page.title())) break;
      await page.waitForTimeout(1500);
    }
    if (/just a moment|attention required|checking your browser/i.test(await page.title())) throw new Error('CAPTCHA_BLOCKED');
    const html = await page.content();
    const tuMa = ma.toUpperCase();
    // Bỏ chính mã gốc; hang trong DB là slug (toyota) → ghi hoa chữ đầu cho khớp catalog_car_makes
    return bocAmayama(html).filter((x) => x.ma !== tuMa).map((x) => ({ ma: x.ma, hang: x.hang.replace(/(^|-)([a-z])/g, (_, p, c) => (p ? ' ' : '') + c.toUpperCase()) }));
  },

  async febest(ma) {
    const u = 'https://catalog.febest.eu/api/v3/articles/strict-search?value=' + encodeURIComponent(ma);
    const r = await fetch(u, { headers: { locale: 'en' }, signal: AbortSignal.timeout(20000) });
    if (r.status === 400) return [];                       // {"messages":["Not found"]}
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const bai = await r.json();
    const out = [];
    for (const b of Array.isArray(bai) ? bai : []) {
      if (!(b.analogues || []).some((a) => a.matched)) continue;   // chỉ bài chứa đúng mã mình hỏi
      out.push({ ma: b.name, hang: 'Febest' });                    // mã Febest = hãng ngoài
      // strict-search chỉ trả MẪU ~6 mã NGẪU NHIÊN mỗi lần (chạy lại ra tập khác → dữ liệu
      // không ổn định). Danh sách ĐẦY ĐỦ và ổn định nằm ở articles/<tên> (vd 320 mã).
      const d = await fetch('https://catalog.febest.eu/api/v3/articles/' + encodeURIComponent(b.name),
        { headers: { locale: 'en' }, signal: AbortSignal.timeout(20000) });
      if (!d.ok) throw new Error(`HTTP ${d.status}`);
      for (const a of (await d.json()).analogues?.oem || []) if (a.name) out.push({ ma: a.name, hang: a.brand || null });
    }
    return out;
  },
};
NGUON.amayama.canTrinhDuyet = true;
const timMa = NGUON[NGUON_TEN];
if (!timMa) { console.error(`Nguồn không hỗ trợ: ${NGUON_TEN}. Có: ${Object.keys(NGUON).join(', ')}`); process.exit(1); }

const post = (body) => fetch(`${API}/submit`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ nguon: NGUON_TEN, worker_id: WORKER, ...body }),
}).catch(() => {});

// Nguồn cần trình duyệt: nối Chrome người dùng mở tay qua CDP (Playwright tự mở bị Cloudflare chặn,
// xem worker_substitutes.mjs). Một tab, mở lại nếu chết.
let page = null, dongTrinhDuyet = async () => {};
if (timMa.canTrinhDuyet) {
  const { chromium } = await import('playwright');
  const br = await chromium.connectOverCDP(CDP_URL).catch(() => {
    console.error(`[LỖI] Không nối được Chrome ${CDP_URL}. Mở: chrome.exe --remote-debugging-port=9222 --user-data-dir=C:\chrome-cao`);
    process.exit(1);
  });
  const ctx = br.contexts()[0] || await br.newContext();
  page = await ctx.newPage();
  dongTrinhDuyet = async () => { await page.close().catch(() => {}); };
  process.on('exit', () => { page.close().catch(() => {}); });
}

console.log(`WORKER CROSS | nguon=${NGUON_TEN} worker=${WORKER} server=${SERVER} lo=${BATCH}`);
let chay = true;
process.on('SIGINT', async () => { chay = false; await dongTrinhDuyet(); process.exit(0); });
const ngu = (ms) => new Promise((r) => setTimeout(r, ms));

while (chay) {
  try {
    const c = await fetch(`${API}/claim?nguon=${NGUON_TEN}&worker_id=${encodeURIComponent(WORKER)}&limit=${BATCH}`);
    if (!c.ok) { console.error(`[Server ${c.status}] thử lại sau 10s`); await ngu(10000); continue; }
    const { items = [] } = await c.json();
    if (!items.length) { console.log('[Hết việc] đợi 30s'); await ngu(30000); continue; }

    let co = 0;
    for (const it of items) {
      if (!chay) break;
      try {
        const ds = await timMa(it.ma_goc.replace(/[^A-Za-z0-9]/g, ''), { hang: it.hang, page });
        if (ds.length) co++;
        await post({ ma_goc: it.ma_goc, ma_thay: ds });
      } catch (e) {
        // Báo MỌI lỗi để mã không treo ở 'claimed'; server tự phân loại lỗi mạng/lỗi thật.
        await post({ ma_goc: it.ma_goc, error: String(e.message || e).slice(0, 200) });
        if (e.message === 'CAPTCHA_BLOCKED') {
          console.warn('[CẢNH BÁO] Dính CAPTCHA — vào cửa sổ Chrome giải, đợi 15s');
          await ngu(15000);
        }
        // Trình duyệt chết thì mọi mã sau đều lỗi theo: dừng để vòng ngoài khởi động lại.
        if (/has been closed|Page crashed|Target (page|closed)/i.test(e.message)) { chay = false; break; }
      }
      await ngu(DELAY);
    }
    console.log(`Lô ${items.length} mã: ${co} có mã thay thế`);
  } catch (e) {
    console.error('[Worker loop]', e.message);
    await ngu(5000);
  }
}
