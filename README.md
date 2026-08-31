# House Party Tickets

Private ticketing for one house party. Sell up to 100 tickets, collect payment via Tikkie, auto-match via Bunq, issue QR tickets, and scan at the door.

## Stack

- Next.js App Router + TypeScript + Tailwind CSS
- Supabase (Postgres + Auth)
- Bunq API (optional auto payment matching)
- `qrcode` + `@zxing/browser`
- Deploy on Vercel

## Setup

1. Create a Supabase project.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor.
3. Run [`supabase/bunq.sql`](supabase/bunq.sql) for payment matching tables.
4. Create an organiser user under **Authentication → Users**.
5. Copy [`.env.example`](.env.example) to `.env.local` and fill in values.

```bash
npm install
npm run dev
```

## Bunq auto-matching

1. In the bunq app: **Profile → Security & Settings → Developers → API keys** → create a key.
2. Allow **all IPs** (`*`) for Vercel.
3. Set in `.env.local` / Vercel:

```bash
BUNQ_API_KEY=...
BUNQ_ENVIRONMENT=PRODUCTION
CRON_SECRET=long-random-string
```

4. On Vercel Hobby, frequent cron jobs are not allowed (max once per day) — so we do **not** ship a Vercel cron.
5. Payments still unlock via:
   - the order page (polls Bunq every ~15s + **I've paid, check now**)
   - `/admin` → **Sync Bunq payments**
6. Optional: point a free external cron (e.g. [cron-job.org](https://cron-job.org)) at  
   `GET/POST /api/cron/bunq-sync` with header `Authorization: Bearer $CRON_SECRET` every few minutes.

### Matching rules

1. Prefer match on payer name + time window (+ amount double-check).
2. Ambiguous cases are skipped — use **Mark as paid** manually.

## Routes

| Path | Purpose |
|------|---------|
| `/tickets` | Public reservation |
| `/order/[token]` | Payment status + ticket email delivery |
| `/admin` | Organiser dashboard |
| `/admin/scan` | Entrance scanner |
| `/api/cron/bunq-sync` | Bunq payment sync (cron) |

## Flow

1. Guest reserves → order `pending`.
2. Guest pays via Tikkie (ideally with order reference in the description).
3. Bunq sync detects payment → status `paid` + ticket email with QR codes.
4. Fallback: organiser clicks **Mark as paid**.
5. Scan tickets at `/admin/scan`.
