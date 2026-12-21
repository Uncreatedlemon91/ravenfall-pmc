import { Suspense } from "react";
import { About } from "@/components/landing/about";
import { RecentActivity } from "@/components/landing/activity";
import { Hero } from "@/components/landing/hero";
import { Media } from "@/components/landing/media";
import { NextOps } from "@/components/landing/next-ops";
import { Panel } from "@/components/landing/panel";
import { ApplyCta, RequirementsFaq } from "@/components/landing/requirements-faq";
import { Shutters } from "@/components/landing/shutters";
import { StatsBand } from "@/components/landing/stats-band";
import { Structure } from "@/components/landing/structure";
import { Testimonials } from "@/components/landing/testimonials";
import { wallpapers, type Wallpaper } from "@/lib/wallpapers";

/** A backdrop by name, falling back to the list order if it was removed. */
function art(name: string, fallback: number): Wallpaper | null {
  return wallpapers.find((w) => w.file === `${name}.webp`) ?? wallpapers[fallback % Math.max(wallpapers.length, 1)] ?? null;
}

// Desktop: a row of panels moved between sideways. Phones: the usual long page.
export default function Home() {
  return (
    <Shutters>
      <Panel label="Ravenfall" fill>
        <Hero />
      </Panel>
      <Panel label="The unit" wallpaper={art("rangers", 1)}>
        <About />
        <Suspense fallback={null}>
          <StatsBand />
        </Suspense>
      </Panel>
      <Panel label="Operations" wallpaper={art("buddy-team", 2)}>
        <NextOps />
      </Panel>
      <Panel label="Structure" wallpaper={art("weapons-squad", 3)}>
        <Structure />
      </Panel>
      <Panel label="In the field" wallpaper={art("smoke", 4)}>
        <Testimonials />
        <Suspense fallback={null}>
          <RecentActivity />
        </Suspense>
        <Suspense fallback={null}>
          <Media />
        </Suspense>
      </Panel>
      <Panel label="Enlist" wallpaper={art("handshake", 5)}>
        <RequirementsFaq />
        <ApplyCta />
      </Panel>
    </Shutters>
  );
}
