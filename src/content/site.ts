// Landing-page copy and settings. Draft text in the Ravenfall PMC voice
// (DESIGN.md §3, §5): leadership edits this here until the admin content
// screen lands in a later phase.

export const site = {
  name: "Ravenfall",
  fullName: "Ravenfall PMC",
  tagline: "Private Military Contractors",
  description:
    "Ravenfall is a disciplined, squad-based Bellum unit fielding a Ranger platoon. Structured ops, real leadership, no lone wolves.",
  discordInviteUrl: process.env.NEXT_PUBLIC_DISCORD_INVITE_URL ?? "",
  // Optional: put a darkened Bellum screenshot at public/media/hero.jpg and set this.
  heroImage: null as string | null,
};

export const hero = {
  eyebrow: "Now contracting operators",
  headline: "We arrive when it matters.",
  body: "Ravenfall is a private military company operating in Bellum. We deploy as a full Ranger platoon: planned operations, a real chain of command, and operators who move as one.",
};

export const about = {
  eyebrow: "The Company",
  title: "Who we are",
  paragraphs: [
    "Ravenfall takes contracts that need professionals. Every operation is scheduled in advance, every slot has a qualified operator, and every operator knows their job before the round starts.",
    "In the field we fight as a Bellum Ranger platoon: platoon headquarters, rifle squads of nine, and fireteams of four. Comms are clean, leaders are trained, and nobody is left to figure it out alone.",
    "We are serious about the work and relaxed about everything else. Show up, communicate, and improve, and you will have a place here.",
  ],
  values: [
    {
      title: "Discipline",
      body: "Fire control, comms brevity and following the plan. Freedom inside the framework, not outside it.",
    },
    {
      title: "Cohesion",
      body: "We move as fireteams and squads. Nobody wanders off, nobody gets left behind.",
    },
    {
      title: "Competence",
      body: "Every kit is earned through training. Qualified operators fill qualified slots.",
    },
    {
      title: "Respect",
      body: "No toxicity on comms or off. Debrief the mistake, not the person.",
    },
  ],
};

export const requirements = {
  eyebrow: "Enlistment",
  title: "Requirements",
  items: [
    "18 years of age or older",
    "Bellum installed and a working microphone",
    "Discord, with push-to-talk",
    "Able to attend at least two operations a month",
    "Willing to learn and follow a chain of command",
    "English on comms",
  ],
};

export const faq = [
  {
    q: "Do I need mil-sim experience?",
    a: "No. New operators start as Recruits and go through Ravenfall Selection (RASP), where we teach the basics: comms, movement, fire control and the Rifleman kit. You can attend operations as a Rifleman from day one.",
  },
  {
    q: "How often do you run operations?",
    a: "The schedule is posted on this site. Operations are announced in advance and you sign up for your slot on the site, so you can plan around them.",
  },
  {
    q: "How do I get to play Medic, Grenadier or a leadership role?",
    a: "Each kit has its own qualification. Leaders put you forward once you have shown you are ready, and platoon leadership signs it off. Once qualified, those slots unlock for you on the op sign-up.",
  },
  {
    q: "What time zone are you in?",
    a: "Operation times are shown in your own time zone on this site. Tell us your region and availability on the application.",
  },
  {
    q: "Why “PMC” if you play the Ranger faction?",
    a: "Ravenfall is the company; the Ranger Regiment is the contract we field under in Bellum. Same structure, same doctrine, our own name.",
  },
];

// Placeholder gallery: replace with real screenshots (public/media/…) or
// YouTube / Twitch links. Admin management arrives in a later phase.
export const media: { kind: "image" | "youtube"; src: string; caption: string }[] = [];

// What happens after someone applies: shown under the landing-page call to
// action and on the apply page.
export const enlistmentSteps = [
  { title: "Apply", body: "Sign in with Discord and fill in the form. It takes about five minutes." },
  { title: "Review", body: "Leadership reads every application and may reach out to you on Discord." },
  { title: "Join as Recruit", body: "Once approved you are on the roster as a Recruit (RCT), with your in-game name as callsign." },
  { title: "Deploy and train", body: "Claim a Rifleman slot from day one, and pass Selection (RASP) to earn Private." },
];

// Quotes from current operators, shown on the landing page once there is at
// least one. Use real members' words, with their permission. Example:
//   { quote: "First unit where the plan survives contact.", name: "Viper", role: "Fireteam Leader, 1-1" },
export const testimonials: { quote: string; name: string; role: string }[] = [];
