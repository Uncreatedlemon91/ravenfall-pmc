# Ravenfall Platoon Site — Design Document

**Status:** v0.7 — Phases 1–5 built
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

Everyone signs in with **Discord**. There are no site passwords. Anyone who signs in but is not yet a member (for example, an applicant) is a **guest**: they can see their own profile and submit one application.

| Tier | Who | Can do |
|---|---|---|
| **Public** | Anyone, not signed in | View landing page, op schedule (titles and times only), media, ORBAT (names and ranks); submit an application |
| **Member** | Approved members (Recruit and up) | Everything public, plus: full OPORDs, claim or leave slots they are qualified for, view own record, edit own profile (callsign, time zone, bio) |
| **Leader** | SL, FTL (and anyone granted Leader) | Everything Member, plus: write and edit OPORDs, take attendance, edit their own squad's ORBAT slots, propose quals, awards and promotions for their squad, write disciplinary notes |
| **Admin** | PL, PSG | Everything: all squads, ranks, roles, quals, awards, approve applications, approve promotions, grant tiers, read all disciplinary notes, site content |

The permission tier is stored separately from rank, so a Corporal can act as an FTL without a rank change. Permissions are enforced in the database (Supabase Row-Level Security), not just hidden in the UI.

---

## 3. Visual design

**Direction: dark and premium.** A modern gaming-unit look: restrained, high contrast, with one strong accent.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#1B1C1F` | Page background (dark graphite grey) |
| `--surface` | `#24262A` | Cards, panels |
| `--surface-2` | `#2D3035` | Raised panels, table rows on hover |
| `--border` | `#3B3E45` | Hairlines |
| `--text` | `#ECECEC` | Body text |
| `--text-muted` | `#9B9EA6` | Secondary text |
| `--accent` | `#F07A1A` | Orange: primary buttons (with dark text), active states, links |
| `--accent-hover` | `#FF9442` | Hover |
| `--ok` / `--warn` | `#3FB950` / `#E6C34F` | Status: attending, LOA, etc. |

- **Typography:** a condensed, uppercase display face for headings (e.g. *Oswald* or *Barlow Condensed*) and a clean sans for body (*Inter*). Monospace (*JetBrains Mono*) for callsigns, times and grid references.
- **Imagery:** full-bleed, darkened Bellum screenshots in the hero, with a subtle orange glow. No emblem for v1: the brand is a **RAVENFALL** text wordmark (condensed uppercase, wide letter-spacing, orange rule beneath). An emblem can be swapped in later.
- **Voice (hybrid):** the public landing page speaks as a private military company ("Ravenfall PMC", contracts, operators, deployments). Inside the tool, language follows Ranger doctrine: platoon, squads, ranks, OPORDs, slots.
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

1. **Hero.** RAVENFALL wordmark, one-line tagline, primary button **Apply**, secondary button **Join our Discord**.
2. **About and ethos.** Who we are, play style (how serious, what is expected), core values in 3–4 short cards. Written in the PMC voice: I draft the copy, leadership edits it in `/admin/content`.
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
               Completes selection (RASP qualification)
                       ▼
               Promotion to PVT (recorded in promotion history)
```

**Application form fields:** Discord identity (automatic), in-game name, age confirmation (**18+ only**; under-18 applications are blocked), region and time zone, prior mil-sim or unit experience, hours of Bellum played, typical availability (days and times), preferred role, how they found us, free text "why Ravenfall".

Leaders see the full application, can add internal comments, then approve or deny.

---

## 7. ORBAT

Ravenfall fields as a **Bellum Ranger Regiment platoon**. Roles, element names and callsigns come from the official [Bellum Field Manual](https://playbellum.com/guide/field-manual) (chapters 3 and 4), so the site's ORBAT matches what members see on the in-game Deployment Menu.

### Core structure (small platoon)

Bellum opens only the first two rifle squads (callsigns **1-1** and **1-2**) on servers with fewer than 36 players, and an in-game squad is nine soldiers. Ravenfall's standing ORBAT is therefore two rifle squads, plus Platoon HQ when numbers allow.

```
RAVENFALL — PLATOON HQ (Ranger Headquarters)
├── PL   Platoon Leader          carries the Patrol Base, holds platoon command
├── PSG  Platoon Sergeant        carries the ORP
├── MED  Platoon Medic           carries the CCP
└── RSTA Drone Operator
│
├── 1-1 RIFLE SQUAD
│   ├── SL   Squad Leader        Reconstitution, C4, construction items
│   ├── ALPHA  FTL · AR · GRN · MED
│   └── BRAVO  FTL · AR · GRN · RFL
│
└── 1-2 RIFLE SQUAD (same layout)
```

About 22 slots. The squad Medic sits in Alpha and the Rifleman in Bravo, as on the in-game roster.

### Expansion elements (from the field manual, added when Ravenfall grows)

| Element | Seats | In-game notes |
|---|---|---|
| Further rifle squads (1-3 …) | as above | Open at 36+ players on the server |
| **Weapons Squad** | 3 × MMG team (Gun Team Leader + Machine Gunner, M240) and 1 × HAT team (HAT Team Leader + HAT Gunner, Carl Gustaf) | The HAT Team Leader is the Weapons Squad's designated medic. Can overwatch as one element or attach gun teams to rifle squads |
| **Ranger Reconnaissance (RRC)** | Team Leader, RRC Grenadier, Automatic Rifleman, Medic | Released into the AO early. Needs 20+ players on the team |
| **Mortar team** | Mortar Team Leader, Mortar Gunner (M224 60 mm) | Needs 30+ players. Mortar seats have 2 lives, not 3 |
| **Sniper team (SNOT)** | Spotter (leads), Sniper (MRAD) | Full-size matches only |

The tree is data, not code: admins add squads and elements without a code change.

### Roles (Ranger kits)

| Code | Role | Kit and duties (field manual) |
|---|---|---|
| PL | Platoon Leader | Platoon command, B-TAK control points, Patrol Base |
| PSG | Platoon Sergeant | Objective Rally Point (resupply) |
| PMED | Platoon Medic | Casualty Collection Point, medical net |
| RSTA | Drone Operator | Platoon drone |
| SL | Squad Leader | Rifleman kit + B-TAK marking, construction items, C4. Reconstitution (squad spawns on them) |
| FTL | Fireteam Leader | Rifleman kit + marking smoke, M18A1 Claymore and similar. Leads a 4-soldier team |
| RFL | Rifleman | Rifle, sidearm, grenades, smoke, bandages and tourniquets, cross-load ammunition |
| AR | Automatic Rifleman | M249 belt-fed light machine gun |
| GRN | Grenadier | M320 grenade launcher (HE, thermobaric, smoke) |
| MED | Medic | Blood bags, stimulants, depressants. Medical net |
| GTL | Gun Team Leader | Carbine, extra M240 belts, links belts into the gun |
| MG | Machine Gunner | M240 medium machine gun |
| HTL | HAT Team Leader | Carl Gustaf HE and flechette rounds, advanced medical supplies |
| HAT | HAT Gunner | Carl Gustaf recoilless rifle |
| RRC-TL / RRC-GRN | Recon Team Leader / Recon Grenadier | Light kit, fast movement, binoculars, claymores |
| MTL / MTG | Mortar Team Leader / Gunner | M224 mortar, fire missions on the command radio |
| SPT / SNP | Spotter / Sniper | Laser range finder and URGI / MRAD, range card |

### Display

- A tree chart: HQ card at the top, squad columns beneath, fireteam cards inside each squad, using Bellum-style callsigns (1-1, 1-2, Alpha, Bravo).
- Each slot card shows: rank insignia, callsign, role icon and code (e.g. `AR`), and status dot (Active / LOA / Vacant).
- Vacant slots are dimmed and labelled "Vacant".
- Click a member to open their record.
- Admins and Leaders (for their own squad) can drag members between slots in an edit mode.

### Ranks (75th Ranger Regiment / US Army)

The field manual has no rank table. The Ranger Regiment faction is modelled on the 75th Ranger Regiment, which wears US Army ranks, so Ravenfall uses those, with typical Ranger positions:

| Rank | Grade | Typical Ravenfall position |
|---|---|---|
| RCT Recruit (unit rank, not Army) | — | Applicant accepted, in selection |
| PVT Private | E-2 | Rifleman |
| PFC Private First Class | E-3 | Rifleman, Grenadier |
| SPC Specialist | E-4 | Automatic Rifleman, Medic, Gunner, specialist roles |
| CPL Corporal | E-4 | Junior Fireteam Leader |
| SGT Sergeant | E-5 | Fireteam Leader, Gun/HAT Team Leader |
| SSG Staff Sergeant | E-6 | Squad Leader |
| SFC Sergeant First Class | E-7 | Platoon Sergeant |
| 2LT Second Lieutenant | O-1 | Platoon Leader |
| 1LT First Lieutenant | O-2 | Platoon Leader (senior) |

Ranks live in a table with an order, so they can be renamed or extended (e.g. adding MSG or CPT for a company later).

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
- Optional map image or attachments. *(Not in v1: orders are plain text with line breaks; post maps in Discord for now.)*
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

**How stats are counted:** every completed op since the member joined counts. Present and Late count as attended. Excused ops, and ops that fall inside leave the member logged, are left out. Any other op, including one they didn't sign up for, counts as missed. The overview flags **Inactive** (nothing attended in 30 days) and **At risk** (under half in 30 days).

---

## 10. Qualifications and awards

### Qualifications

Admins maintain the catalogue (name, code, description, icon). A Leader (SL/FTL) **proposes** a qual for a member; an Admin (PL/PSG) **approves** it. Only approved quals unlock slots. Proposed starting set, built from the Ranger roles in §7:

| Code | Qualification | Unlocks slots |
|---|---|---|
| `RASP` | Ravenfall selection ("RASP", after the Ranger Assessment and Selection Program). Replaces generic basic training | No slot; required for promotion RCT → PVT |
| `AR` | Automatic Rifleman | AR |
| `GRN` | Grenadier | GRN, RRC-GRN |
| `MED` | Combat Medic | MED, PMED, HTL (together with `HAT`) |
| `FTL` | Fireteam Leader course | FTL |
| `SL` | Squad Leader course | SL |
| `PLT` | Platoon leadership | PL, PSG |
| `MG` | Machine gun crew | MG, GTL (with `FTL`) |
| `HAT` | Heavy anti-tank crew | HAT, HTL |
| `RSTA` | Drone operator | RSTA |
| `RRC` | Ranger reconnaissance | RRC seats (plus the role qual, e.g. `GRN`) |
| `MORT` | Mortar crew | MTL, MTG |
| `SNOT` | Sniper / spotter | SPT, SNP |

Each role carries its required quals by default; a slot can override them. **Rifleman needs no qualification**, so Recruits can attend ops as Riflemen while working through selection.

### Awards and promotions

- **Awards** are a catalogue with a ribbon image, name, description and precedence order, awarded with a citation, date and awarding officer.
- **Promotions** are proposed by Leaders, approved by Admins and recorded in promotion history. A rank can require quals (e.g. SGT requires `FTL`, SSG requires `SL`).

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
                    callsign, rank_id, tier (guest|member|leader|admin),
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
| **1. Foundation** ✅ | Project setup, Supabase schema and RLS, Discord login, design system, landing page with static content |
| **2. Recruiting** ✅ | Application form, admin review, approve → Recruit flow |
| **3. ORBAT and records** ✅ | ORBAT chart and editor, member records, ranks, quals, awards, promotions, notes |
| **4. Ops** ✅ | OPORD editor, op ORBAT, qualification-gated slot claiming, op schedule on landing page |
| **5. Attendance and stats** ✅ | Attendance sheet, member stats, inactivity overview |
| **Later** | Discord bot (op announcements, reminders, role sync), calendar (.ics) export, after-action reports |

---

## 13. Decisions log

| # | Question | Decision |
|---|---|---|
| 1 | Fireteam seats | Alpha: FTL, AR, GRN, MED. Bravo: FTL, AR, GRN, RFL |
| 2 | Logo | Text wordmark only for v1 |
| 3 | Wardogs | Not mentioned on the site |
| 4 | Tone | Hybrid: PMC identity on the landing page, Ranger doctrine inside the tool |
| 5 | Domain | `ravenfallpmc.com`, on Vercel; `*.vercel.app` until DNS is connected |
| 6 | Quals | Leaders propose, Admins approve |
| 7 | Age | 18+ only |
| 8 | Copy | Claude drafts About, ethos and FAQ; leadership edits |
| 9 | Fan-unit disclaimer | None |
| 10 | Colours | Dark graphite grey with an orange accent (replaced the original near-black and crimson) |

### Still open

- Pointing `ravenfallpmc.com` DNS at Vercel (leadership, at the registrar; steps in the README).
