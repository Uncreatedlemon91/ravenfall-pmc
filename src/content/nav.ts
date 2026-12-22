/** Visitors' navigation, shared by the desktop header and the mobile menu. */
export const mainNav = [
  { href: "/ops", label: "Ops" },
  { href: "/orbat", label: "ORBAT" },
  { href: "/media", label: "Media" },
  { href: "/#faq", label: "FAQ" },
];

export type MenuItem = { href: string; label: string; blurb: string; code?: string };

/**
 * Members' HQ menu: the field pages, the staff shops and the unit pages,
 * under one "HQ" button in the header (and grouped in the mobile menu).
 */
export const hqMenu: { title: string; items: MenuItem[] }[] = [
  {
    title: "Field",
    items: [
      { href: "/ops", label: "Operations", blurb: "Schedule, sign-up and debriefs" },
      { href: "/orbat", label: "ORBAT", blurb: "The platoon and who holds each slot" },
      { href: "/squads", label: "Squads", blurb: "Rosters, attendance and commendations" },
    ],
  },
  {
    title: "Staff shops",
    items: [
      { href: "/hq#s1", code: "S1", label: "Personnel", blurb: "Transfers, status, promotions, records" },
      { href: "/hq#s3", code: "S3", label: "Operations & Training", blurb: "Courses, check rides, op ideas" },
      { href: "/hq#s6", code: "S6", label: "Communications", blurb: "Discord, this site, suggestions" },
    ],
  },
  {
    title: "Unit",
    items: [
      { href: "/members", label: "Members", blurb: "Everyone in Ravenfall" },
      { href: "/handbook", label: "Handbook", blurb: "SOPs, guides and quizzes" },
      { href: "/media", label: "Media", blurb: "Footage and screenshots" },
      { href: "/career", label: "Career", blurb: "Ranks and qualifications ahead" },
    ],
  },
];

/** Paths the HQ menu covers, so its button can show as current. */
export const hqPaths = ["/hq", ...hqMenu.flatMap((g) => g.items.map((i) => i.href.split("#")[0]))];

/** Banner artwork for each page in the HQ menu (names in src/content/wallpapers.json). */
export const pageArt = {
  ops: "rangers",
  orbat: "weapons-squad",
  squads: "buddy-team",
  members: "sunset-2",
  handbook: "m249",
  media: "sunset",
  career: "gustaf",
  console: "fire",
  dashboard: "weapons",
  notifications: "school",
  apply: "gun-team",
  login: "trench",
} as const;

/** What the site's text channels are called in the header, menus and pages. */
export const commsName = "The Net";
