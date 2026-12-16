# End-to-end browser tests

Python Playwright scripts that drive the built site and console.

| Script          | Against                              | Covers                                                                                                                                                                                                                     |
| --------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `e2e_live.py`   | API build on a running server        | Guest order priced by the server, kitchen accepts on the console and the guest's tracking updates live, a published menu change and a sold-out switch reach the open site without reload                                   |
| `e2e_live2.py`  | API build on a running server        | OTP sign-in (development codes), delivery order paid through the test gateway, Crown Points, order privacy, session restore                                                                                                |
| `full_e2e.py`   | API build on a fresh server          | Every customer flow and all 11 console modules, 73 checks: settings, menu, photos, offers, SEO, stock, OTP orders, kitchen flow, refunds, bookings, guests, reports, pause, preview, rollback, staff roles, audit, privacy |
| `demo_smoke.py` | Offline demo build served statically | Menu, accessibility (axe), demo checkout, console sign-in, no API calls                                                                                                                                                    |

```bash
pip install playwright && playwright install chromium
rm -rf apps/api/.data && pnpm start                  # fresh demo database, production build
BASE_URL=http://127.0.0.1:8787 python e2e/full_e2e.py   # run each live script on a fresh database
BASE_URL=http://127.0.0.1:8787 python e2e/e2e_live.py
BASE_URL=http://127.0.0.1:8787 python e2e/e2e_live2.py
```
