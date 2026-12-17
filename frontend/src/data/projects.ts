export type Project = {
  id: "aios" | "studiorig" | "simulr";
  name: string;
  pitch: string; // one line
  log: string[]; // program log: the description, one line per point
  role: string;
  stack: string[];
  year: string;
  status: string;
  link: string;
};

// Placeholders marked TODO are for Prithvi to fill in.
export const projects: Project[] = [
  {
    id: "aios",
    name: "AIOS",
    pitch: "Agentic AI platform with privacy-aware LLM orchestration.",
    log: [
      "Orchestrates 8 agents across 9 LLM providers, including AWS Bedrock, at zero inference cost with automatic failover.",
      "Sensitive data stays on-device: rule-based plus local-LLM PII classification and an encrypted vault. No PII reaches the cloud.",
      "Agents run real tools (email, scheduling, RAG) behind human approval, preventing hallucinated actions.",
      "Deployed on AWS (EC2, S3, CloudWatch), with a sub-second voice interface (speech to text, LLM, text to speech) on a 4GB GPU.",
    ],
    role: "Architecture, backend, deployment", // TODO confirm wording
    stack: ["Python", "FastAPI", "ChromaDB", "AWS"],
    year: "TODO",
    status: "Deployed on AWS",
    link: "TODO",
  },
  {
    id: "studiorig",
    name: "StudioRig",
    pitch: "Studio management software for creative studios.",
    log: [
      "Founded and run the startup solo, with 3 clients so far, including Luma Edit Labs and PK Photography.",
      "Fixed-price custom builds for video and creative studios in about 2 weeks; the code is handed over to the client.",
      "Project pipeline with fixed stages and bounce-backs, versioned client review rounds, and an editor capacity view.",
      "Monthly invoice drafts with rollover, Google Calendar reminders, overdue flags and freelancer offboarding, all automated.",
      "Product designed in Figma; every custom build is scoped in a written PRD first.",
    ],
    role: "Founder & Lead Developer",
    stack: ["Next.js", "TypeScript", "FastAPI", "PostgreSQL", "Supabase", "Figma"],
    year: "2026",
    status: "Live, 3 clients",
    link: "https://thestudiorig.com",
  },
  {
    id: "simulr",
    name: "Simulr",
    pitch: "AI-powered process simulation.",
    log: [
      "Turns a plain-language process description into an animated, step-by-step simulation.",
      "The LLM is held to a server-validated JSON scene schema, so every output renders.",
      "Runs fully offline on local LLaMA 3.2 via Ollama, or on Groq cloud with one env variable.",
      "Custom animation engine with eased interpolation and reduced-motion support.",
    ],
    role: "TODO",
    stack: ["Python", "Flask", "Ollama", "Groq"],
    year: "TODO",
    status: "TODO",
    link: "TODO",
  },
];
