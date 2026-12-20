# Ravenfall PMC

Recruiting site and platoon management tool for Ravenfall, a Bellum unit that fields a Ranger platoon.
The design is in [docs/DESIGN.md](docs/DESIGN.md).

**Stack:** Next.js 16 (App Router, TypeScript, Tailwind CSS 4) on Vercel, with Supabase for the database, Discord sign-in and file storage. Both have free tiers that cover a platoon.

## Status

**Phase 1, foundation (done):**

- Landing page: hero, about, next operations, ORBAT preview, media, requirements and FAQ, apply call-to-action
- Discord sign-in and a profile page (`/me`)
- Full database schema with permission rules, Ranger roles, qualifications and the standing 22-slot ORBAT

**Phase 2, recruiting (done):**

- `/apply`: sign in with Discord, then a validated application form (18+ only). Applicants see their status, can withdraw, and see the decision note.
- `/admin/applications` (leaders and admins): list by status, full application, leadership-only comments.
- Admins approve or deny. Approval makes the applicant a Recruit (RCT) member, using their in-game name as callsign. Every decision goes in the audit log.
- Optional Discord webhook ping when a new application arrives.

**Phase 3, ORBAT and records (done):**

- `/orbat`: the live platoon chart, with rank insignia, status (active, leave, reserve) and vacant slots. The landing page preview uses the same data.
- `/members` and `/members/[id]`: the member directory and personnel files: qualifications, ribbon rack, rank history, leave and slot.
- Leaders propose qualifications, awards and rank changes from a member's file and write leadership notes. Admins' changes apply straight away.
- `/admin/approvals`: admins approve or reject proposals. Promotions are refused until the member holds the rank's required qualifications (PVT needs RASP, and so on).
- `/admin/orbat`: admins assign anyone and edit the structure (units and slots); leaders assign within their own squad. Holders missing a role's qualifications are flagged.
- `/admin/catalogue` (admins): qualifications, awards with ribbon colours, and which qualifications each role and rank needs.
- `/me`: members edit their callsign, time zone and bio, and log leave. Members on leave show as LOA on the ORBAT.

**Phase 4, operations (done):**

- `/ops`: upcoming and past operations. Visitors see the public schedule; members see everything published, leaders also see drafts.
- `/ops/new` and `/ops/[id]/edit` (leaders): name, start time (entered in your own time zone, stored in UTC), duration, map, mode, sign-up cut-off and optional notes (muster time, server). Map and mode are optional too: Bellum is round-based, so there is no written order. A new op starts as a draft with a copy of the standing ORBAT; leaders add, remove or retitle slots for that op only.
- Draft → Published → Completed, or Cancelled. Only admins reopen a finished op or delete one.
- `/ops/[id]`: the op details and the op ORBAT. Members claim one open slot; slots they lack the qualifications for show a lock and what is missing. Members can leave, attend as reserve or mark absent until the cut-off.
- Leaders can place anyone in any slot at any time. Placing someone without the slot's qualifications is allowed, marked "override" and written to the audit log.
- The landing page's next operations link to their op pages.

**Phase 5, attendance and stats (done):**

- `/ops/[id]/attendance` (leaders, once the op has started): everyone slotted, reserves and walk-ins, each marked Present, Late, Absent or Excused with one click. "Mark remaining present" fills the rest. Completing the sheet needs everyone slotted marked and sets the op to Completed; marks can still be corrected after.
- Member records show attendance to the member and leadership: last 30 and 90 days, streak, total and recent ops.
- `/admin/attendance` (leaders): every member's rates, streak and last op, flagging **Inactive** (no ops in 30 days) and **At risk** (under half), plus ops still waiting for attendance.
- Stats count completed ops since the member joined. Excused ops, and ops during leave they logged, don't count against them.

**Site polish (done):**

- Phone menu, current-page highlighting in the header and console, and a skip-to-content link.
- Logo mark, favicon and home-screen icon, and a share image for links posted in Discord and elsewhere (`src/app/opengraph-image.tsx`). Sitemap and robots.txt.
- Landing page: live operator count, open slots and a countdown to the next op in the hero; a numbers band; "what happens next" enlistment steps. Optional Discord "N online" count.
- Operations: countdowns, "Add to calendar" (`.ics`) on published ops, larger claim buttons on phones and toast confirmations.
- `/me` is now a dashboard for members: next op and your slot, attendance streak, and what your next rank needs.
- Signed-in applicants see a banner until they finish applying, and then where their application stands.
- `/members`: search, and filters by squad, qualification and status. Console tabs show counts of work waiting.
- Discord pings to the members' channel: op published, placed in a slot (mentions only that member) and a daily "sign-up closes soon" reminder (`/api/cron/op-reminders`, scheduled in `vercel.json`).
- Themed error pages. The ORBAT page shows the standing structure when live data is unavailable.

The site runs without Supabase too: public pages render with their built-in text, and sign-in shows "not configured".

## Run locally

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

Then open http://localhost:3000.

### With a local database

With Docker running, the Supabase CLI starts a full local stack and applies the migrations and seed:

```bash
npx supabase start
```

Put the printed `API_URL` and `PUBLISHABLE_KEY` into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Discord sign-in locally needs a Discord app; see the comments in `supabase/config.jsonc`.

## One-time setup

### 1. Supabase project

1. Create a free project at supabase.com. Save the database password it asks for.
2. Load the schema and starting data (ranks, roles, qualifications, awards and the standing ORBAT). From a copy of this repository on your computer, with Node.js installed:

   ```bash
   npx supabase login
   ```

   ```bash
   npx supabase link --project-ref YOUR-PROJECT-REF
   ```

   ```bash
   npx supabase db push --include-seed
   ```

   The project ref is the `xxxx` in `https://xxxx.supabase.co`. Later schema changes are applied with `npx supabase db push` alone.

   Without the CLI: in **SQL Editor**, run each file in `supabase/migrations/` in name order, then `supabase/seed.sql`, once each.
3. From **Project Settings → API**, copy the project URL and publishable key; you need them for Vercel (and `.env.local` to run locally against it).

### 2. Discord sign-in

1. At discord.com/developers/applications, create an application. Under **OAuth2**, copy the Client ID and Client Secret.
2. In the same OAuth2 page, add this redirect: `https://YOUR-PROJECT.supabase.co/auth/v1/callback`
3. In Supabase, go to **Authentication → Sign In / Providers → Discord**, enable it, and paste the Client ID and Secret.
4. In Supabase, go to **Authentication → URL Configuration**:
   - **Site URL:** `https://ravenfallpmc.com`
   - **Redirect URLs:** add `https://ravenfallpmc.com/auth/callback` and `http://localhost:3000/auth/callback`

### 3. Make yourself admin

Sign in on the site once, then run this in the Supabase SQL Editor with your Discord display name:

```sql
update public.profiles
   set tier = 'admin',
       rank_id = (select id from public.ranks where code = '1LT'),
       joined_at = now()
 where discord_name = 'YourDiscordName';
```

### 4. Deploy to Vercel

1. Import this GitHub repository in Vercel. It deploys the `main` branch to production.
2. Add the variables from `.env.example`, with `NEXT_PUBLIC_SITE_URL=https://ravenfallpmc.com`.
3. Under **Settings → Domains**, add `ravenfallpmc.com` and `www.ravenfallpmc.com` (set `www` to redirect to the bare domain).
4. At your domain registrar, add the DNS records Vercel shows. Usually:

   | Type | Name | Value |
   |---|---|---|
   | A | `@` | `76.76.21.21` |
   | CNAME | `www` | `cname.vercel-dns.com` |

   If Vercel shows different values for your project, use those. Vercel issues the HTTPS certificate once DNS resolves, usually within an hour.

## Permissions

All permission rules are enforced in the database with Row-Level Security, so they hold even if someone calls the API directly:

| Tier | Who | Highlights |
|---|---|---|
| guest | Signed in, not a member yet | Read own profile, submit one application (18+ only) |
| member | Recruit and up | Read the roster and published ops, claim op slots they are qualified for, edit own callsign, time zone and bio |
| leader | SL / FTL | Assign slots in their own squad, create ops, take attendance, write notes, propose quals, awards and promotions |
| admin | PL / PSG | Everything, including approving proposals and changing tier, rank and status |

Members never see the leadership notes written about them. Op slots are claimed through the `claim_op_slot` database function, which refuses a slot when the member lacks an approved qualification for it.

## Tests

```bash
npm run lint
```

```bash
npm run build
```

Database permission tests (needs a local Postgres 15+ and `psql`):

```bash
PGHOST=localhost PGUSER=postgres ./scripts/test-db.sh
```

End-to-end tests (need local Supabase running, the site built and started against it, and Playwright with Chromium). They create and reset their own test users:

```bash
node tests/e2e/recruiting.cjs
```

```bash
node tests/e2e/records.cjs
```

```bash
node tests/e2e/ops.cjs
```

```bash
node tests/e2e/attendance.cjs
```

## Editing site text

Landing page text lives in `src/content/site.ts`, and the ORBAT preview in `src/content/orbat.ts`. An admin content screen comes in a later phase.

Three things in `src/content/site.ts` make the biggest difference once filled in:

- **`heroImage`**: put a darkened Bellum screenshot at `public/media/hero.jpg` and set `heroImage: "/media/hero.jpg"`.
- **`media`**: screenshots or YouTube clips. The Media section and its menu link stay hidden until there is at least one.
- **`testimonials`**: short quotes from current members, with their permission. The section stays hidden while the list is empty.

## Discord notifications

Set `DISCORD_OPS_WEBHOOK_URL` (Channel → Edit → Integrations → Webhooks, on your members' ops channel) and `CRON_SECRET` in Vercel. The reminder runs once a day at 16:00 UTC (Vercel's free plan allows daily jobs) and covers ops whose sign-up closes in the next 24 hours. To change the time, edit the schedule in `vercel.json`. Placement pings mention the member, so they need a Discord ID on their profile, which Discord sign-in fills in.
