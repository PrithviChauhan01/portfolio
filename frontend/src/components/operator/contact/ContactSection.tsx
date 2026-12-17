"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { links } from "@/data/links";
import { MOBILE_QUERY, useMediaQuery } from "../shared/device";
import { decodeElements } from "../shared/decode";
import SendMessage from "./SendMessage";
import type { SceneAnim, Zone } from "../types";

gsap.registerPlugin(ScrollTrigger);

// --- Feel ---------------------------------------------------------------------------------
const FLOOD_START = "top bottom"; // edge rain starts flooding back as the section enters...
const FLOOD_END = "top 30%"; // ...and is full hero rain by here
// The HUD fades out from here, and is gone the moment the footer starts to come into view
// (whatever the viewport or section height), so the two never overlap.
const HUD_FADE_START = "top 30%";
const DECODE_DURATION = 1.2; // seconds for the email to decode
const COPIED_FOR = 2000; // ms the button reads COPIED
const SURGE_PEAK = 0.25; // seconds for the hover surge to build
const SURGE_DECAY = 1.2; // seconds for it to die away
// ------------------------------------------------------------------------------------------

const BUTTON =
  "inline-flex items-center justify-center border border-[#3dff7a]/45 px-6 py-3 font-mono text-[12px] uppercase tracking-[0.28em] text-[#c9f7d6] transition-colors hover:border-[#3dff7a] hover:text-[#d8ffe4] focus-visible:border-[#3dff7a] focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-dashed focus-visible:outline-white/30 max-sm:w-full touch:min-h-12";

type Props = {
  anim: RefObject<SceneAnim>;
  hudLayer: RefObject<HTMLDivElement | null>;
  reducedMotion: boolean;
  onZoneChange: (zone: Zone) => void;
  onReplay: () => void;
};

/** The final screen: open a channel (contact) and the footer. */
export default function ContactSection({ anim, hudLayer, reducedMotion, onZoneChange, onReplay }: Props) {
  const rootRef = useRef<HTMLElement>(null);
  const emailRef = useRef<HTMLSpanElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const scrambleRef = useRef<HTMLSpanElement>(null);
  const surge = useRef<gsap.core.Timeline | null>(null);
  const decode = useRef<gsap.core.Timeline | null>(null);
  const [copied, setCopied] = useState<"copied" | "select" | null>(null);
  // Phones and tablets: if the address doesn't fit on one line, it breaks at the @ only.
  const mobile = useMediaQuery(MOBILE_QUERY);
  const [mailbox, domain] = links.email.split("@");
  const copiedTimer = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const scene = anim.current; // the same object for the component's lifetime

    const ctx = gsap.context(() => {
      // The rain floods back in as this screen scrolls up.
      ScrollTrigger.create({
        trigger: root,
        start: FLOOD_START,
        end: FLOOD_END,
        onUpdate: (self) => {
          // Reduced motion: no gradual flood (the rain only re-renders on zone changes anyway).
          if (!reducedMotion) anim.current.flood = self.progress;
        },
        onLeaveBack: () => {
          anim.current.flood = 0;
        },
      });
      ScrollTrigger.create({
        trigger: root,
        start: "top 55%",
        onEnter: () => {
          if (reducedMotion) anim.current.flood = 1;
          onZoneChange("contact");
        },
        onLeaveBack: () => {
          if (reducedMotion) anim.current.flood = 0;
          onZoneChange("skills");
        },
      });
      if (hudLayer.current) {
        gsap.to(hudLayer.current, {
          autoAlpha: 0,
          ease: "none",
          scrollTrigger: {
            trigger: root,
            start: HUD_FADE_START,
            endTrigger: footerRef.current,
            end: "top bottom",
            scrub: true,
            invalidateOnRefresh: true,
          },
        });
      }

      // The email decodes in, letter by letter, when it scrolls into view. The real text stays
      // in the DOM (and selectable); it's transparent while a scramble overlay plays over it.
      const email = emailRef.current;
      const scramble = scrambleRef.current;
      if (!reducedMotion && email && scramble) {
        gsap.set(email, { color: "transparent" });
        scramble.textContent = "";
        ScrollTrigger.create({
          trigger: email,
          start: "top 80%",
          once: true,
          onEnter: () => {
            decode.current = decodeElements([scramble], { duration: DECODE_DURATION }).eventCallback("onComplete", () => {
              gsap.set(email, { clearProps: "color" });
              scramble.textContent = "";
            });
          },
        });
      }
    }, root);

    return () => {
      decode.current?.kill();
      surge.current?.kill();
      window.clearTimeout(copiedTimer.current);
      scene.flood = 0;
      scene.surge = 0;
      ctx.revert();
    };
  }, [anim, hudLayer, reducedMotion, onZoneChange]);

  // Hovering the email sends a signal: the rain near the cursor briefly speeds up and brightens.
  const sendSignal = () => {
    if (reducedMotion) return;
    surge.current?.kill();
    surge.current = gsap
      .timeline()
      .to(anim.current, { surge: 1, duration: SURGE_PEAK, ease: "power2.out" })
      .to(anim.current, { surge: 0, duration: SURGE_DECAY, ease: "power2.in" });
  };

  // The button's answer: copied, or (no clipboard at all) the address is selected to copy by hand.
  const showCopy = (state: "copied" | "select") => {
    setCopied(state);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(null), COPIED_FOR);
  };

  /** Select the address on the page (so it can be copied by hand, or by execCommand). */
  const selectAddress = () => {
    const email = emailRef.current;
    const selection = window.getSelection();
    if (!email || !selection) return false;
    const range = document.createRange();
    range.selectNodeContents(email);
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  };

  /**
   * The Clipboard API where there is one (secure origins only: not http://192.168.x.x), else
   * the old execCommand copy of the selected address, else just the selection. Never throws.
   */
  const copyAddress = () => {
    const legacyCopy = () => {
      let ok = false;
      try {
        ok = selectAddress() && document.execCommand("copy");
      } catch {
        ok = false;
      }
      showCopy(ok ? "copied" : "select");
    };
    try {
      // Called directly in the click handler, so the browser treats it as a user gesture.
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(links.email).then(() => showCopy("copied"), legacyCopy);
      } else {
        legacyCopy();
      }
    } catch {
      legacyCopy();
    }
  };

  return (
    <section ref={rootRef} data-scene aria-labelledby="channel-heading" className="relative z-[7] flex min-h-svh flex-col">
      {/* Same soft vignette as the hero, so the text sits cleanly on the rain. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_42%_at_50%_50%,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.7)_45%,rgba(0,0,0,0)_100%)] max-sm:bg-[radial-gradient(ellipse_85%_45%_at_50%_50%,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.7)_45%,rgba(0,0,0,0)_100%)]"
      />

      <div className="relative flex flex-1 flex-col items-center justify-center px-5 py-28 text-center short:py-16">
        <h2 id="channel-heading" className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#3dff7a]/60 sm:text-[12px]">
          Transmission target
        </h2>

        <p className="relative mt-5 max-w-full font-display text-[min(8.5vw,7rem)] font-extrabold leading-none tracking-[-0.01em] text-[#e6ffee] [font-variation-settings:'opsz'_72] phone:text-[clamp(1.75rem,8.5vw,3.5rem)] short:text-[clamp(1.75rem,6vw,3.5rem)]">
          <span ref={emailRef} onPointerEnter={sendSignal} className="[overflow-wrap:anywhere] mob:[overflow-wrap:normal]">
            {mobile ? (
              <>
                {mailbox}
                <wbr />@{domain}
              </>
            ) : (
              links.email
            )}
          </span>
          <span
            ref={scrambleRef}
            aria-hidden
            data-text={links.email}
            className="pointer-events-none absolute inset-0 whitespace-nowrap text-center mob:whitespace-normal mob:[overflow-wrap:anywhere]"
          />
        </p>

        <div className="mt-10 flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row sm:gap-4">
          <button type="button" onClick={copyAddress} className={`${BUTTON} cursor-pointer`}>
            <span aria-live="polite">{copied === "copied" ? "Copied" : copied === "select" ? "Select and copy" : "Copy address"}</span>
          </button>
          <SendMessage className={BUTTON} />
        </div>

        <nav aria-label="Channels" className="mt-10">
          <ul className="flex flex-wrap justify-center gap-x-8 gap-y-3 font-mono text-[12px] uppercase tracking-[0.28em]">
            <li>
              <ChannelLink href={links.linkedin} external>
                LinkedIn
              </ChannelLink>
            </li>
            <li>
              <ChannelLink href={links.github} external>
                GitHub
              </ChannelLink>
            </li>
            <li>
              <ChannelLink href={links.resume}>Résumé</ChannelLink>
            </li>
            <li>
              <ChannelLink href={links.playground}>Playground</ChannelLink>
            </li>
          </ul>
        </nav>
      </div>

      <footer
        ref={footerRef}
        className="relative grid gap-2 px-5 pb-6 font-mono text-[10px] uppercase tracking-[0.22em] text-[#3dff7a]/45 sm:flex sm:items-end sm:justify-between sm:px-9 sm:pb-8 sm:text-[11px] max-sm:text-center mob:pb-[max(1.5rem,env(safe-area-inset-bottom))] mob:pl-[max(1.25rem,env(safe-area-inset-left))] mob:pr-[max(1.25rem,env(safe-area-inset-right))]"
      >
        <p>© 2026 Prithvi Singh Chauhan</p>
        <p>
          <button
            type="button"
            onClick={onReplay}
            className="cursor-pointer uppercase tracking-[0.22em] transition-colors hover:text-[#d8ffe4] focus-visible:text-[#d8ffe4] focus-visible:outline-1 focus-visible:outline-dashed focus-visible:outline-white/30"
          >
            Replay intro
          </button>
        </p>
      </footer>
    </section>
  );
}

function ChannelLink({ href, external, children }: { href: string; external?: boolean; children: string }) {
  const className =
    "group inline-flex items-center gap-2 text-[#c9f7d6] transition-colors hover:text-[#d8ffe4] focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-dashed focus-visible:outline-white/30 touch:min-h-12";
  const arrow = (
    <span aria-hidden className="text-[#3dff7a]/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
      ↗
    </span>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      {arrow}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
      {arrow}
    </Link>
  );
}
