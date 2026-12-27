# Review round 2: security and privacy

Date: 2026-12-27. Commit reviewed: `07ebe39`, plus the uncommitted text and search changes in the working folder that day. All tests ran in a copy.

## Score: 7 / 10

**0 critical, 2 major, 7 minor.**

No way was found to read files outside the served folder, make the server call another host, run foreign code, or get a catch or photo off the device. Most of round 1 is fixed. The points are lost on the allowances: they can lock out an ordinary visitor for a day, and one address can again make Galicia wait until it times out.

**How it was tested.** "Run" means measured on a local server: mock mode for the routes, and live mode with every provider replaced by local samples for the allowances. No outside service was called, except the package registry for `npm audit`. "Read" means from the code only.

## Critical

None found.

## Major

### M1. Refused requests spend the day's allowance, and lock the visitor out for 24 hours (run)

`apps/server/src/http/rateLimit.ts`, `take()`; `apps/server/src/services/forecast.ts`, `tile()`.

`take('upstream')` adds one to the day's count before it checks the minute's. A request refused by the minute limit therefore still costs one of the 400. A refused forecast tile costs three: `charged = true` is never reached when `beforeLoad` throws, so each of the three groups counts again. No provider is called in any of these cases.

| Test | Result |
|---|---|
| 400 upstream takes by one address in one minute | 60 allowed, 340 refused. One minute later: refused for 24 h |
| 60 new tiles, then refused forecast tiles | the day was spent after 114 refusals, with 60 tiles served |
| A minute later, from that address | uncached Galicia forecast, port tide table and search: all 429, `retryAfter` 86339 |

Ordinary use reaches it. A simulation joined the app's own list of needs (`needsOfView`) to the real limiter, for a phone-sized view moved every 10 seconds along the Spanish and French coasts. It had 120 answers served and was locked out for the day before the second minute ended. It counted forecast and satellite tiles only; the tide series would bring it sooner.

**Consequence:** anything the server does not already hold is refused until the next day, in Galicia too. The same happens to everybody who shares that address: a harbour's Wi-Fi, or a mobile operator that puts many phones behind one address.

**Fix:** in `take()`, check both windows first and count in both only when both allow it. In `forecast.ts`, remember the refusal and throw it again for the other groups. Test that 100 refusals leave the day's count unchanged.

### M2. One address can make Galicia time out again, now with 60 calls a minute (run)

`apps/server/src/http/app.ts`, route `/api/v1/tides/model/`; `apps/server/src/services/tides.ts`, `#model()`; `apps/server/src/http/rateLimit.ts`.

The limit counts requests, not what they cost. One model tide series costs 2.86 weighted Open-Meteo calls. For a node inside Galicia it joins the queue with top priority and is paid from the common budget. The app uses port tables there, but the route accepts any node.

| Test | Result |
|---|---|
| 60 model tides from one address | 177 of the 300 weighted calls allowed per minute |
| One address, 60 requests just before and 60 just after its minute turns over | another visitor's uncached tile `f_87_-15`: **504 after 25.0 s** |
| Two addresses, 60 each at once | the same 504 after 25.1 s |

This is the effect of M2 in round 1 by another path. The new priority only protects Galicia from requests outside it. At 20 a minute, the same burst would have cost about 114 weighted calls and fitted.

By calculation, 400 of these requests cost 1,143 weighted calls, 23 % of the whole day's budget, from one address.

**On raising the limit from 20 to 60:** the reason is good, and 60 is reasonable for tiles that people really open. It is not safe while every request counts as one. `DECISIONS.md` says that the 400 a day protects the free services; it does not, because 400 requests are not 400 calls.

**Fix:** answer `notFound` for model nodes that have a tide port, or give them the lowest priority and the share for the rest of Europe. Charge the address the weighted cost. Replace the fixed minute with a sliding window or a token bucket, so that two allowances cannot be joined.

## Minor

1. **Ground tiles have no daily limit per address** (run, with invalid provider answers). `apps/server/src/http/rateLimit.ts`, `build: 6`. Six tiles a minute from one address spent all 300 EMODnet depth calls and all 300 Overpass calls of the day in under an hour. After that, no new ground is built outside Galicia for anybody. Galicia ships its own. Fix: count builds in `upstreamDay` with their weight. The satellite share outside Galicia is similar: 75 tiles spend it.
2. **The cache of compressed files loses count of its size** (run). `apps/server/src/http/static.ts`, `#read()`. When several first requests for a file arrive together, each adds its size but only one copy is kept. After a burst of about 290 requests the count was 16.4 MB with 0.15 MB really held, so the cache stayed almost useless. Main files then took 15 to 50 ms each instead of 1 to 2, and about 24 ms of processor per request. The effect depends on timing: it appeared in one of three runs. It would last until a restart. Fix: keep the promise of the work per file, and subtract the entry present when storing, not the one seen before.
3. **Typed searches can still reach the log** (run). `apps/server/src/cache/store.ts`, `put()` and `#readFile()`; `cache/revalidate.ts`, `peek()`. With the cache folder not writable, the log held `could not write geocode/casa de proba|43.5|-7.5`. Round 1 fixed only the load failure. Fix: one helper that hides the key for `geocode`, used in every message.
4. **The privacy text is incomplete, and is not in the app** (read). `README.md`, `apps/web/src/app/About.tsx`. Neither says that text typed in the search goes through the server to Photon, or to Open-Meteo if Photon fails, with the square degree of the map. Nor that the server keeps those searches on disk. The About screen has no privacy section, which round 1 asked for. Fix: add one with the README text and these two facts.
5. **XML reading is still quadratic in one case** (run). `apps/server/src/upstream/warningSources.ts`, `blocks()`. Unclosed elements now take 0 ms. Repeated `<item ` or `<area ` without `>` take 138 ms at 50 KB, 551 ms at 100 KB and 2.2 s at 200 KB; the limit is 5 MB. It needs a broken or hostile AEMET answer. Fix: find `>` with `indexOf` and stop when there is none.
6. **Imported photos: two gaps** (run). `apps/web/src/offline/photoBytes.ts`. The 50 megapixel limit covers PNG only: a tiny JPEG declaring 65000x65000 and a WebP declaring 16384x16384 pass. A JFXX thumbnail inside APP0 is kept, so an imported JPEG may carry a small copy of the picture before it was cropped. Photos added in the app are redrawn and not affected. Fix: read the size in the JPEG frame and WebP headers, and keep APP0 only when it starts with `JFIF`, without its thumbnail.
7. **"Delete everything" leaves places behind** (read). `apps/web/src/offline/device.ts`, `eraseUserData()`. The five recent searches and the last map centre, to four decimals, stay in the settings. The dialog lists what it deletes and does not mention them. Fix: clear `recentSearches` and reset `lastPoint` too.

## Round 1, checked again

| Round 1 | State |
|---|---|
| M1 one visitor spends everybody's allowance | **Mostly fixed.** Run: 150 satellite tiles spent only the outside half, and Galicia still answered 200. Outside Galicia one address can still spend a share (minor 1), and calls are not weighted (M2) |
| M2 far requests make Galicia wait | **Fixed for requests outside Galicia** (read), open by another path (M2) |
| M3 a mistyped year ruins the backup | **Fixed** (read): form and import share the range from 1950 |
| M4 the safety gate is written twice | **Fixed.** Run: removing the rule for past hours or for the horizon now fails 4 tests. Removing the one for expired data fails none, but it is redundant: the safety check already receives the expiry and blocks first |
| Minor 1 map servers see the area | README yes, app no (minor 4) |
| Minor 2 searches in the log | Partly (minor 3) |
| Minor 3, 4 content policy, headers of the 204 | Fixed (run) |
| Minor 5 slow XML | Partly (minor 5) |
| Minor 6 import size | Limit now 50 MB (read); still on the main thread |
| Minor 7 image size | PNG only (minor 6) |
| Minor 8, 9 clock moved back, listener leak | Fixed (read) |
| Minor 10 source maps | Now `hidden`, so not announced, but the server still serves all 38. The source is public, so no harm |

## Verified as good

**Run**

- 32 hostile addresses: plain and encoded path traversal, `%00`, `/.env`, `//host/`, repeated or unknown parameters, impossible dates, numbers out of range. All gave 400, 404, an empty 204 or the app's own page. Errors carry only a code.
- Other methods than GET get 405. A 20,000-character address gets 431. A forged `Host` is not reflected.
- Security headers are on the page, data, tiles, errors and the 204. The policy allows only the two map hosts, and no inline scripts.
- `data-sample`: the value is a fixed number of the server. Hostile `Host`, `X-Forwarded-For` and scenario headers did not change it, and the `ETag` matches the page as sent.
- `npm audit`: 0 vulnerabilities. Every package comes from the npm registry with an integrity hash.
- 212 tests of the server, offline, catch log and safety parts pass.

**Read**

- Outside calls: fixed hosts, redirects refused, limits of time and size. Nothing typed by a visitor reaches a host or a path.
- Disk and memory: a quota per kind of data, about 500 MB in all, and a bounded table of addresses.
- `data-sample` with the service worker: a page saved in one mode shows the right notice once the server's mode, or the last one saved, is known.
- Service worker: stores whole answers only, never `/api/`, and the user accepts each update.
- Links: each parameter is checked alone; a link never carries a score.
- Search sends the map centre with one decimal to the server, and only the square degree goes on.
- Production licences are permissive; `suncalc` declares none in its metadata.
- Repository: no keys, passwords or private paths were found in the text files or their history; `fixtures` and `data` were searched only for names of people and accounts, in their current version. Observer names in the species samples are redacted. Commits use a no-reply address.

## Not tested

- Real providers, a real reverse proxy and HTTPS.
- Slow clients that hold connections open; there is no limit on connections in the code.
- The browser in this round: service worker updates, imports on a phone, and network traffic while a catch is saved. Round 1 recorded that traffic.
- Whether a browser really decodes the oversized JPEG and WebP.
- The end-to-end suite and Lighthouse, which belong to other reviewers.
