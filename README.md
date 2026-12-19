# slunks-watch

Polls [SlunksMarket](https://slunksmarket.com)'s `all-products` collection every
5 min during 9am–9pm Pacific and pushes an **[ntfy.sh](https://ntfy.sh)** notification when products are
**added, delisted, restocked, sold out, or repriced**. Runs free on GitHub Actions.

## How it works

1. `check.mjs` fetches `/collections/all-products/products.json` (all pages).
2. Diffs against `snapshot.json` (committed in this repo = persistent state).
3. On change, sends ntfy alerts and saves undelivered messages in `pending.json`.
4. `.github/workflows/watch.yml` runs it on cron + commits the snapshot back.

First run baselines silently-ish (sends "Watching N products"), then only
real changes alert.

## Setup (one time)

**1. ntfy** — install the [ntfy](https://ntfy.sh) app (or use the web), subscribe
to a topic with an unguessable name (the topic string is the only secret).

**2. Repo secret** (Settings → Secrets and variables → Actions):
- `NTFY_TOPIC` = your topic name
- local environment variable `NTFY_SERVER` if self-hosting ntfy (default `https://ntfy.sh`)

**3. Run it**: Actions tab → `slunks-watch` → **Run workflow**. Baseline push
should arrive on your phone. After that it's automatic every 5 min during 9am–9pm Pacific.

## Tuning

- **Interval**: edit the `cron` in `watch.yml` (`*/5` → `*/30` etc.).
- **What alerts**: toggle the `ALERT` flags at the top of `check.mjs`.
- **Different collection / whole store**: change `COLLECTION` in `check.mjs`
  (`""` = entire store).

## Notes

- No Shopify webhook access (not our store) → this is polling, not push.
- GitHub may delay scheduled runs a few min under load. Fine for a store watcher.
- Zero dependencies, Node 18+.

## Delivery recovery

Keep GitHub Actions failure emails enabled. After up to three attempts for
temporary delivery errors, the watcher saves remaining alerts alongside the
snapshot. A daily quota error skips immediate retries. The next successful
in-window poll retries queued alerts first, even if the catalog is unchanged.

When newly queued alerts need attention, the backup job fails intentionally
to trigger GitHub notifications. Open the run summary for the product details.
Retries alone do not trigger repeated emails. A timeout after the server accepts
a message or a failed state commit can still result in a duplicate.

Run `node --test` for offline tests. Running locally without a topic previews
changes without modifying the snapshot or queue.
