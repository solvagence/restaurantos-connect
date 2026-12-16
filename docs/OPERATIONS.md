# Operations runbook

## Daily (restaurant team)

| When                 | Who                  | Action in the console                                             |
| -------------------- | -------------------- | ----------------------------------------------------------------- |
| Before opening       | Kitchen or manager   | Inventory: set opening stock for tracked dishes                   |
| During service       | Kitchen              | Orders: accept, move through stages; the guest's tracking follows |
| During service       | Desk                 | Assign riders, handle refunds, print KOT and invoices             |
| Kitchen overloaded   | Manager              | Dashboard or Settings: pause online ordering, with a note         |
| Menu or price change | Editor, then manager | Menu: edit, Preview site, Publishing: publish                     |

## Support

| Situation                             | Steps                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest paid but order shows pending    | The Razorpay webhook settles it automatically. If not, check the payment in Razorpay; unpaid orders auto-cancel after 30 minutes and release stock |
| Wrong publish                         | Publishing > history > Roll back (creates a new version, nothing is lost)                                                                          |
| Staff member leaves                   | Staff & access: deactivate the profile. Their access ends within 15 minutes, when the current access token expires                                 |
| Forgotten PIN                         | Owner edits the profile and sets a new PIN                                                                                                         |
| Locked profile                        | Wait five minutes, or owner resets the PIN                                                                                                         |
| Guest asks for their data or deletion | Guests do this themselves under Account > Privacy; the desk can point them there                                                                   |

## Technical

| Task                      | How                                                                                                                                                   |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logs                      | Cloudflare dashboard > Workers > imperial-biryani > Logs (structured JSON with request IDs; API errors return the same `requestId`)                   |
| Health                    | `GET /api/health` (running) and `GET /api/health/ready` (database, restaurant and published menu)                                                     |
| Backups                   | Neon point-in-time restore within your plan's window; take a manual branch before risky migrations                                                    |
| Rotate `JWT_SECRET`       | `wrangler secret put JWT_SECRET`; everyone stays signed in through refresh cookies                                                                    |
| `PIN_PEPPER` or `APP_KEY` | Do not rotate casually: staff PINs, pending OTPs and two-step secrets depend on them. If needed, reset every PIN and re-enrol two-step after rotating |
| Housekeeping              | Cron every 15 minutes: cancels unpaid orders after 30 minutes, removes expired OTPs, sessions and rate-limit windows                                  |
