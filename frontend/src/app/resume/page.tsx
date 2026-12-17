import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { links } from "@/data/links";
import { resumeExperience, resumeProfile, resumeProjects, resumeSkills } from "@/data/resume";

const title = "Prithvi Singh Chauhan · Résumé";
const description =
  "Résumé of Prithvi Singh Chauhan, full-stack AI developer in New Delhi and founder of StudioRig: production LLM applications, agentic workflows and ML models, deployed on AWS.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, siteName: "Prithvi Singh Chauhan", locale: "en_IN", type: "profile" },
};

const stripProtocol = (url: string) => url.replace(/^https?:\/\//, "");

/** The blue-pill route: a plain, fast, printable résumé. No 3D, no rain. */
export default function Resume() {
  return (
    <div className="min-h-dvh bg-[#f4f6f4] text-[#111] print:bg-white print:text-black">
      <nav
        aria-label="Résumé"
        className="mx-auto flex max-w-[760px] items-center justify-between px-6 pt-6 font-mono text-[11px] uppercase tracking-[0.22em] print:hidden sm:pt-8"
      >
        <Link href={links.hero} className="text-black/60 transition-colors hover:text-black touch:-my-3 touch:py-3">
          ← Enter the system
        </Link>
        <a href="/resume.pdf" download className="text-black/60 transition-colors hover:text-black touch:-my-3 touch:py-3">
          Download PDF
        </a>
      </nav>

      <main className="mx-auto max-w-[760px] px-6 pb-24 pt-14 motion-safe:animate-[fade-in_0.4s_ease-out_both] sm:pt-20 print:max-w-none print:px-0 print:pb-0 print:pt-0">
        <header>
          <h1 className="font-display text-[clamp(2.75rem,9vw,4.75rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.01em] [font-variation-settings:'opsz'_72]">
            Prithvi Singh Chauhan
          </h1>
          {/* The one Matrix nod: a phosphor green dark enough to read on off-white. */}
          <div className="mt-4 h-[2px] w-full bg-[#1f9d4f] print:bg-black" />
          <p className="mt-4 text-[17px] text-black/80">Full-stack AI developer · New Delhi, IN</p>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[15px] phone:[overflow-wrap:anywhere]">
            <li>
              <a href={`mailto:${links.email}`} className="underline decoration-black/25 underline-offset-4 hover:decoration-black">
                {links.email}
              </a>
            </li>
            <li>
              <a href={links.linkedin} className="underline decoration-black/25 underline-offset-4 hover:decoration-black">
                {stripProtocol(links.linkedin)}
              </a>
            </li>
            <li>
              <a href={links.github} className="underline decoration-black/25 underline-offset-4 hover:decoration-black">
                {stripProtocol(links.github)}
              </a>
            </li>
          </ul>
        </header>

        <Section id="profile" label="Profile">
          <p className="text-[16px] leading-relaxed text-black/85">{resumeProfile}</p>
        </Section>

        <Section id="experience" label="Experience">
          <div className="space-y-8">
            {resumeExperience.map((job) => (
              <article key={job.company} className="break-inside-avoid">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 className="text-[17px] font-semibold">
                    {job.company}{" "}
                    <span className="font-normal text-black/70">
                      · {job.role}
                      {job.link && (
                        <>
                          {" · "}
                          <a href={job.link} className="underline decoration-black/25 underline-offset-4 hover:decoration-black">
                            {stripProtocol(job.link)}
                          </a>
                        </>
                      )}
                    </span>
                  </h3>
                  <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-black/55">{job.dates}</p>
                </div>
                <Points points={job.points} />
              </article>
            ))}
          </div>
        </Section>

        <Section id="projects" label="Projects">
          <div className="space-y-8">
            {resumeProjects.map((project) => (
              <article key={project.name} className="break-inside-avoid">
                <h3 className="text-[17px] font-semibold">
                  {project.name}: <span className="font-normal text-black/70">{project.summary}</span>
                </h3>
                <Points points={project.points} />
                <ul aria-label={`${project.name} stack`} className="mt-3 flex flex-wrap gap-2">
                  {project.stack.map((tag) => (
                    <li
                      key={tag}
                      className="border border-black/20 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.15em] text-black/70"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </Section>

        <Section id="skills" label="Skills">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[8.5rem_1fr]">
            {resumeSkills.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="font-mono text-[11px] uppercase tracking-[0.15em] text-black/55 sm:pt-1">{label}</dt>
                <dd className="text-[15px] leading-relaxed text-black/85 max-sm:mb-2">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </main>
    </div>
  );
}

function Section({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="mt-14 print:mt-8">
      <h2 id={`${id}-heading`} className="mb-5 font-mono text-[11px] uppercase tracking-[0.3em] text-[#1f9d4f] print:text-black">
        {label}
      </h2>
      {children}
    </section>
  );
}

function Points({ points }: { points: string[] }) {
  return (
    <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-black/85 marker:text-black/30">
      {points.map((point) => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  );
}
