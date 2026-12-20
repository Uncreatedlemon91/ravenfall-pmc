import { media } from "./site";

/** Main navigation, shared by the desktop header and the mobile menu. */
export const mainNav = [
  { href: "/#about", label: "About" },
  { href: "/ops", label: "Ops" },
  { href: "/orbat", label: "ORBAT" },
  // The media section only shows once it has footage.
  ...(media.length > 0 ? [{ href: "/#media", label: "Media" }] : []),
  { href: "/#faq", label: "FAQ" },
];
