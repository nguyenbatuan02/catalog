"""
vin.py — Tra model_code từ VIN qua PartSouq, dùng undetected_chromedriver
(né được chặn Cloudflare vì giả lập trình duyệt thật).

Dùng độc lập (gõ tay):
    python vin.py

Dùng từ backend (Node spawn subprocess) — truyền VIN qua argv, in ra
ĐÚNG 1 DÒNG JSON cuối cùng để dễ parse, không hỏi input():
    python vin.py JTDBT923291234569
    → {"ok": true, "brand": "TOYOTA", "year": "2007", "name": "YARIS", "model_code": "NCP93L-BEPRKA"}
    hoặc lỗi: {"ok": false, "error": "..."}
"""
import sys
import json
import undetected_chromedriver as uc
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass


def chrome_major():
    """Số phiên bản chính của Chrome đang cài (VD 158), None nếu không đọc được."""
    import os, re, subprocess
    if os.name == "nt":
        try:
            import winreg
            for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
                try:
                    with winreg.OpenKey(root, r"Software\Google\Chrome\BLBeacon") as k:
                        return int(winreg.QueryValueEx(k, "version")[0].split(".")[0])
                except OSError:
                    pass
        except ImportError:
            pass
    for exe in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        try:
            out = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=10).stdout
            m = re.search(r"(\d+)\.", out)
            if m:
                return int(m.group(1))
        except (OSError, subprocess.SubprocessError):
            pass
    return None


def get_model_code(vin: str, log=True) -> dict:
    url = f"https://partsouq.com/en/search/all?q={vin}"
    options = uc.ChromeOptions()
    # Không ghi cứng version_main: Chrome tự cập nhật (152 -> 158 đã làm hỏng tra VIN).
    # Để trống cũng không được — thư viện tải driver bản MỚI NHẤT (159), lệch Chrome
    # đang cài. Nên đọc bản Chrome thật trên máy rồi truyền vào.
    driver = uc.Chrome(options=options, headless=False, version_main=chrome_major())

    try:
        driver.get(url)
        if log:
            print("⏳ Đang chờ redirect...", file=sys.stderr)

        # PartSouq (từ 12/2026) không còn đưa năm/tên/mã model vào URL — URL chỉ
        # còn /catalogs/{brand}/vehicle/vin/{vin}/{id}/. Thông tin nằm ở BẢNG:
        # cột YEAR / MODEL / MODELCODE / DETAILS. Đọc cột theo tên header, không
        # theo vị trí, để PartSouq thêm/bớt cột không làm hỏng.
        WebDriverWait(driver, 60).until(
            lambda d: d.find_elements(By.CSS_SELECTOR, "thead th") and d.find_elements(By.CSS_SELECTOR, "tbody tr td"))

        current_url = driver.current_url
        if log:
            print(f"URL: {current_url}", file=sys.stderr)
        parts = current_url.split("?")[0].split("/")
        brand = parts[parts.index("vehicle") - 1] if "vehicle" in parts else ""

        headers = [th.text.strip().upper() for th in driver.find_elements(By.CSS_SELECTOR, "thead th")]
        rows = []
        for tr in driver.find_elements(By.CSS_SELECTOR, "tbody tr"):
            cells = [td.text.strip() for td in tr.find_elements(By.TAG_NAME, "td")]
            row = {h: cells[i] for i, h in enumerate(headers) if h and i < len(cells)}
            if row.get("MODELCODE"):
                rows.append(row)
        if not rows:
            return {"ok": False, "error": f"Không đọc được bảng kết quả ở {current_url}"}

        r = rows[0]
        # DETAILS: mỗi dòng "Khoá: giá trị" (Engine, Vehicle Grade...), dòng cuối "+3" bỏ qua
        details = {}
        for line in r.get("DETAILS", "").splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                details[k.strip()] = v.strip()

        return {
            "ok": True,
            "vin": vin,
            "brand": brand.upper(),
            "year": r.get("YEAR", ""),
            "name": r.get("MODEL", ""),
            "model_code": r.get("MODELCODE", ""),
            "region": r.get("REGION", ""),
            "details": details,
        }
    except Exception as e:
        return {"ok": False, "error": str(e)}
    finally:
        driver.quit()


if __name__ == "__main__":
    if len(sys.argv) > 1:
        # Gọi từ backend — không hỏi input(), chỉ in JSON kết quả ra stdout.
        vin_arg = sys.argv[1].strip().upper()
        result = get_model_code(vin_arg, log=True)
        print(json.dumps(result, ensure_ascii=False))
    else:
        # Gõ tay để test độc lập
        vin_arg = input("Nhập VIN: ").strip().upper()
        result = get_model_code(vin_arg, log=True)
        print(f"Brand     : {result.get('brand','?')}")
        print(f"Year      : {result.get('year','?')}")
        print(f"Name      : {result.get('name','?')}")
        print(f"Model code: {result.get('model_code','?')}")
        if not result.get("ok"):
            print(f"Lỗi: {result.get('error')}")
