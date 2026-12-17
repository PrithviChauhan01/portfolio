"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import BootSequence from "./boot/BootSequence";
import ChoiceButtons from "./choice/ChoiceButtons";
import { playDive } from "./dive/diveTimeline";
import Hud from "./hud/Hud";
import { isLiteDevice, REDUCED_MOTION_QUERY, usePrefersReducedMotion } from "./shared/hooks";
import { isTouchDevice } from "./shared/device";
import { jumpToTop, startSmoothScroll } from "./shared/smoothScroll";
import { clearIntroChoice, readIntroChoice, saveIntroChoice, type IntroChoice } from "./shared/storage";
import HeroName from "./hero/HeroName";
import ProgramsSection, { type WarpPhase } from "./programs/ProgramsSection";
import OperatorFile from "./file/OperatorFile";
import SkillsUpload from "./skills/SkillsUpload";
import ContactSection from "./contact/ContactSection";
import { projects } from "@/data/projects";
import { createSceneAnim, type Pill, type Stage, type Zone } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

// three.js loads in parallel while the boot text types.
const Scene = dynamic(() => import("./Scene"), { ssr: false });
const HeroHead = dynamic(() => import("./hero/HeroHead"), { ssr: false });

/**
 * Returning visitors land in the hero. ?intro in the URL ignores the saved choice and plays
 * the intro (boot + pills; with reduced motion the boot is skipped, as everywhere).
 */
function initialStage(): Stage {
  const params = new URLSearchParams(window.location.search);
  // ?hero (the résumé's way back in): straight to the hero, without saving a choice.
  if (params.has("hero")) return "hero";
  const replay = params.has("intro");
  if (!replay && readIntroChoice()) return "hero";
  return window.matchMedia(REDUCED_MOTION_QUERY).matches ? "choice" : "boot";
}

export default function Experience() {
  const router = useRouter();
  const reducedMotion = usePrefersReducedMotion();
  const [stage, setStage] = useState<Stage>(initialStage);
  const [hovered, setHovered] = useState<Pill | null>(null);
  const [diveSkippable, setDiveSkippable] = useState(false); // the red pill's dive is playing
  const anim = useRef(createSceneAnim(stage));
  const timeline = useRef<gsap.core.Animation | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const hudLayerRef = useRef<HTMLDivElement>(null);
  const warpBarRef = useRef<HTMLDivElement>(null);
  const [zone, setZone] = useState<Zone>("hero");
  const [warpPhase, setWarpPhase] = useState<WarpPhase>("idle");
  const [programIndex, setProgramIndex] = useState(0);
  const programsShown = zone === "programs";
  const warping = zone === "hero" && warpPhase !== "idle";

  useEffect(() => {
    // The page always starts at the top: the intro and the warp depend on it.
    window.history.scrollRestoration = "manual";
    // ?hero has done its job (see initialStage): tidy the address bar.
    if (new URLSearchParams(window.location.search).has("hero")) window.history.replaceState(null, "", "/");
    router.prefetch("/resume");
    // The hero head's 3D model loads while the boot text types (low-end desktops use the photo;
    // touch devices always use the model, with fewer points on slower ones).
    if (isTouchDevice() || !isLiteDevice()) import("./hero/HeroHead").then((m) => m.preloadHead());
    // Touch devices: the address bar showing and hiding resizes the viewport's height. Don't
    // recalculate every scroll trigger for that (it makes pinned scenes jump).
    if (isTouchDevice()) ScrollTrigger.config({ ignoreMobileResize: true });
    return () => {
      timeline.current?.kill();
    };
  }, [router]);

  // Weighted smooth scrolling (Lenis) while the page scrolls, i.e. after the intro.
  // Reduced motion keeps plain native scrolling.
  useEffect(() => {
    if (stage !== "hero" || reducedMotion) return;
    return startSmoothScroll();
  }, [stage, reducedMotion]);

  // Operator file and skills: the rain comes back, but only faint and slow at the edges.
  // Calm stays on in contact: there the scroll-driven flood (ContactSection) restores full rain.
  useEffect(() => {
    const calm = zone === "file" || zone === "skills" || zone === "contact" ? 1 : 0;
    const tween = gsap.to(anim.current, { calm, duration: reducedMotion ? 0 : calm ? 1.4 : 0.3, ease: "power1.inOut" });
    return () => {
      tween.kill();
    };
  }, [zone, reducedMotion]);

  const finishBoot = useCallback(() => {
    setStage("choice");
    timeline.current = gsap.to(anim.current, { pillsIn: 1, duration: 0.9, ease: "power3.out" });
  }, []);

  const enterHero = useCallback((choice: IntroChoice) => {
    saveIntroChoice(choice);
    timeline.current?.kill();
    anim.current.heroMix = 1;
    setStage("hero");
  }, []);

  /** Skip the rest of the dive: jump the timeline to its end, which lands in the hero. */
  const skipDive = useCallback(() => {
    timeline.current?.progress(1);
  }, []);

  /** HUD "Replay": forget the choice and run the intro again from the boot. */
  const replay = useCallback(() => {
    clearIntroChoice();
    timeline.current?.kill();
    jumpToTop();
    const start: Stage = reducedMotion ? "choice" : "boot";
    Object.assign(anim.current, createSceneAnim(start));
    setHovered(null);
    setDiveSkippable(false);
    setZone("hero");
    setWarpPhase("idle");
    setProgramIndex(0);
    setStage(start);
  }, [reducedMotion]);

  const choose = useCallback(
    (pill: Pill) => {
      if (stage !== "choice") return;
      setHovered(null);
      saveIntroChoice(pill);

      if (pill === "blue") {
        setStage("dive"); // hides the buttons; the blue pill stays put under the fade
        if (reducedMotion || !fadeRef.current) {
          router.push("/resume");
        } else {
          timeline.current = gsap.to(fadeRef.current, {
            opacity: 1,
            duration: 0.6,
            ease: "power2.in",
            onComplete: () => router.push("/resume"),
          });
        }
        return;
      }

      if (reducedMotion) {
        enterHero("red");
        return;
      }
      timeline.current?.kill();
      setStage("dive");
      setDiveSkippable(true);
      timeline.current = playDive(anim.current, () => {
        setDiveSkippable(false);
        setStage("hero");
      });
    },
    [stage, reducedMotion, router, enterHero],
  );

  return (
    // Every visual layer is fixed; in the hero stage the page scrolls through ProgramsSection.
    <div ref={rootRef} className="relative bg-black">
      <Scene
        stage={stage}
        hovered={hovered}
        anim={anim}
        reducedMotion={reducedMotion}
        eventSource={rootRef}
        paused={programsShown}
        zone={zone}
      />

      {stage === "boot" && <BootSequence onDone={finishBoot} />}
      {stage === "choice" && <ChoiceButtons hovered={hovered} onHover={setHovered} onChoose={choose} />}
      {stage === "hero" && (
        <>
          <HeroName anim={anim} reducedMotion={reducedMotion} />
          <HeroHead anim={anim} reducedMotion={reducedMotion} active={zone === "hero"} />
          <ProgramsSection
            anim={anim}
            reducedMotion={reducedMotion}
            zone={zone}
            index={programIndex}
            warpBar={warpBarRef}
            hudLayer={hudLayerRef}
            onZoneChange={setZone}
            onIndexChange={setProgramIndex}
            onWarpPhase={setWarpPhase}
          />
          <OperatorFile reducedMotion={reducedMotion} />
          <SkillsUpload reducedMotion={reducedMotion} onZoneChange={setZone} />
          <ContactSection
            anim={anim}
            hudLayer={hudLayerRef}
            reducedMotion={reducedMotion}
            onZoneChange={setZone}
            onReplay={replay}
          />
          {/* Wrapper so the contact scene can fade the HUD out over the footer. */}
          <div ref={hudLayerRef}>
            <Hud
              onReplay={replay}
              light={programsShown || (zone === "hero" && warpPhase === "white")}
              pulse={zone === "hero" && !warping}
              progressBar={warping ? warpBarRef : undefined}
              status={
                {
                  hero: warping ? "Loading programs" : "Scroll to load programs",
                  programs: `Loading program ${pad(programIndex + 1)}/${pad(projects.length)}`,
                  file: "Accessing operator file",
                  skills: "Uploading operator skills",
                  contact: "Channel open",
                }[zone]
              }
            />
          </div>
        </>
      )}

      {/* Skip only ever skips time, never the choice: the typing goes straight to the pills, and
          the red pill's dive goes straight to the hero. Nothing to skip while the pills wait. */}
      {(stage === "boot" || (stage === "dive" && diveSkippable)) && (
        <button
          type="button"
          onClick={stage === "boot" ? finishBoot : skipDive}
          className="fixed right-4 top-4 z-20 cursor-pointer p-2 font-mono text-[11px] uppercase tracking-[0.25em] text-[#c9f7d6]/60 transition-colors hover:text-[#d8ffe4] focus-visible:text-[#d8ffe4] focus-visible:outline-1 focus-visible:outline-dashed focus-visible:outline-white/30 sm:right-7 sm:top-7 phone:right-[max(0.5rem,env(safe-area-inset-right))] phone:top-[max(0.5rem,env(safe-area-inset-top))] phone:p-4"
        >
          {stage === "boot" ? "Skip intro" : "Skip"}
        </button>
      )}

      <div ref={fadeRef} className="pointer-events-none fixed inset-0 z-30 bg-black opacity-0" />
    </div>
  );
}
