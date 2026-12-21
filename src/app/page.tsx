import { Suspense } from "react";
import { About } from "@/components/landing/about";
import { RecentActivity } from "@/components/landing/activity";
import { Hero } from "@/components/landing/hero";
import { Media } from "@/components/landing/media";
import { NextOps } from "@/components/landing/next-ops";
import { ApplyCta, RequirementsFaq } from "@/components/landing/requirements-faq";
import { StatsBand } from "@/components/landing/stats-band";
import { Structure } from "@/components/landing/structure";
import { Testimonials } from "@/components/landing/testimonials";

export default function Home() {
  return (
    <>
      <Hero />
      <About />
      <Suspense fallback={null}>
        <StatsBand />
      </Suspense>
      <NextOps />
      <Structure />
      <Testimonials />
      <Suspense fallback={null}>
        <RecentActivity />
      </Suspense>
      <Suspense fallback={null}>
        <Media />
      </Suspense>
      <RequirementsFaq />
      <ApplyCta />
    </>
  );
}
