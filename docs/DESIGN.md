# Ravenfall Platoon Site — Design Document

**Status:** Draft v0.1 — for review
**Game:** [Bellum](https://playbellum.com/)
**Unit:** Ravenfall PMC (platoon)

---

## 1. Purpose

The Ravenfall site does two jobs:

1. **Recruiting landing page.** Tells a prospective player who Ravenfall is, shows upcoming ops and media, and takes applications.
2. **Unit management tool.** Holds the platoon's ORBAT, member records, operation orders (OPORDs), slot sign-ups and attendance, replacing spreadsheets and pinned Discord messages.

### Goals

- A recruit can go from first visit to submitted application in under 3 minutes.
- A member can find the next op and claim a slot in under 30 seconds.
- Leadership can publish an OPORD with its slot list in one sitting, and take attendance in under a minute after an op.
- Running cost: **$0/month** at platoon scale.

### Non-goals (v1)

- Replacing Discord for chat or voice.
- A Discord bot (announcements or role sync). Possible later; see §12.
- Multi-unit or company-level structure.

---

## 2. Users and permissions

Everyone signs in with **Discord**. There are no site passwords.

| Tier | Who | Can do |
|---|---|---|
| **Public** | Anyone, not signed in | View landing page, op schedule (titles and times only), media, ORBAT (names and ranks); submit an application |
| **Member** | Approved members (Recruit and up) | Everything public, plus: full OPORDs, claim or leave slots they are qualified for, view own record, edit own profile (callsign, time zone, bio) |
| **Leader** | SL, TL (and anyone granted Leader) | Everything Member, plus: write and edit OPORDs, take attendance, edit their own squad's ORBAT slots, propose quals, awards and promotions for their squad, write disciplinary notes |
| **Admin** | PL, PSG | Everything: all squads, ranks, roles, quals, awards, approve applications, approve promotions, grant tiers, read all disciplinary notes, site content |

The permission tier is stored separately from rank, so a Corporal can act as a TL without a rank change. Permissions are enforced in the database (Supabase Row-Level Security), not just hidden in the UI.

---

## 3. Visual design

**Direction: dark and premium.** A modern gaming-unit look: restrained, high contrast, with one strong accent.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0A0A0B` | Page background |
| `--surface` | `#141416` | Cards, panels |
| `--surface-2` | `#1C1C1F` | Raised panels, table rows on hover |
| `--border` | `#2A2A2E` | Hairlines |
| `--text` | `#EDEDED` | Body text |
| `--text-muted` | `#8A8A90` | Secondary text |
| `--accent` | `#C8102E` | Crimson: primary buttons, active states, links |
| `--accent-hover` | `#E0243F` | Hover |
| `--ok` / `--warn` | `#3FB950` / `#D29922` | Status: attending, LOA, etc. |

- **Typography:** a condensed, uppercase display face for headings (e.g. *Oswald* or *Barlow Condensed*) and a clean sans for body (*Inter*). Monospace (*JetBrains Mono*) for callsigns, times and grid references.
- **Imagery:** full-bleed, darkened Bellum screenshots in the hero, with a subtle crimson gradient. A raven emblem as the logo mark (needs artwork; see §13).
- **Motion:** short fades and slides only (150–250 ms). No parallax-heavy effects; the roster tool must feel fast.
- **Layout:** desktop-first for the management tool, fully responsive. Op schedule, slot claim and profile must work well on phones.
- **Rank insignia:** small US Army chevron and bar icons next to names everywhere a member appears.

---

## 4. Site map

```
/                       Landing (public)
├── /about              Ethos, how we play, standards
├── /ops                Op schedule (public list; details for members)
│   └── /ops/[id]       OPORD + slot sign-up
├── /orbat              Standing ORBAT chart
├── /media              Gallery
├── /apply              Application form
├── /members            Member directory (members only)
│   └── /members/[id]   Member record
├── /me                 My profile, my ops, my quals
└── /admin              Leadership console
    ├── applications
    ├── members         ranks, tiers, status
    ├── orbat           edit structure and slots
    ├── ops             create and edit OPORDs, attendance
    ├── quals           qualification catalogue
    ├── awards          award catalogue
    └── content         landing text, media
```

---

## 5. Landing page (recruits)

Sections, top to bottom:

1. **Hero.** Logo, "RAVENFALL" headline, one-line tagline, primary button **Apply**, secondary button **Join our Discord**.
2. **About and ethos.** Who we are, play style (how serious, what is expected), core values in 3–4 short cards.
3. **Next ops.** The next 3 operations: name, date and time shown in the visitor's own time zone, open slots count.
4. **Structure preview.** A compact ORBAT graphic, so recruits see an organised unit.
5. **Media.** A grid of screenshots and embedded YouTube/Twitch clips; opens in a lightbox.
6. **Requirements and FAQ.** Age, region, schedule, microphone, etc.
7. **Apply call-to-action** and footer (Discord link, socials).

---

## 6. Recruitment pipeline

```
Visitor ──► /apply (signs in with Discord, fills form)
         ──► Application: PENDING
                │
      Leadership reviews in /admin/applications
         ┌──────┴──────┐
      DENIED        APPROVED
     (reason,          │
      optional)        ▼
               Member created: rank RCT (Recruit), tier Member,
               Discord invite link shown
                       │
               Completes Basic Training (BCT qualification)
                       ▼
               Promotion to PVT (recorded in promotion history)
```

**Application form fields:** Discord identity (automatic), in-game name, age (18+ confirmation or age field; to decide), region and time zone, prior mil-sim or unit experience, hours of Bellum played, typical availability (days and times), preferred role, how they found us, free text "why Ravenfall".

Leaders see the full application, can add internal comments, then approve or deny.

---

## 7. ORBAT

### Structure (small platoon, room to grow)

```
RAVENFALL PLATOON HQ
├── PL  — Platoon Leader (2LT/1LT)
├── PSG — Platoon Sergeant (SFC)
├── RTO — Radio Operator
└── Medic
│
├── 1st SQUAD
│   ├── SL — Squad Leader (SSG/SGT)
│   ├── ALPHA FT: TL, AR, Grenadier, Rifleman
│   └── BRAVO FT: TL, AR, Grenadier, Rifleman
│
└── 2nd SQUAD (same layout)
```

About 22 slots. The tree is data, not code: admins can add a 3rd squad, a weapons team or attachments later without a code change.

> Role names above are placeholders. They will be replaced by Bellum's actual classes/kits (see §13, open question 1).

### Display

- A tree chart: HQ card at the top, squad columns beneath, fireteam cards inside each squad.
- Each slot card shows: rank insignia, callsign, role icon, and status dot (Active / LOA / Vacant).
- Vacant slots are shown in a dimmed style with a "Vacant" label.
- Click a member to open their record.
- Admins and Leaders (for their own squad) can drag members between slots and edit slots in an edit mode.

### Ranks (US Army)

`RCT` Recruit → `PVT` → `PFC` → `SPC` → `CPL` → `SGT` → `SSG` → `SFC` → `2LT` → `1LT`

Ranks are stored in a table with an order, so they can be renamed or extended.

---

## 8. Member records

Each member has a record page:

| Section | Contents | Visible to |
|---|---|---|
| Header | Rank insignia, callsign, Discord name and avatar, current slot, status (Active / LOA / Reserve / Discharged), join date | Public (name, rank) / Members (all) |
| Qualifications | Earned quals with date and who signed them off | Members |
| Awards and ribbons | Ribbon rack graphic; click for citation and date | Members |
| Promotion history | Timeline: rank, date, approved by | Members |
| Attendance | Ops attended, percentage over the last 30/90 days, streak | The member themselves + Leaders |
| Disciplinary notes | Warnings and notes with author and date | **Leaders and Admins only. Never visible to the member.** |

Members can set their own callsign, time zone, short bio and LOA dates (with a reason, seen by leadership only).

---

## 9. Operations (OPORD) and slot sign-up

### Creating an op

A Leader or Admin creates an op with:

- Name, date and time (stored in UTC and shown in each viewer's time zone), duration, game mode or map.
- An **OPORD in five-paragraph format**, each paragraph a rich-text field:
  1. **Situation:** enemy forces, friendly forces, terrain
  2. **Mission:** who, what, when, where, why
  3. **Execution:** commander's intent, concept of operations, tasks to units
  4. **Sustainment:** resupply, medical, reinforcement
  5. **Command and Signal:** chain of command, radio frequencies or channels, signals
- Optional map image or attachments.
- **Op ORBAT:** a copy of the standing ORBAT made when the op is created, which can then be edited for that op only (add, remove or retitle slots).
- Status: Draft → Published → Completed / Cancelled.

### Slot sign-up (claim a slot, gated by qualifications)

- Each slot has a role and a set of **required qualifications**.
- When the OPORD is published, members open the op page and **claim an open slot**.
- A slot is **locked** for a member who lacks any of its required qualifications. A locked slot shows a lock icon and lists what is missing (e.g. "Requires: Medic qualification").
- One slot per member per op. A member can leave a slot until a cut-off set by leadership (e.g. 2 hours before start).
- Leaders can always assign or remove anyone, including overriding a qualification lock (recorded in the log).
- The qualification check is enforced by a database function, so it cannot be bypassed from the browser.
- Members who are not in a slot can still mark "Attending as reserve" or "Absent".

### Attendance

After the op, a Leader opens the attendance sheet, pre-filled with everyone slotted. They mark each member **Present / Late / Absent / Excused** with one click, and can add walk-ins. Completing attendance sets the op to Completed. Attendance stats feed member records and an admin overview (who is going inactive).

---

## 10. Qualifications and awards

- **Qualifications** are a catalogue maintained by Admins (name, short code, description, icon). A Leader proposes a qual for a member, and an Admin approves it (or Leaders may award directly; to decide). **BCT** (Basic Training) is built in and gates promotion from RCT to PVT.
- Qualifications are linked to slot roles as requirements (e.g. Medic slot requires `MED`; SL slot requires `NCO-1`).
- **Awards** are a catalogue with a ribbon image, name, description and precedence order. Awarded with a citation, date and the awarding officer.
- **Promotions** are proposed by Leaders and approved by Admins, and recorded in promotion history.

---

## 11. Technical architecture

| Layer | Choice | Why |
|---|---|---|
| Front end | **Next.js** (App Router, TypeScript), **Tailwind CSS**, shadcn/ui components | Widely used, fast, server-rendered public pages for search and link previews |
| Hosting | **Vercel** free tier | Free, deploys on each push to `main` |
| Database | **Supabase** Postgres (free tier) | Free, includes auth and storage; Row-Level Security for permissions |
| Auth | Supabase Auth with **Discord OAuth** | Members already use Discord |
| File storage | Supabase Storage | Media gallery, ribbon images, OPORD maps |
| Time zones | Store UTC; display with the viewer's browser time zone | |

### Data model (first pass)

```
profiles            id (= auth user), discord_id, discord_name, avatar_url,
                    callsign, rank_id, tier (member|leader|admin),
                    status (active|loa|reserve|discharged), timezone, bio, joined_at
ranks               id, code, name, sort_order, insignia_url
units               id, parent_id, name, kind (platoon|squad|fireteam|element), sort_order
roles               id, name, code, icon            -- Bellum classes/kits
slots               id, unit_id, role_id, title, sort_order, member_id (standing holder)
slot_requirements   slot_id | role_id, qualification_id
qualifications      id, code, name, description, icon
member_quals        member_id, qualification_id, awarded_at, awarded_by, status (proposed|approved)
awards              id, name, description, ribbon_url, precedence
member_awards       id, member_id, award_id, citation, awarded_at, awarded_by
promotions          id, member_id, from_rank_id, to_rank_id, date, proposed_by, approved_by, status
notes               id, member_id, author_id, body, severity, created_at   -- leader/admin only
operations          id, name, starts_at, duration_min, map, status, created_by,
                    situation, mission, execution, sustainment, command_signal, signup_cutoff
op_slots            id, op_id, unit_label, role_id, title, sort_order, member_id
op_responses        op_id, member_id, response (reserve|absent)
attendance          op_id, member_id, state (present|late|absent|excused), recorded_by
applications        id, discord_id, answers (json), status, reviewed_by, review_note, created_at
media               id, kind (image|youtube|twitch), url, caption, op_id, sort_order
audit_log           id, actor_id, action, target, details, created_at
```

Slot requirements are attached to roles by default (e.g. every Medic slot needs MED), and can be overridden per slot.

---

## 12. Roadmap

| Phase | Scope |
|---|---|
| **1. Foundation** | Project setup, Supabase schema and RLS, Discord login, design system, landing page with static content |
| **2. Recruiting** | Application form, admin review, approve → Recruit flow |
| **3. ORBAT and records** | ORBAT chart and editor, member records, ranks, quals, awards, promotions, notes |
| **4. Ops** | OPORD editor, op ORBAT, qualification-gated slot claiming, op schedule on landing page |
| **5. Attendance and stats** | Attendance sheet, member stats, inactivity overview |
| **Later** | Discord bot (op announcements, reminders, role sync), calendar (.ics) export, after-action reports |

---

## 13. Open questions

1. **Bellum roles and kits.** What are the in-game classes and kits, and which qualifications should gate each? *(You said you'll provide this list.)*
2. **Logo.** Is there an existing Ravenfall emblem, or do we need a placeholder raven mark?
3. **"Wardogs."** The README says Ravenfall is a PMC group in Wardogs. Is Wardogs a parent community, a faction or a server? Should the site mention or link it?
4. **Domain.** Custom domain (e.g. `ravenfall.gg`) or the free `*.vercel.app` address for now?
5. **Age policy.** Minimum age for applicants?
6. **Who awards quals?** Can Leaders award quals directly, or only propose them for Admin approval?
7. **Content.** Who writes the About / ethos text and FAQ? I can draft placeholder copy.
