import asyncio, re, json
from playwright.async_api import async_playwright

LAT, LNG = -6.2218, 106.8329

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        ctx = await b.new_context(locale="id-ID", viewport={"width": 1280, "height": 900})
        pg = await ctx.new_page()
        await pg.goto(f"https://www.google.com/maps/search/kost/@{LAT},{LNG},16z?hl=id", wait_until="domcontentloaded")
        await pg.wait_for_timeout(4000)
        print("URL", pg.url[:120])
        if "consent" in pg.url:
            print("CONSENT WALL"); await b.close(); return
        feed = pg.locator('div[role="feed"]')
        for _ in range(6):
            await feed.evaluate("e => e.scrollBy(0, 3000)")
            await pg.wait_for_timeout(1500)
        links = await pg.eval_on_selector_all('a[href*="/maps/place/"]', "els => els.map(a => [a.getAttribute('aria-label'), a.href])")
        print("places", len(links))
        for name, href in links[:3]:
            m = re.search(r"!3d(-?[\d.]+)!4d(-?[\d.]+)", href)
            print(name, m.groups() if m else None)
        # open first detail
        name, href = links[0]
        await pg.goto(href, wait_until="domcontentloaded")
        await pg.wait_for_timeout(3500)
        info = await pg.evaluate("""() => {
          const q = s => document.querySelector(s);
          const phone = q('button[data-item-id^="phone:tel:"]');
          const addr = q('button[data-item-id="address"]');
          const imgs = [...document.querySelectorAll('img')].map(i=>i.src).filter(s=>s.includes('googleusercontent'));
          const rating = q('div.F7nice');
          return {title: q('h1')?.innerText, phone: phone?.getAttribute('data-item-id'), addr: addr?.getAttribute('aria-label'),
                  rating: rating?.innerText, imgs: imgs.slice(0,3), cat: q('button.DkEaL')?.innerText};
        }""")
        print(json.dumps(info, ensure_ascii=False, indent=1))
        await b.close()

asyncio.run(main())
