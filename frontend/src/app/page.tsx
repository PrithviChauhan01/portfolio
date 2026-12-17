import ExperienceLoader from "@/components/operator/ExperienceLoader";
import { links } from "@/data/links";
import { operatorBio, operatorFile, skillGroups } from "@/data/operator";
import { projects } from "@/data/projects";

export default function Home() {
  return (
    <main>
      {/* The visible name and HUD are client-only and aria-hidden; this is the server-rendered text. */}
      <h1 className="sr-only">Prithvi Singh Chauhan</h1>
      <p className="sr-only">Full-stack AI developer: agents, LLM systems, automation.</p>
      <dl className="sr-only">
        <dt>Operator</dt>
        <dd>Prithvi Singh Chauhan, freelance full-stack AI developer</dd>
        <dt>Node</dt>
        <dd>New Delhi, IN</dd>
        <dt>Status</dt>
        <dd>Open for work</dd>
        <dt>Local time</dt>
        <dd>India Standard Time (IST)</dd>
      </dl>
      <section className="sr-only" aria-labelledby="programs-heading">
        <h2 id="programs-heading">Programs</h2>
        {projects.map((project) => (
          <article key={project.id}>
            <h3>{project.name}</h3>
            <p>{project.pitch}</p>
            <ol>
              {project.log.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ol>
            <dl>
              <dt>Role</dt>
              <dd>{project.role}</dd>
              <dt>Stack</dt>
              <dd>{project.stack.join(", ")}</dd>
              <dt>Year</dt>
              <dd>{project.year}</dd>
              <dt>Status</dt>
              <dd>{project.status}</dd>
            </dl>
          </article>
        ))}
      </section>
      <section className="sr-only" aria-labelledby="about-heading">
        <h2 id="about-heading">Operator file</h2>
        <dl>
          {operatorFile.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {operatorBio.map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </section>
      <section className="sr-only" aria-labelledby="skills-heading">
        <h2 id="skills-heading">Skills</h2>
        {skillGroups.map((group) => (
          <div key={group.name}>
            <h3>{group.name}</h3>
            <ul>
              {group.skills.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      {/* Contact for crawlers only: the visible contact scene is itself fully accessible, so this
          copy is hidden from assistive tech (and out of the tab order) to avoid reading it twice. */}
      <section className="sr-only" aria-hidden>
        <h2>Contact</h2>
        <p>{links.email}</p>
        <a href={`mailto:${links.email}`} tabIndex={-1}>
          Send message
        </a>
        <a href={links.linkedin} tabIndex={-1}>
          LinkedIn
        </a>
        <a href={links.github} tabIndex={-1}>
          GitHub
        </a>
        <a href={links.resume} tabIndex={-1}>
          Résumé
        </a>
      </section>
      <ExperienceLoader />
    </main>
  );
}
