import { About } from "@/components/landing/about";
import { Hero } from "@/components/landing/hero";
import { NextOps } from "@/components/landing/next-ops";
import { Panel } from "@/components/landing/panel";
import { ApplyCta, RequirementsFaq } from "@/components/landing/requirements-faq";
import { Shutters } from "@/components/landing/shutters";
import { wallpapers, type Wallpaper } from "@/lib/wallpapers";

/** A backdrop by name, falling back to the list order if it was removed. */
function art(name: string, fallback: number): Wallpaper | null {
  return wallpapers.find((w) => w.file === `${name}.webp`) ?? wallpapers[fallback % Math.max(wallpapers.length, 1)] ?? null;
}

// Desktop: four panels moved between sideways. Phones: the usual long page.
// Kept short on purpose: the ORBAT, media and the rest have their own pages.
export default function Home() {
  return (
    <Shutters>
      <Panel label="Ravenfall" fill>
        <Hero />
      </Panel>
      <Panel label="The unit" wallpaper={art("rangers", 1)}>
        <About />
      </Panel>
      <Panel label="Operations" wallpaper={art("buddy-team", 2)}>
        <NextOps />
      </Panel>
      <Panel label="Enlist" wallpaper={art("handshake", 5)}>
        <RequirementsFaq />
        <ApplyCta />
      </Panel>
    </Shutters>
  );
}
