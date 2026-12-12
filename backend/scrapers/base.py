import random
import time

import httpx

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
CACHE_TTL_S = 7 * 24 * 3600


class Blocked(Exception):
    """Raised when a site shows a CAPTCHA, consent wall or block page. We stop instead of bypassing."""


def polite_sleep(lo=0.8, hi=2.0):
    time.sleep(random.uniform(lo, hi))


def http_client():
    return httpx.Client(headers={"User-Agent": UA, "Accept-Language": "id-ID,id;q=0.9,en;q=0.8"},
                        follow_redirects=True, timeout=30)


def check_block(text: str, url: str = ""):
    low = text[:20000].lower()
    if "consent.google" in url or "/sorry/" in url or "unusual traffic" in low or "captcha" in low and "recaptcha" not in low:
        raise Blocked(f"Situs memblokir atau minta verifikasi: {url[:80]}")


def checked_html(response):
    if response.status_code == 429:
        raise Blocked("Batas permintaan tercapai. Coba lagi nanti.")
    check_block(response.text, str(response.url))
    return response.raise_for_status().text
