"use client";

import { Component, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { links } from "@/data/links";

// The experience reads localStorage, media queries and WebGL, so it only renders in the browser.
// ssr:false is only allowed inside a Client Component, so the page imports this wrapper.
const Experience = dynamic(() => import("@/components/operator/Experience"), { ssr: false });

export default function ExperienceLoader() {
  // cacheComponents keeps this page alive (hidden) while another route is open. A fresh
  // navigation here (a link, router.push) gets a new bfcacheId, so the experience starts clean
  // instead of reappearing as it was left (e.g. black, mid blue pill). Browser Back/Forward keep
  // the id; Experience handles that case itself.
  const { bfcacheId } = useRouter();
  return (
    <ExperienceBoundary key={bfcacheId}>
      {(retry) => <Experience forceHero={retry} />}
    </ExperienceBoundary>
  );
}

/**
 * The page is never left black: if the experience throws, log it and start it again straight
 * in the hero; if that throws too, show a plain hero (name, tagline, links) instead.
 */
class ExperienceBoundary extends Component<
  { children: (retry: boolean) => ReactNode },
  { failed: boolean; retried: boolean }
> {
  state = { failed: false, retried: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[experience] crashed; falling back to the hero", error);
    // First crash: try once more, straight in the hero. A second one: the static hero.
    this.setState((s) => (s.retried ? s : { failed: false, retried: true }));
  }
  render() {
    const { failed, retried } = this.state;
    if (failed) return retried ? <StaticHero /> : null;
    // A different element for the retry, so React builds a fresh tree instead of reusing the failed one.
    return retried ? <div className="contents">{this.props.children(true)}</div> : this.props.children(false);
  }
}

/** The last resort: readable, on black, no WebGL. */
function StaticHero() {
  return (
    <div className="fixed inset-0 flex flex-col justify-end bg-black p-6 pb-[12vh] font-mono text-[#c9f7d6] sm:p-12">
      {/* The server-rendered h1 in app/page.tsx is what screen readers get. */}
      <p aria-hidden className="font-display text-[clamp(2.5rem,9vw,6rem)] font-extrabold uppercase leading-[0.9] text-[#d8ffe4]">
        Prithvi
        <br />
        Singh Chauhan
      </p>
      <p aria-hidden className="mt-5 text-[11px] uppercase tracking-[0.25em] text-[#c9f7d6]/70">
        Full-stack AI developer · agents, LLM systems, automation
      </p>
      <p className="mt-8 flex gap-6 text-[11px] uppercase tracking-[0.25em]">
        <Link href={links.resume} className="underline underline-offset-4">
          Résumé
        </Link>
        <a href={`mailto:${links.email}`} className="underline underline-offset-4">
          Email
        </a>
      </p>
    </div>
  );
}
