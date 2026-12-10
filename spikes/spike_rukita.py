import httpx, re, json, sys

H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36"}
url = sys.argv[1] if len(sys.argv) > 1 else "https://www.rukita.co/en/place/smart-cipete"
r = httpx.get(url, headers=H, follow_redirects=True, timeout=30)
print(r.status_code, len(r.text))
m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', r.text, re.S)
if m:
    d = json.loads(m.group(1))
    pp = d["props"]["pageProps"]
    print(list(pp.keys())[:30])
    print(json.dumps(pp, ensure_ascii=False)[:3000])
else:
    for pat in ["latitude", "lat", "price"]:
        i = r.text.find(pat)
        print(pat, i, r.text[max(0, i - 200): i + 300] if i >= 0 else "")
