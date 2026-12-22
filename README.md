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

- `/orbat`: the live platoon chart. Command shows as a strip of slot cards; each squad is a numbered panel with its callsign, how many slots are filled, and its fireteams. Rank insignia, status (active, leave, reserve) and vacant slots throughout. The landing page preview uses the same data.
- `/members` and `/members/[id]`: the member directory and personnel files. A file opens with the member's rank, portrait, status, slot and time in service over artwork, then numbered sections (qualifications, awards, rank history, attendance, commendations, mentor, leave, and leadership's notes and tools) with an index that follows the reader down the page.
- Leaders propose qualifications, awards and rank changes from a member's file and write leadership notes. Admins' changes apply straight away.
- `/admin/approvals`: admins approve or reject proposals. Promotions are refused until the member holds the rank's required qualifications (PVT needs RASP, and so on).
- `/admin/orbat`: admins assign anyone and edit the structure (units and slots); leaders assign within their own squad. Holders missing a role's qualifications are flagged.
- `/admin/catalogue` (admins): qualifications, awards with ribbon colours, and which qualifications each role and rank needs.
- `/me`: members edit their callsign, time zone and bio, and log leave. Members on leave show as LOA on the ORBAT.

**Phase 4, operations (done):**

- `/ops`: upcoming and past operations under an artwork banner with the countdown to the next op, how many are scheduled and the open slots. The next op is a large card with its cover; the rest are rows with a calendar date, cover, fill bar and your slot; past ops fold away into an archive. Visitors see the public schedule and can open any published op for a public briefing (time, map, mode, duration, how full it is, and an Apply button; the notes and who is going stay members-only); members see everything published, leaders also see drafts.
- `/ops/new` and `/ops/[id]/edit` (leaders): name, start time (entered in your own time zone, stored in UTC), duration, map, mode, sign-up cut-off and optional notes (muster time, server). Map and mode are optional too: Bellum is round-based, so there is no written order. A new op starts as a draft with a copy of the standing ORBAT; leaders add, remove or retitle slots for that op only.
- Draft → Published → Completed, or Cancelled. Only admins reopen a finished op or delete one.
- `/ops/[id]`: the op's banner (cover, time, map, mode, duration, cut-off, fill), then numbered sections: your sign-up, the briefing, the op ORBAT (a panel per squad or fireteam with its fill), who is in reserve or absent, and the debrief once completed. Members claim one open slot; slots they lack the qualifications for show a lock and what is missing. Members can leave, attend as reserve or mark absent until the cut-off.
- Leaders can place anyone in any slot at any time. Placing someone without the slot's qualifications is allowed, marked "override" and written to the audit log.
- The landing page's next operations link to their op pages.

**Phase 5, attendance and stats (done):**

- `/ops/[id]/attendance` (leaders, once the op has started): everyone slotted, reserves and walk-ins, each marked Present, Late, Absent or Excused with one click. "Mark remaining present" fills the rest. Completing the sheet needs everyone slotted marked and sets the op to Completed; marks can still be corrected after.
- Member records show attendance to the member and leadership: last 30 and 90 days, streak, total and recent ops.
- `/admin/attendance` (leaders): every member's rates, streak and last op, flagging **Inactive** (no ops in 30 days) and **At risk** (under half), plus ops still waiting for attendance.
- Stats count completed ops since the member joined. Excused ops, and ops during leave they logged, don't count against them.

**Site polish (done):**

- Visitors' header links: Ops, ORBAT, Media and FAQ; the phone menu adds an "Apply to join" card.
- Phone menu, current-page highlighting in the header and console, and a skip-to-content link.
- The console (`/admin`) opens with an artwork banner naming the current tab, then a numbered tab bar that stays under the header as you scroll; tabs with work waiting show a count.
- Logo mark, favicon and home-screen icon, and a share image for links posted in Discord and elsewhere (`src/app/opengraph-image.tsx`). Sitemap and robots.txt.
- Landing page: live operator count, open slots and a countdown to the next op in the hero; a numbers band; "what happens next" enlistment steps. Optional Discord "N online" count.
- Operations: countdowns, "Add to calendar" (`.ics`) on published ops, larger claim buttons on phones and toast confirmations.
- `/me` is a dashboard for members, laid out like a personnel file: a banner with your rank, slot, time in service, attendance and streak, plus shortcuts; then numbered sections with a following index: overview (next op and your slot, what your next rank needs), availability, unit activity, your service record, profile, leave and account.
- Signed-in applicants see a banner until they finish applying, and then where their application stands.
- `/apply` and `/login` open with an artwork banner like the rest of the site. Apply shows the application (or sign-in) beside "what happens next" and the requirements; sign-in pairs "Continue with Discord" with a "New here?" panel pointing to Apply.
- `/members`: search, and filters by squad, qualification and status. Console tabs show counts of work waiting.
- Discord pings to the members' channel: op published, placed in a slot (mentions only that member) and "sign-up closes soon" reminders (see [Discord notifications](#discord-notifications)).
- Themed error pages. The ORBAT page shows the standing structure when live data is unavailable.

### Unit life (engagement)

- **Recruit onboarding.** New members get a welcome card on `/me` with their mentor and a checklist (callsign, time zone, availability, required handbook reading, first slot, first op). It disappears once done, or after 60 days. Leaders assign mentors on a member's record. Approval posts a welcome in the members' Discord channel.
- **Training sessions** (`/ops/new/training`): an Instructor slot plus trainee seats. Completing attendance proposes the chosen qualification for everyone marked present. Training doesn't count towards attendance rates.
- **Career path** (`/career`): upcoming training for the qualifications you're missing (those your next rank needs first), every rank and what it needs, what you hold, and where to earn the rest (next course, handbook quiz).
- **Automatic awards**: Operations Ribbon at 10/25/50 ops, Perfect Month, and six months' and one year's service are proposed automatically for an admin to approve (Approvals tab). Edit names or thresholds in the `awards` table.
- **Debrief on completed ops**: after-action report (leaders write it), comments, one commendation per member per op (within 14 days, attendees only), a 1–5 survey only leaders see, and footage.
- **Media**: members submit screenshots (uploaded to the `media` storage bucket, 8 MB max) or YouTube links; leaders approve and feature them under Console → Media. Approved items appear on `/media`.
- **Availability**: members paint their usual week on `/me`; leaders see a heatmap when creating ops and training (stored in UTC, shown in each viewer's time zone).
- **Handbook** (`/handbook`): SOPs and guides with read tracking and optional quizzes; passing a quiz can propose a qualification. Admins edit articles and quizzes under Console → Handbook (a safe Markdown subset). Quiz answers never reach members' browsers.
- **Squads** (`/squads`): the squad leader, roster, 30-day attendance, upcoming ops, commendations, a heatmap of when the squad's members can play (counts only), and squad notes: the squad's leaders (and admins) post plans and reminders, and everyone slotted in the squad is notified.
- **Activity feed**: promotions, qualifications, awards, new members and completed ops on `/me` (commendations for members only).
- **HQ** (`/hq`): the unit's staff shops. **S1 Personnel** (slot change or transfer, reserve/return/separation, promotion review, record correction), **S3 Operations & Training** (training request, qualification check ride, operation idea) and **S6 Communications** (Discord access, website problem, suggestion). Members open a request and follow the thread; the shop's staff (assigned by an admin under HQ → Staff posts), leaders and admins work the queue: take it, reply or leave staff-only notes, send it to command, approve or close. Approving a transfer moves the member into the slot if they hold its qualifications; status changes need an admin; promotion reviews and check rides become proposals an admin signs off (or apply at once when an admin approves). New requests are posted to the leadership Discord channel, pinging the shop's staff. Members see one HQ menu in the header holding Ops, ORBAT, Squads, the three shops and the unit pages (visitors see Ops and ORBAT); HQ pages use the same opening-shutter artwork as the landing page.
- **Notifications** (`/notifications`): a bell in the header shows how many are unread. Members hear when they join, are promoted (or their rank changes), move tier or status, are placed in an ORBAT slot, gain a qualification or award, take a staff post, get a mentor (and mentors hear about their recruit), are commended after an op, or when HQ replies to or decides one of their requests. For ops: a new op is published (training only reaches those without its qualification), an op they're in or on reserve for changes time or map or is cancelled, someone else puts them in a slot or they come off the reserve list, a swap is asked or answered, a squad note is posted, and sign-up closes within 24 hours while they haven't answered (once per op, by the scheduled job). Opening one marks it read and goes straight to it; "Mark all as read" clears the rest. Database triggers write them (`member_notices`), so they are caught however the change was made, and each member can only read their own. Read notices are deleted after 90 days and unread ones after a year by the scheduled job. Nothing here is posted to Discord.
- **Op sign-up extras.** The op page shows the five-part briefing (situation, mission, execution, sustainment, command and signal; leaders fill in whichever they need on the edit page, plus other notes) and, under Your sign-up, the kit list for your role (admins edit loadouts in Console → Catalogue). The **reserve list is a waitlist**: members see their place in line, and when someone leaves a slot of an upcoming op, the first reserve qualified for it is moved in and notified. **Swaps**: while sign-up is open, a slotted member can ask another slotted member to trade slots (both must hold each other's qualifications); the other accepts or declines from the op page.
- **Your ops and This week** on `/me`: the ops you're slotted in or on reserve for, the ones you attended with your role, and a strip with ops this week, how many you're in, sign-ups closing within 48 hours and unread notices.
- **Calendar feed**: each member has a private link on `/me` (`/calendar/<token>.ics`) to subscribe to in Google, Apple or Outlook calendars. It lists ops from the last 30 days on with your slot, and cancellations follow. "Make a new link" replaces it if it leaks.
- **Leader tools.**
  - *Inbox for leadership:* leaders and admins hear about new applications; admins about proposals waiting for sign-off (one notice per batch); a shop's staff about new requests (admins when the shop has no staff); and the leader who made an op when its attendance sheet is still open an hour after it ended (scheduled job).
  - *On the op page (leaders):* **Not answered** lists active members with no slot or answer, flagging logged leave, with **Remind them** (an inbox nudge to those not on leave, at most every 6 hours). **Updates** lets leaders message everyone slotted or on reserve; the messages stay on the op page.
  - *Planning:* the edit page flags members on leave in the slot pickers, shows the availability heatmap, and can **duplicate** an op as drafts for the next 1–12 weeks (details, briefing, cover and slots, not people). The attendance sheet marks members on leave so they can be excused.
  - *Console → Readiness:* the promotion board (next rank, what's still missing, time in rank, ops in rank, with Propose/Promote) and qualification coverage (holders against standing slots that need each qualification, people slotted without it, courses scheduled).
  - *Console → Log* (admins): the change history, filterable, including every rank change and op-slot qualification overrides.
- **Nudges** (scheduled job): "op starts within the hour" pings mentioning the slotted members, a welcome back when leave ends, and a leadership report of recruits with no op after 14 days (pinging their mentor) and members with no op for 21 days.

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

Staff posts sit beside tiers: a member on S1, S3 or S6 staff can read and work that shop's requests (not others), but approving still follows the rules above. Requests and their threads are visible only to the requester and the shop's staff; staff-only notes are hidden from the requester.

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

```bash
node tests/e2e/landing.cjs
```

```bash
node tests/e2e/hq.cjs
```

The engagement test also needs Supabase Storage (start without excluding `storage-api`) and the site started with `SUPABASE_SECRET_KEY`, `CRON_SECRET=local-test-cron` and the two Discord webhook variables pointing at a local listener:

```bash
node tests/e2e/engagement.cjs
```

Member tools (op notices, briefing, swaps, the reserve waitlist, calendar feed, squad notes, loadouts):

```bash
node tests/e2e/members.cjs
```

Leader tools (leadership notices, not answered and reminders, op messages, leave in planning, duplicating, readiness, the log):

```bash
node tests/e2e/leaders.cjs
```

The Net (channels, live messages between two browsers, mentions, editing and pins, access, phones). Needs Supabase Realtime in the local stack (`npx supabase start` runs it unless you exclude it):

```bash
node tests/e2e/comms.cjs
node tests/e2e/net_members.cjs
```

## Editing site text

Landing page text lives in `src/content/site.ts`, and the ORBAT preview in `src/content/orbat.ts`. An admin content screen comes in a later phase.

Three things in `src/content/site.ts` make the biggest difference once filled in:

- **`heroImage`**: put a darkened Bellum screenshot at `public/media/hero.jpg` and set `heroImage: "/media/hero.jpg"`.
- **`media`**: extra screenshots or YouTube clips, shown after the footage members submit and leaders approve. The landing-page Media section stays hidden until there is some.
- **`testimonials`**: short quotes from current members, with their permission. The section stays hidden while the list is empty.

## Wallpapers and op covers

The artwork in `public/wallpapers/` (listed in `src/content/wallpapers.json`) is used for the landing-page hero, the share image shown when the site is linked, and op covers. Every new op or training gets a random wallpaper as its cover; it shows on the op cards, the op page banner, the dashboard and the Discord announcement. Leaders can shuffle it or pick another on the op's edit page. The pages in the HQ menu (Ops, ORBAT, Squads, Members, Handbook, Media, Career) open with a banner of fixed artwork, set in `pageArt` in `src/content/nav.ts`.

To add more images (any size; they're converted to WebP at 1920 px and 800 px):

```bash
node scripts/add-wallpapers.mjs path/to/folder-or-images
```

Edit the `alt` descriptions in `src/content/wallpapers.json` afterwards. To change the hero and share image, set `"hero": true` on one entry, then run `node scripts/add-wallpapers.mjs --share`.

The landing page is four panels on desktop (the unit's intro, about, next operations, and requirements with the apply button) (`src/app/page.tsx`): visitors move sideways with the wheel, arrow keys, a trackpad swipe or the section bar, and each panel's wallpaper opens like a set of shutters. Pick a panel's backdrop with `art("<file name>", …)` there. Phones, and browsers without JavaScript, get the usual long page; reduced-motion settings skip the animation.

## Motion

Animation follows the slat language of the landing page, with two shared easings in `src/app/globals.css` (`--ease-slat` for wipes, `--ease-arrive` for things settling in).

- **Page changes:** a set of slats closes over the page and pulls back (`PageShutter` in `src/components/motion.tsx`).
- **Loading:** skeletons show a scan sweep instead of a pulse.
- **Banners:** artwork carries a film-grain and scratch layer.
- **The mark:** the logo sharpens in with an orange glow.
- **Op briefings:** briefing text types out.
- **Countdowns:** show seconds in the last hour, and a pulsing LIVE tag once an op starts.
- **Data:** fill bars grow, banner numbers count up, and cards and section headings rise in as they scroll into view.
- **Feedback:** your slot gets a stamp, the bell swings when a new notice arrives, and a member who swaps slots glides to the new one.
- **Phones:** the panel art opens as shutters.

Mark an element with `data-reveal` (rise in when scrolled to), `data-fill` (a bar whose width is set inline) or `data-type` (type out text) to use the same motion. Hiding only applies once JavaScript has started, so nothing is hidden without it. Reduced-motion settings turn all of it off.

## The Net

The site's text channels, under **The Net** in the header (the name is `commsName` in `src/content/nav.ts`).

- **Channels:**
  - The Platoon Net (every member) and the Recruit Net (recruits, their mentors and the leadership), each opening with a pinned introduction. Joining the unit posts a welcome on the Platoon Net.
  - A mentor chat for each recruit with a mentor: just the two of them. It opens when leadership assigns the mentor, passes to a new mentor (who can read it so far), and closes if the mentor is removed. Each message goes to the other person's inbox, one notice until they read it. Admins can't read it.
  - The Command Net for the leadership, a net for each squad and the platoon HQ element (1-1 Net, Platoon HQ Net), and one for each op.
  - An op's channel opens when the op is published.
  - It closes (read-only) when the op is completed or cancelled, and stays listed for 30 days, folded under "Closed".
- **Who's in:**
  - Squad channels: everyone slotted in the squad, plus admins.
  - Op channels: those slotted or on the reserve list, the op's author, and leaders.
  - Leadership: leaders and admins.
  - The database works this out (`channel_people` in the `20270104000000_comms` migration), so the pages, the live feed and mentions always agree.
- **Switching channels:** the channel list lives in the comms layout (`src/app/comms/layout.tsx`), so moving between channels swaps only the message pane, with a short slide-in; the current channel stays on screen until the next is ready. The list's unread counts update live.
- **Live:** new messages, edits and pins reach open pages through Supabase Realtime, which applies the same row-level security as any read. If the connection drops, the page checks every 15 seconds and catches up when it reconnects.
- **Mentions:**
  - `@callsign` sends that person an inbox notice that links to the message.
  - Leaders can use `@all` to tell everyone in the channel.
- **Moderation:**
  - Authors edit and delete their own messages.
  - Leaders pin messages and remove anyone's. Removals are written to the change log.
  - Each member can send at most 10 messages in 30 seconds.

- **Getting new members in:** the recruit checklist asks them to say hello on the Platoon Net; the dashboard has a card for The Net and a "Message your mentor" button; The Net leads the phone menu, and the menu button shows a dot for unread messages. Quiet channels offer starters (leaders on op nets get "Post the plan", "Kit check" and "Who's on?"). Mentioning someone who isn't on the net warns that they won't be told.
- **Phone alerts:** on by default as far as browsers allow: every member is offered them once (a "Turn on" banner, asked again 30 days after "Not now"), and a device that already allows notifications is subscribed without asking. Browsers require that one tap; no site can turn notifications on by itself. Members switch them off under the channel list, and stay off. Mentions and mentor-chat messages then arrive as notifications even with the site closed. On iPhone this needs the site added to the Home Screen first (the site has a web app manifest and a service worker, `public/sw.js`). Set in Vercel:
  - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`: a key pair from `npx web-push generate-vapid-keys`. Keep the private key secret.
  - `SUPABASE_SECRET_KEY` (see below): the server reads the browsers to alert with it.
  - Without these the switch doesn't appear and the inbox works as before. Each alert is sent once, right after the message is posted, and the scheduled job sends any that were missed within the hour.

Voice stays on Discord or in the game. Sign-in still uses Discord.

## Discord notifications

Set these in Vercel (Project → Settings → Environment Variables):

- `DISCORD_OPS_WEBHOOK_URL`: a webhook on your members' ops channel (Channel → Edit → Integrations → Webhooks). Op announcements, slot placements, the welcome post for new recruits, sign-up reminders, "starts within the hour" pings and welcome-backs.
- `DISCORD_APPLICATIONS_WEBHOOK_URL`: a webhook on a leadership channel. New applications and the check-in report.
- `CRON_SECRET`: any long random string. Scheduled calls must send it.
- `SUPABASE_SECRET_KEY`: Supabase → Project Settings → API Keys → secret key. Server-only; the scheduled job uses it to dedupe notices and read attendance. Without it only the daily sign-up reminder runs.

The scheduled jobs live at `/api/cron/tick`. Vercel's free plan runs crons once a day, so `vercel.json` calls it daily at 16:00 UTC as a fallback, and `.github/workflows/tick.yml` calls it every 10 minutes (needed for the one-hour pings). For the GitHub workflow, add two repository secrets (GitHub → Settings → Secrets and variables → Actions): `SITE_URL` (e.g. `https://ravenfallpmc.com`) and `CRON_SECRET` (the same value as in Vercel). Until both are set the workflow skips quietly. Each notice is sent once (logged in `notification_log`). Mentions need a Discord ID on the profile, which Discord sign-in fills in.
