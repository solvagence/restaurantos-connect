"""
Full end-to-end check of the customer site and every admin console module against a running API.
Start a fresh server first (pnpm --filter @ros/api start:node on an empty local database), then:
    BASE_URL=http://127.0.0.1:8787 python e2e/full_e2e.py
Covers: settings, menu (dish, photo, category, add-on, duplicate, archive, delete, bulk, reorder), offers and SEO,
inventory, guest OTP sign-in and orders, kitchen flow, refunds, bookings, guests, reports, dashboard pause,
preview, discard, rollback, staff and roles, audit, and guest privacy export and deletion.
Each check is recorded; failures do not stop the run. Exit code 1 if anything failed.
"""
import asyncio, os, re, sys, json, struct, zlib
from playwright.async_api import async_playwright

B = os.environ.get('BASE_URL', 'http://127.0.0.1:8787')
RESULTS = []
SHOTS = os.environ.get('SHOTS', '/tmp/e2e_shots')
os.makedirs(SHOTS, exist_ok=True)


def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok), str(detail)[:200]))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  -> {detail}'), flush=True)


async def step(name, page, coro):
    try:
        await coro
    except Exception as e:  # noqa: BLE001
        check(name + ' (step error)', False, repr(e).split('\n')[0])
        try:
            await page.screenshot(path=f'{SHOTS}/{re.sub(r"[^a-z0-9]+", "_", name.lower())}.png')
        except Exception:
            pass


def png_bytes():
    """A tiny valid PNG for the photo upload test."""
    raw = b''.join(b'\x00' + b'\xc8\x8a\x2a' * 8 for _ in range(8))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 8, 8, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


async def api(page, method, path, body=None, token=None):
    h = {'content-type': 'application/json'}
    if token:
        h['authorization'] = 'Bearer ' + token
    r = await page.request.fetch(B + '/api/v1' + path, method=method, headers=h, data=json.dumps(body) if body is not None else None)
    try:
        return r.status, await r.json()
    except Exception:
        return r.status, await r.text()


async def admin_login(a, who, pin):
    await a.goto(B + '/admin.html')
    await a.wait_for_selector('.a-who button')
    await a.locator('.a-who button', has_text=who).click()
    await a.fill('#pin', pin)
    await a.click('button:has-text("Sign in")')
    await a.wait_for_timeout(800)
    if await a.locator('#otp').count():
        txt = await a.locator('.a-login-form small').inner_text()
        code = re.search(r'\d{6}', txt).group(0)
        await a.fill('#otp', code)
        await a.click('button:has-text("Verify")')
    await a.wait_for_selector('.a-nav', timeout=15000)
    await a.wait_for_timeout(600)


async def nav(a, label):
    await a.locator('.a-nav button', has_text=label).first.click()
    await a.wait_for_timeout(500)


async def sign_out(a):
    await a.keyboard.press('Escape')
    await a.click('button[aria-label="Sign out"]')
    await a.wait_for_selector('.a-who button')


async def publish(a, note):
    await nav(a, 'Publishing')
    await a.fill('input[aria-label="Publish note"]', note)
    await a.click('.a-card button.gold:has-text("Publish")')
    await a.click('.a-confirm button:has-text("Publish now")')
    await a.wait_for_timeout(1500)


async def close_all(s):
    for _ in range(4):
        if not await s.locator('[role=dialog], [role=alertdialog]').count():
            return
        await s.keyboard.press('Escape')
        await s.wait_for_timeout(250)


async def site_reload(s):
    await s.reload()
    await s.wait_for_selector('.m-card', timeout=15000)
    await s.wait_for_timeout(500)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True)
        errors = []
        ctx.set_default_timeout(8000)
        s = await ctx.new_page()   # customer site
        a = await ctx.new_page()   # admin console
        for pg, tag in ((s, 'SITE'), (a, 'ADMIN')):
            pg.on('pageerror', lambda e, t=tag: errors.append(f'{t} pageerror: {e}'))
            pg.on('console', lambda m, t=tag: m.type == 'error' and '404' not in m.text and '401' not in m.text and '409' not in m.text and '403' not in m.text and errors.append(f'{t} console: {m.text[:160]}'))
        await a.add_init_script('window.__prints = 0; window.print = () => { window.__prints++; };')

        await s.goto(B + '/')
        await s.evaluate("localStorage.setItem('ib2_consent','true')")
        await site_reload(s)
        base_cards = await s.locator('.m-card').count()
        check('site loads menu from API', base_cards > 30, base_cards)

        # ------------------------------------------------------------ owner: sign-in with two-step
        await step('owner sign-in', a, admin_login(a, 'Restaurant Owner', '1111'))
        navs = await a.locator('.a-nav button').count()
        check('owner sees all 11 modules', navs == 11, navs)

        # ------------------------------------------------------------ settings -> publish -> site
        async def settings():
            await nav(a, 'Settings')
            await a.locator('.a-field:has(label:has-text("Minimum order")) input').fill('149')
            await a.locator('.a-field:has(label:has-text("Delivery fee")) input').fill('30')
            await a.click('.a-page-h button:has-text("Save to draft")')
            await a.wait_for_timeout(800)
            await nav(a, 'Publishing')
            diff = await a.locator('.a-diff').inner_text()
            check('publishing shows the settings change', 'Store settings' in diff, diff[:120])
            await publish(a, 'Charges update')
            st, cat = await api(s, 'GET', '/catalog')
            check('settings published to the API', cat['catalog']['settings']['minOrder'] == 149 and cat['catalog']['settings']['deliveryFee'] == 30, cat['catalog']['settings'])
        await step('settings', a, settings())

        # ------------------------------------------------------------ menu: create, edit, duplicate, archive, delete, bulk, categories, add-ons, photo
        async def menu():
            await nav(a, 'Menu')
            await a.click('button:has-text("New dish")')
            d = a.locator('.a-drawer')
            await d.locator('.a-field:has(label:has-text("Dish name")) input').fill('Test Haleem')
            await d.locator('.a-field:has(label:has-text("Description")) textarea').fill('Slow-cooked wheat and mutton, finished with fried onions.')
            await d.locator('input[aria-label="Portion 1 label"]').fill('Bowl')
            await d.locator('input[aria-label="Portion 1 price in rupees"]').fill('249')
            await d.locator('button[role=switch][aria-label="Show on site"]').click()
            await d.locator('button.a-chip', has_text='Chef').first.click()
            await d.locator('.a-field:has(label:has-text("हिन्दी name")) input').fill('टेस्ट हलीम')
            # photo upload
            async with a.expect_file_chooser() as fc:
                await d.locator('label:has-text("Upload a photograph")').click()
            chooser = await fc.value
            await chooser.set_files({'name': 'haleem.png', 'mimeType': 'image/png', 'buffer': png_bytes()})
            await a.wait_for_timeout(1200)
            await d.locator('button:has-text("Save to draft")').click()
            await a.wait_for_timeout(1000)
            rows = await a.locator('.a-table tbody tr', has_text='Test Haleem').count()
            check('new dish appears in the menu table', rows == 1, rows)
            # edit price
            await a.click('button[aria-label="Edit Test Haleem"]')
            await a.locator('.a-drawer input[aria-label="Portion 1 price in rupees"]').fill('259')
            await a.locator('.a-drawer button:has-text("Save to draft")').click()
            await a.wait_for_timeout(800)
            # duplicate, archive and permanently delete the copy
            await a.click('button[aria-label="Edit Test Haleem"]')
            await a.locator('.a-drawer button:has-text("Duplicate")').click()
            await a.wait_for_timeout(800)
            check('duplicate creates a copy', await a.locator('.a-table tbody tr', has_text='Test Haleem (copy)').count() == 1)
            await a.click('button[aria-label="Archive Test Haleem (copy)"]')
            await a.wait_for_timeout(600)
            await a.locator('.a-seg button', has_text='Archived').click()
            await a.click('button[aria-label="Delete Test Haleem (copy) permanently"]')
            await a.click('.a-confirm button:has-text("Delete permanently")')
            await a.wait_for_timeout(600)
            check('archived copy deleted permanently', await a.locator('.a-table tbody tr', has_text='Test Haleem (copy)').count() == 0)
            await a.locator('.a-seg button', has_text='Current').click()
            # bulk deactivate then activate two dishes
            boxes = a.locator('.a-table tbody tr input[type=checkbox]')
            await boxes.nth(1).check(); await boxes.nth(2).check()
            await a.click('.a-bulk button:has-text("Deactivate")')
            await a.wait_for_timeout(600)
            await boxes.nth(1).check(); await boxes.nth(2).check()
            await a.click('.a-bulk button:has-text("Activate")')
            await a.wait_for_timeout(600)
            # reorder
            first = (await a.locator('.a-table tbody tr .a-dish b').first.inner_text()).strip()
            await a.locator('.a-table tbody tr').first.locator('button[aria-label^="Move"][aria-label$="down"]').click()
            await a.wait_for_timeout(600)
            second = (await a.locator('.a-table tbody tr .a-dish b').nth(1).inner_text()).strip()
            check('reorder moves a dish down', first == second, (first, second))
            # categories
            await a.locator('.a-tabs button', has_text='Categories').click()
            await a.click('button:has-text("New category")')
            await a.locator('.a-drawer .a-field:has(label:has-text("Name (English)")) input').fill('Chef Specials')
            await a.locator('.a-drawer button:has-text("Save to draft")').click()
            await a.wait_for_timeout(600)
            check('new category added', await a.locator('.a-list li', has_text='Chef Specials').count() == 1)
            # add-ons
            await a.locator('.a-tabs button', has_text='Add-ons').click()
            await a.locator('.a-card-act button:has-text("Add")').click()
            await a.locator('input[aria-label="Add-on name"]').last.fill('Extra Salan')
            await a.locator('input[aria-label="Price"]').last.fill('25')
            await a.locator('.a-card-act button:has-text("Save to draft")').click()
            await a.wait_for_timeout(800)
            await publish(a, 'New dish, category and add-on')
            st, cat = await api(s, 'GET', '/catalog')
            dish = next((x for x in cat['catalog']['menu'] if x['name'] == 'Test Haleem'), None)
            check('dish published with price, tag and Hindi name', dish and dish['portions'][0][1] == 259 and dish['tr']['hi']['name'] == 'टेस्ट हलीम' and dish['active'], dish)
            check('photo uploaded to media storage', dish and dish['image'] and dish['image'].startswith('/media/'), dish and dish['image'])
            if dish and dish['image']:
                r = await s.request.get(B + dish['image'])
                check('uploaded photo is served', r.status == 200 and r.headers['content-type'] == 'image/png', r.status)
            check('category and add-on published', any(c['label'] == 'Chef Specials' for c in cat['catalog']['categories']) and any(x['name'] == 'Extra Salan' for x in cat['catalog']['addons']))
            await s.wait_for_timeout(1200)
            names = await s.evaluate("[...document.querySelectorAll('.m-card h3')].map(x=>x.textContent)")
            check('new dish appears on the open site without reload', 'Test Haleem' in names, len(names))
        await step('menu', a, menu())

        # ------------------------------------------------------------ offers: coupon, banner, announcement, SEO
        async def offers():
            await nav(a, 'Offers')
            await a.click('button:has-text("New coupon")')
            d = a.locator('.a-drawer')
            await d.locator('.a-field:has(label:has-text("Code")) input').fill('TEST25')
            await d.locator('.a-field:has(label:has-text("Type")) select').select_option('flat')
            await d.locator('.a-field:has(label:has-text("Rupees off")) input').fill('25')
            await d.locator('.a-field:has(label:has-text("Minimum order")) input').fill('299')
            await d.locator('label.a-check:has-text("Active") input').check()
            await d.locator('button:has-text("Save to draft")').click()
            await a.wait_for_timeout(700)
            check('coupon added', await a.locator('.a-table tbody tr', has_text='TEST25').count() == 1)
            await a.locator('.a-tabs button', has_text='Offer banners').click()
            await a.click('button:has-text("New banner")')
            d = a.locator('.a-drawer')
            await d.locator('.a-field:has(label:has-text("Coupon")) select').select_option('TEST25')
            await d.locator('.a-field:has(label:has-text("Headline")) input').first.fill('Flat 25 off')
            await d.locator('.a-field:has(label:has-text("Supporting line")) input').fill('On orders above 299')
            await d.locator('button:has-text("Save to draft")').click()
            await a.wait_for_timeout(600)
            await a.locator('.a-hero', has_text='Flat 25 off').locator('button[role=switch]').click()
            await a.wait_for_timeout(600)
            await a.locator('.a-tabs button', has_text='Announcement bar').click()
            await a.locator('.a-card-act button:has-text("Add line")').click()
            await a.locator('.a-list li input.a-in').last.fill('Test announcement: haleem is here')
            await a.locator('.a-card-act button:has-text("Save to draft")').click()
            await a.wait_for_timeout(600)
            await a.locator('.a-tabs button', has_text='Search listing').click()
            await a.locator('.a-field:has(label:has-text("Page title")) input').fill('Imperial Biryani | Test title')
            await a.locator('.a-card-act button:has-text("Save to draft")').click()
            await a.wait_for_timeout(800)
            await publish(a, 'Offers and SEO')
            st, cat = await api(s, 'GET', '/catalog')
            c = cat['catalog']
            check('coupon, banner, announcement and SEO published',
                  any(x['code'] == 'TEST25' and x['active'] for x in c['coupons'])
                  and any(o['title'] == 'Flat 25 off' and o['active'] for o in c['offers'])
                  and any('haleem is here' in x['text'] for x in c['announcements'])
                  and c['settings']['seo']['title'] == 'Imperial Biryani | Test title')
            await site_reload(s)
            check('site shows the new title', (await s.title()) == 'Imperial Biryani | Test title', await s.title())
            check('site shows the new offer banner', 'Flat 25 off' in await s.inner_text('body'))
        await step('offers', a, offers())

        # ------------------------------------------------------------ inventory
        async def inventory():
            await nav(a, 'Inventory')
            await a.fill('input[aria-label="Opening stock for Test Haleem"]', '3')
            await a.fill('input[aria-label="Wastage for Test Haleem"]', '1')
            await a.click('button:has-text("Save stock")')
            await a.wait_for_timeout(1200)
            st, av = await api(s, 'GET', '/availability')
            hid = next(k for k, v in av['stock'].items() if v.get('open') == 3)
            check('stock saved: 3 opening, 1 wasted, 2 left', av['dishes'][hid]['left'] == 2, av['dishes'][hid])
            await s.wait_for_timeout(1000)
            card = s.locator('.m-card', has_text='Test Haleem')
            check('site shows "Only 2 left today" live', 'Only 2 left' in await card.inner_text(), await card.inner_text())
            target = (await a.locator('.a-table tbody tr .a-dish b').first.inner_text()).strip()
            await a.locator('.a-table tbody tr').first.locator('button[role=switch]').click()
            await a.wait_for_timeout(1500)
            sold = await s.evaluate("[...document.querySelectorAll('.m-card.sold h3')].map(x=>x.textContent)")
            check('manual sold-out shows on the site live', target in sold, (target, sold))
            await a.locator('.a-table tbody tr').first.locator('button[role=switch]').click()
            await a.wait_for_timeout(1200)
            async with a.expect_download() as dl:
                await a.click('.a-page-h button:has-text("CSV")')
            check('inventory CSV downloads', (await dl.value).suggested_filename.endswith('.csv'))
        await step('inventory', a, inventory())

        # ------------------------------------------------------------ guest: sign-in, favourite, order with coupon, points, saved address, booking
        state = {}
        async def guest():
            await s.click('button.signin')
            au = s.locator('.auth')
            await au.locator('input').first.fill('9812345678')
            await au.locator('button:has-text("Send OTP")').click()
            await s.wait_for_timeout(800)
            code = re.search(r'\d{6}', await au.locator('.demo-note').inner_text()).group(0)
            await au.locator('input.otp').fill(code)
            await au.locator('button:has-text("Verify")').click()
            await s.wait_for_timeout(800)
            await au.locator('input').first.fill('Sana Ansari')
            await au.locator('button.btn.emerald').last.click()
            await s.wait_for_timeout(1200)
            check('guest registered and signed in', await s.locator('button.avatar').count() == 1)
            # favourite
            await s.locator('.m-card', has_text='Test Haleem').locator('button[aria-pressed]').first.click()
            await s.wait_for_timeout(800)
            # add items: Test Haleem + others
            await s.locator('.m-card', has_text='Test Haleem').locator('button[aria-label^="Add "]').click()
            single = s.locator('.m-card:not(.sold) button[aria-label^="Add "]:not([aria-label*="choose portion"])')
            await single.nth(1).click(); await s.wait_for_timeout(300)
            await single.nth(2).click(); await s.wait_for_timeout(300)
            await s.locator('.cart-btn').first.click(); await s.wait_for_timeout(500)
            await s.locator('.coupon input').fill('TEST25')
            await s.locator('.coupon button').click()
            await s.wait_for_timeout(1000)
            check('coupon TEST25 applies in the cart', 'TEST25' in await s.locator('.bill, .cart, [role=dialog]').first.inner_text())
            await s.locator('.sticky-cta').click(); await s.wait_for_timeout(500)
            co = s.locator('.checkout')
            await co.locator('button:has-text("Delivery")').first.click()
            await co.locator('textarea').first.fill('House 12, Line Bazar Road, Kishanganj')
            await co.locator('input[maxlength="6"]').first.fill('855107')
            await co.locator('button:has-text("Continue")').first.click(); await s.wait_for_timeout(600)
            await co.locator('label.pts input').check()
            await co.locator('label.pm:has-text("UPI") input').check()
            await co.locator('button.btn.emerald.lg').last.click()
            await s.wait_for_timeout(3000)
            t = await s.evaluate("document.querySelector('[role=dialog]')?.innerText || ''")
            m = re.search(r'IB-\d{5}', t)
            check('guest order placed and tracking opens', bool(m), t[:120])
            state['order'] = m.group(0) if m else None
            st, _ = await api(s, 'GET', '/me/orders')  # no bearer token: must be refused
            check('my orders needs sign-in on the API', st == 401, st)
            await s.keyboard.press('Escape'); await s.wait_for_timeout(300)
        await step('guest order', s, guest())

        async def guest_checks():
            await close_all(s)
            o_id = state.get('order')
            # admin view of the order to verify coupon, points and address
            await nav(a, 'Orders')
            await a.locator('.a-tabs button', has_text='All orders').click()
            await a.wait_for_timeout(500)
            row = a.locator('.a-table tbody tr', has_text=o_id)
            check('order is listed in the console', await row.count() == 1, o_id)
            await row.locator('button', has_text=o_id).click()
            await a.wait_for_timeout(500)
            dtxt = await a.locator('.a-drawer').inner_text()
            check('order has coupon TEST25 and points used', 'TEST25' in dtxt and 'Crown Points used' in dtxt, dtxt[:300])
            await a.keyboard.press('Escape')
            # account: orders, addresses, favourites
            await s.click('button.avatar'); await s.wait_for_timeout(600)
            acc = await s.locator('[role=dialog]').inner_text()
            check('account lists the order', o_id in acc, acc[:120])
            await s.locator('.seg.four button', has_text='Addresses').click(); await s.wait_for_timeout(300)
            check('address saved at checkout', 'Line Bazar' in await s.locator('[role=dialog]').inner_text())
            await s.keyboard.press('Escape')
        await step('guest checks', s, guest_checks())

        async def booking():
            await close_all(s)
            await s.click('header button:has-text("Reserve")')
            r = s.locator('.reserve, [role=dialog]').last
            await s.wait_for_timeout(400)
            await r.locator('input[type=date]').fill('2026-12-31')
            tsel = r.locator('select')
            if await tsel.count():
                await tsel.first.select_option(index=2)
            await r.locator('button:has-text("Request table")').click()
            await s.wait_for_timeout(1200)
            check('table booking sent', 'Ref BK-' in await s.inner_text('body') or 'BK-' in await s.inner_text('body'))
        await step('guest booking', s, booking())

        # ------------------------------------------------------------ orders: kitchen flow, rider, print, refund, reject, cancel, auto-accept, CSV
        async def orders():
            o_id = state['order']
            await nav(a, 'Orders')
            await a.locator('.a-tabs button', has_text='Live board').click()
            await a.locator('.a-ticket', has_text=o_id).click()
            await a.locator('.a-drawer button:has-text("Accept order")').click()
            await a.wait_for_timeout(800)
            await a.locator('.a-drawer button.a-chip', has_text='Arif').click()
            await a.wait_for_timeout(800)
            for _ in range(3):
                await a.locator('.a-drawer button.a-btn.gold').click()
                await a.wait_for_timeout(700)
            await a.locator('.a-drawer button:has-text("KOT")').click()
            await a.locator('.a-drawer button:has-text("Invoice")').click()
            await a.wait_for_timeout(500)
            check('KOT and invoice print', await a.evaluate('window.__prints') == 2, await a.evaluate('window.__prints'))
            await a.locator('.a-drawer button:has-text("Start a refund")').click()
            await a.locator('.a-drawer .a-field:has(label:has-text("Amount")) input').fill('20')
            await a.locator('.a-drawer button:has-text("Issue refund")').click()
            await a.wait_for_timeout(1000)
            st, o = await api(s, 'GET', f'/orders/{o_id}?t=' + await s.evaluate(f"JSON.parse(localStorage.getItem('ib2_tracked')||'[]').find(x=>x.id==='{o_id}')?.t || ''"))
            o = o.get('order', {}) if isinstance(o, dict) else {}
            check('order delivered with rider and partial refund', o.get('stage') == 4 and o.get('rider') == 'Arif' and (o.get('refund') or {}).get('amount') == 20, {k: o.get(k) for k in ('stage', 'rider', 'refund')})
            await a.keyboard.press('Escape')
            # site tracking shows delivered
            await s.wait_for_timeout(1500)
            # test order -> reject
            await a.click('button:has-text("Test order")'); await a.wait_for_timeout(1000)
            await a.locator('.a-ticket.new').first.click()
            await a.locator('.a-drawer select[aria-label="Rejection reason"]').select_option('Kitchen at capacity')
            await a.locator('.a-drawer button:has-text("Reject")').click(); await a.wait_for_timeout(900)
            await a.keyboard.press('Escape')
            # test order -> cancel after accept
            await a.click('button:has-text("Test order")'); await a.wait_for_timeout(1000)
            await a.locator('.a-ticket.new').first.click()
            await a.locator('.a-drawer button:has-text("Accept order")').click(); await a.wait_for_timeout(800)
            await a.locator('.a-drawer button:has-text("Cancel order")').click(); await a.wait_for_timeout(900)
            await a.keyboard.press('Escape')
            await a.locator('.a-tabs button', has_text='All orders').click()
            await a.locator('.a-seg button', has_text='Cancelled').click(); await a.wait_for_timeout(400)
            check('rejected and cancelled test orders listed', await a.locator('.a-table tbody tr').count() == 2, await a.locator('.a-table tbody tr').count())
            async with a.expect_download() as dl:
                await a.click('.a-page-h button:has-text("CSV")')
            check('orders CSV downloads', (await dl.value).suggested_filename.endswith('.csv'))
            # kitchen control off -> new orders auto-accepted
            await a.click('button[role=switch][aria-label="Kitchen controls order stages"]'); await a.wait_for_timeout(800)
            await a.click('button:has-text("Test order")'); await a.wait_for_timeout(1000)
            await a.locator('.a-tabs button', has_text='Live board').click(); await a.wait_for_timeout(400)
            accepted = await a.locator('.a-col', has_text='Accepted').locator('.a-ticket').count()
            check('kitchen control off auto-accepts new orders', accepted >= 1, accepted)
            await a.click('button[role=switch][aria-label="Kitchen controls order stages"]'); await a.wait_for_timeout(800)
        await step('orders', a, orders())

        # ------------------------------------------------------------ site: rate, cancel own order, points
        async def rate_cancel():
            await close_all(s)
            await s.click('button.avatar'); await s.wait_for_timeout(700)
            dlg = s.locator('[role=dialog]')
            stars = dlg.locator('.rate button, [aria-label*="star" i]')
            if await stars.count():
                await stars.nth(4).click(); await s.wait_for_timeout(300)
                sub = dlg.locator('button:has-text("Submit"), button:has-text("Send")')
                if await sub.count():
                    await sub.first.click()
                await s.wait_for_timeout(1200)
            o_id = state['order']
            t = await s.evaluate(f"JSON.parse(localStorage.getItem('ib2_tracked')||'[]').find(x=>x.id==='{o_id}')?.t || ''")
            st, o = await api(s, 'GET', f'/orders/{o_id}?t={t}')
            check('guest rated the delivered order', (o.get('order') or {}).get('rating') == 5, (o.get('order') or {}).get('rating'))
            await s.keyboard.press('Escape')
            # new cash order then cancel it from the account before the kitchen confirms
            single = s.locator('.m-card:not(.sold) button[aria-label^="Add "]:not([aria-label*="choose portion"])')
            for i in range(3):
                await single.nth(i).click(); await s.wait_for_timeout(250)
            await s.locator('.cart-btn').first.click(); await s.wait_for_timeout(400)
            await s.locator('.sticky-cta').click(); await s.wait_for_timeout(400)
            co = s.locator('.checkout')
            await co.locator('button:has-text("Takeaway")').first.click()
            await co.locator('button:has-text("Continue")').first.click(); await s.wait_for_timeout(500)
            await co.locator('label:has-text("Cash"), button:has-text("Cash on delivery"), [role=radio]:has-text("Cash")').first.click()
            await co.locator('button.btn.emerald.lg').last.click(); await s.wait_for_timeout(2500)
            t2 = await s.evaluate("document.querySelector('[role=dialog]')?.innerText || ''")
            o2 = next((m for m in re.finditer(r'IB-\d{5}', t2) if m.group(0) != state['order']), None)
            check('second (cash) order placed', bool(o2), t2[:80])
            await s.keyboard.press('Escape')
            await s.click('button.avatar'); await s.wait_for_timeout(600)
            await s.locator('[role=dialog] .ord', has_text=o2.group(0)).locator('button:has-text("Cancel")').click()
            await s.wait_for_timeout(1500)
            st, o = await api(s, 'GET', f'/orders/{o2.group(0)}?t=' + await s.evaluate(f"JSON.parse(localStorage.getItem('ib2_tracked')||'[]').find(x=>x.id==='{o2.group(0)}')?.t || ''"))
            check('guest cancelled before the kitchen confirmed', (o.get('order') or {}).get('cancelled') is True)
            await s.keyboard.press('Escape')
        await step('rate and cancel', s, rate_cancel())

        # ------------------------------------------------------------ bookings
        async def bookings():
            await nav(a, 'Bookings')
            await a.locator('.a-tabs button', has_text='Tables').click(); await a.wait_for_timeout(400)
            sel = a.locator('select[aria-label^="Status of BK-"]').first
            check('guest booking reaches the console', await sel.count() == 1)
            await sel.select_option('Confirmed'); await a.wait_for_timeout(1500)
            await close_all(s)
            await s.click('button.avatar'); await s.wait_for_timeout(500)
            await s.locator('.seg.four button', has_text='Bookings').click(); await s.wait_for_timeout(500)
            check('guest sees the booking confirmed', 'Confirmed' in await s.locator('[role=dialog]').inner_text())
            await s.keyboard.press('Escape')
            await a.click('button:has-text("Add booking")')
            d = a.locator('.a-drawer')
            await d.locator('.a-field:has(label:has-text("Type")) select').select_option('banquet')
            await d.locator('.a-field:has(label:has-text("Guests")) input').fill('150')
            await d.locator('.a-field:has(label:has-text("Name")) input').fill('Rahul Singh')
            await d.locator('.a-field:has(label:has-text("Mobile")) input').fill('9700000001')
            await d.locator('.a-field:has(label:has-text("Date")) input').fill('2027-01-20')
            await d.locator('button:has-text("Save booking")').click(); await a.wait_for_timeout(1200)
            await a.locator('.a-tabs button', has_text='Banquet pipeline').click(); await a.wait_for_timeout(400)
            await a.locator('.a-ticket', has_text='Rahul Singh').click()
            await a.locator('.a-drawer .a-field:has(label:has-text("Quoted amount")) input').fill('180000')
            await a.locator('.a-drawer .a-field:has(label:has-text("Advance received")) input').fill('50000')
            await a.locator('.a-drawer button:has-text("Save quote")').click(); await a.wait_for_timeout(1200)
            await a.keyboard.press('Escape'); await a.wait_for_timeout(300)
            col = await a.locator('.a-col', has_text='Rahul Singh').locator('header').inner_text()
            check('phone banquet booking added and quoted', 'Confirmed' in col or 'Quoted' in col, col)
            await a.locator('.a-tabs button', has_text='Calendar').click()
        await step('bookings', a, bookings())

        # ------------------------------------------------------------ guests: points, note, hold, campaign, CSV
        async def guests():
            await nav(a, 'Guests')
            row = a.locator('.a-table tbody tr', has_text='Sana Ansari')
            check('guest listed with orders', await row.count() == 1)
            await row.locator('button:has-text("Open")').click(); await a.wait_for_timeout(400)
            d = a.locator('.a-drawer')
            before = int(re.search(r'Crown Points\s*(\d+)', await d.inner_text()).group(1))
            await d.locator('.a-field:has(label:has-text("Points")) input').fill('25')
            await d.locator('button:has-text("Apply")').click(); await a.wait_for_timeout(1200)
            after = int(re.search(r'Crown Points\s*(\d+)', await a.locator('.a-drawer').inner_text()).group(1))
            check('points adjusted by +25', after == before + 25, (before, after))
            await a.locator('.a-drawer input[aria-label="Staff note"]').fill('Prefers less spicy')
            await a.locator('.a-drawer button:has-text("Save")').first.click(); await a.wait_for_timeout(900)
            await a.locator('.a-drawer button:has-text("Put on hold")').click(); await a.wait_for_timeout(1200)
            st, r = await api(s, 'POST', '/orders', {'lines': [{'id': 'chicken-dum', 'portion': 1, 'qty': 2}], 'mode': 'takeaway', 'name': 'Sana', 'phone': '9812345678', 'payment': 'cod'})
            check('held account cannot order', st == 403, st)
            await a.locator('.a-drawer button:has-text("Release hold")').click(); await a.wait_for_timeout(1000)
            await a.keyboard.press('Escape')
            await a.locator('.a-tabs button', has_text='Campaigns').click()
            await a.locator('.a-field:has(label:has-text("Audience")) select').select_option('all')
            await a.click('button:has-text("Queue campaign")'); await a.wait_for_timeout(1200)
            check('campaign queued and listed', await a.locator('.a-card', has_text='Campaign history').locator('.a-list li').count() >= 1)
            await a.locator('.a-tabs button', has_text='Guest list').click()
            async with a.expect_download() as dl:
                await a.click('.a-page-h button:has-text("CSV")')
            check('guests CSV downloads', (await dl.value).suggested_filename.endswith('.csv'))
        await step('guests', a, guests())

        # ------------------------------------------------------------ reports and dashboard
        async def reports():
            await nav(a, 'Reports')
            await a.locator('.a-seg button', has_text='7 days').click(); await a.wait_for_timeout(500)
            kpi = await a.locator('.a-kpi').first.inner_text()
            check('reports show real net sales', re.search(r'₹[1-9]', kpi) is not None, kpi)
            for tab in ('Menu performance', 'Channels', 'Coupons', 'GST'):
                await a.locator('.a-tabs button', has_text=tab).click(); await a.wait_for_timeout(300)
            await a.locator('.a-tabs button', has_text='Coupons').click(); await a.wait_for_timeout(300)
            check('coupon report includes TEST25', 'TEST25' in await a.inner_text('main'))
            await a.locator('.a-tabs button', has_text='GST').click()
            async with a.expect_download() as dl:
                await a.click('main button:has-text("CSV by day")')
            check('GST CSV downloads', (await dl.value).suggested_filename.endswith('.csv'))
            await nav(a, 'Dashboard')
            hero = await a.locator('.a-hero').inner_text()
            check('dashboard shows today’s revenue', re.search(r'₹[1-9]', hero) is not None, hero[:80])
            await a.click('.a-hero button:has-text("Pause ordering")'); await a.wait_for_timeout(1500)
            st, av = await api(s, 'GET', '/availability')
            check('pause from dashboard reaches the API', av['ops']['paused'] is True)
            await s.wait_for_timeout(800)
            status = await s.inner_text('header')
            check('site shows ordering paused live', 'paused' in status.lower() or 'paused' in (await s.inner_text('body')).lower())
            await a.click('.a-hero button:has-text("Resume ordering")'); await a.wait_for_timeout(1200)
            st, av = await api(s, 'GET', '/availability')
            check('resume ordering', av['ops']['paused'] is False)
        await step('reports and dashboard', a, reports())

        # ------------------------------------------------------------ publishing: preview, discard, rollback
        async def publishing():
            await nav(a, 'Menu')
            await a.locator('.a-table tbody tr', has_text='Test Haleem').locator('button[role=switch]').click()
            await a.wait_for_timeout(900)
            pv = await ctx.new_page()
            await pv.goto(B + '/index.html?preview=1'); await pv.wait_for_selector('.m-card', timeout=15000)
            await pv.wait_for_timeout(500)
            names = await pv.evaluate("[...document.querySelectorAll('.m-card h3')].map(x=>x.textContent)")
            ribbon = await pv.locator('.preview-ribbon').count()
            check('preview shows the draft (dish hidden) with ribbon', 'Test Haleem' not in names and ribbon == 1, (ribbon, 'Test Haleem' in names))
            await pv.close()
            await nav(a, 'Publishing')
            await a.click('.a-card button:has-text("Discard")')
            await a.click('.a-confirm button:has-text("Discard changes")'); await a.wait_for_timeout(1200)
            check('draft discarded', 'Everything is published' in await a.inner_text('main'))
            hist = a.locator('.a-list li', has_text='Launch content')
            await hist.locator('button:has-text("Roll back")').click()
            await a.click('.a-confirm button:has-text("Roll back")'); await a.wait_for_timeout(1500)
            st, cat = await api(s, 'GET', '/catalog')
            check('rollback to launch content is live', not any(x['name'] == 'Test Haleem' for x in cat['catalog']['menu']) and cat['catalog']['settings']['minOrder'] == 199, cat['version'])
            await s.wait_for_timeout(1500)
            names = await s.evaluate("[...document.querySelectorAll('.m-card h3')].map(x=>x.textContent)")
            check('site follows the rollback live', 'Test Haleem' not in names and len(names) == base_cards, len(names))
            await s.click('button.avatar'); await s.wait_for_timeout(600)
            check('account still renders orders with a removed dish', 'Test Haleem' in await s.locator('[role=dialog]').inner_text())
            await s.keyboard.press('Escape')
        await step('publishing', a, publishing())

        # ------------------------------------------------------------ staff and access
        async def staff():
            await nav(a, 'Staff')
            await a.click('button:has-text("Add person")')
            d = a.locator('.a-drawer')
            await d.locator('.a-field:has(label:has-text("Name")) input').fill('Night Cashier')
            await d.locator('.a-field:has(label:has-text("Role")) select').select_option('cashier')
            await d.locator('.a-field:has(label:has-text("PIN")) input').fill('7070')
            await d.locator('button[role=switch][aria-label="Two-step verification"]').click()
            await d.locator('button:has-text("Save")').click(); await a.wait_for_timeout(1200)
            enrol = a.locator('.a-drawer', has_text='Set up two-step sign-in')
            check('two-step enrolment key shown once', await enrol.count() == 1 and re.search(r'[A-Z2-7]{32}', await enrol.inner_text()) is not None)
            await a.keyboard.press('Escape'); await a.wait_for_timeout(300)
            check('new person listed', await a.locator('.a-list li', has_text='Night Cashier').count() == 1)
            await a.click('button[aria-label="Edit Night Cashier"]')
            d = a.locator('.a-drawer')
            await d.locator('.a-field:has(label:has-text("PIN")) input').fill('8080')
            await d.locator('button[role=switch][aria-label="Two-step verification"]').click()
            await d.locator('button:has-text("Save")').click(); await a.wait_for_timeout(1000)
            await a.locator('.a-tabs button', has_text='Roles').click(); await a.wait_for_timeout(300)
            check('roles matrix renders', await a.locator('.a-matrix tbody tr').count() > 10)
            await a.locator('.a-tabs button', has_text='Audit').click(); await a.wait_for_timeout(400)
            audit = await a.inner_text('main')
            want = ['Published', 'Rolled back', 'Updated stock', 'Accepted order', 'Refunded', 'Rejected order', 'Adjusted points', 'Added staff profile', 'Queued campaign', 'Paused online ordering']
            missing = [w for w in want if w not in audit]
            check('audit trail records every kind of change', not missing, missing)
            async with a.expect_download() as dl:
                await a.click('main button:has-text("CSV")')
            check('audit CSV downloads', (await dl.value).suggested_filename.endswith('.csv'))
            await sign_out(a)
            await admin_login(a, 'Night Cashier', '8080')
            navs = [x.split('\n')[0].strip() for x in await a.locator('.a-nav button').all_inner_texts()]
            check('cashier sees only cashier areas', set(navs) == {'Dashboard', 'Orders', 'Bookings', 'Guests'}, navs)
            await sign_out(a)
            await admin_login(a, 'Content Editor', '5555')
            await nav(a, 'Publishing')
            await nav(a, 'Menu')
            await a.locator('.a-table tbody tr').first.locator('button[role=switch]').click(); await a.wait_for_timeout(900)
            await nav(a, 'Publishing')
            check('editor can draft but not publish', await a.locator('.a-card button.gold:has-text("Publish")').is_disabled())
            await sign_out(a)
            await admin_login(a, 'Head Chef', '3333')
            navs = [x.split('\n')[0].strip() for x in await a.locator('.a-nav button').all_inner_texts()]
            check('kitchen sees dashboard, orders, inventory', set(navs) == {'Dashboard', 'Orders', 'Inventory'}, navs)
            await a.reload(); await a.wait_for_selector('.a-nav', timeout=15000)
            check('staff session survives reload', await a.locator('.a-nav').count() == 1)
            await sign_out(a)
            await admin_login(a, 'Restaurant Owner', '1111')
            await nav(a, 'Staff')
            await a.click('button[aria-label="Edit Night Cashier"]')
            await a.locator('.a-drawer button[role=switch][aria-label="Active"]').click()
            await a.locator('.a-drawer button:has-text("Save")').click(); await a.wait_for_timeout(1000)
            st, dirr = await api(s, 'GET', '/admin/auth/directory')
            check('deactivated person removed from sign-in', not any(x['name'] == 'Night Cashier' for x in dirr['staff']))
        await step('staff', a, staff())

        # ------------------------------------------------------------ guest privacy: export and delete
        async def privacy():
            await close_all(s)
            await s.click('button.avatar'); await s.wait_for_timeout(500)
            await s.locator('.seg.four button', has_text='Privacy').click(); await s.wait_for_timeout(300)
            dlg = s.locator('[role=dialog]')
            async with s.expect_download() as dl:
                await dlg.locator('button:has-text("data")').first.click()
            f = await dl.value
            path = await f.path()
            data = json.load(open(path))
            check('guest data export downloads', data['profile']['phone'] == '9812345678' and len(data['orders']) >= 2)
            await dlg.locator('button:has-text("Delete my account")').click(); await s.wait_for_timeout(300)
            await s.locator('[role=alertdialog] button.danger-solid').click()
            await s.wait_for_timeout(1500)
            check('guest account deleted and signed out', await s.locator('button.signin').count() == 1)
            st, r = await api(s, 'POST', '/auth/refresh')
            check('deleted guest session is gone', st == 401, st)
        await step('privacy', s, privacy())

        check('no unexpected browser errors', not errors, errors[:6])
        await browser.close()

    fails = [r for r in RESULTS if not r[1]]
    print(f'\n{len(RESULTS) - len(fails)} passed, {len(fails)} failed')
    for n, _, d in fails:
        print('  FAIL', n, d)
    sys.exit(1 if fails else 0)


asyncio.run(main())
