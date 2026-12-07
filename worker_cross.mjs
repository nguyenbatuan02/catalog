/**
 * worker_cross.mjs — cào mã thay thế từ nguồn cross-reference chung (hiện: febest).
 *
 *   node worker_cross.mjs --nguon febest --server http://localhost:3001 --worker-id may-1
 *
 * Mỗi nguồn là 1 hàm trong NGUON: (ma) -> [{ma, hang}] (mảng rỗng = nguồn không có mã này).
 * Febest có API JSON công khai, không cần trình duyệt/key (khảo sát: NOTES.md).
 */
const args = process.argv.slice(2);
const getArg = (k, d) => { const i = args.indexOf('--' + k); return i !== -1 && args[i + 1] ? args[i + 1] : d; };

const NGUON_TEN = getArg('nguon', 'febest');
const SERVER = getArg('server', 'http://localhost:3001').replace(/\/$/, '');
const WORKER = getArg('worker-id', `cross-${Math.random().toString(36).slice(2, 7)}`);
const BATCH = parseInt(getArg('batch', '50'));
const DELAY = parseInt(getArg('delay', '500'));   // ms/mã; Febest: giữ <= 2 req/s
const API = `${SERVER}/api/v1/catalog/crawl/cross`;

const NGUON = {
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
const timMa = NGUON[NGUON_TEN];
if (!timMa) { console.error(`Nguồn không hỗ trợ: ${NGUON_TEN}. Có: ${Object.keys(NGUON).join(', ')}`); process.exit(1); }

const post = (body) => fetch(`${API}/submit`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ nguon: NGUON_TEN, worker_id: WORKER, ...body }),
}).catch(() => {});

console.log(`WORKER CROSS | nguon=${NGUON_TEN} worker=${WORKER} server=${SERVER} lo=${BATCH}`);
let chay = true;
process.on('SIGINT', () => { chay = false; });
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
        const ds = await timMa(it.ma_goc.replace(/[^A-Za-z0-9]/g, ''));
        if (ds.length) co++;
        await post({ ma_goc: it.ma_goc, ma_thay: ds });
      } catch (e) {
        // Báo MỌI lỗi để mã không treo ở 'claimed'; server tự phân loại lỗi mạng/lỗi thật.
        await post({ ma_goc: it.ma_goc, error: String(e.message || e).slice(0, 200) });
      }
      await ngu(DELAY);
    }
    console.log(`Lô ${items.length} mã: ${co} có mã thay thế`);
  } catch (e) {
    console.error('[Worker loop]', e.message);
    await ngu(5000);
  }
}
