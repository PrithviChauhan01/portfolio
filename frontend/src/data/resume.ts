/** Résumé content for /resume. No education section and no phone number, by design. */

import { projects } from "./projects";

const log = (id: string) => projects.find((p) => p.id === id)!.log;

export const resumeProfile =
  "Software developer specialising in AI systems and machine learning, building production LLM applications, agentic workflows and ML models end to end, from backend APIs to AWS deployment. I learn new frameworks fast, work well with clients and cross-functional teams, and communicate clearly from debating and public speaking.";

export const resumeExperience: { company: string; role: string; link?: string; dates: string; points: string[] }[] = [
  {
    company: "StudioRig",
    role: "Founder & Lead Developer",
    link: "https://thestudiorig.com",
    dates: "June 2026 – Present",
    points: log("studiorig"),
  },
  {
    company: "Ishaare.com",
    role: "AI Systems Developer",
    dates: "January 2026 – June 2026",
    points: [
      "Built embedding-based matchmaking: Hugging Face embeddings in pgvector, re-ranked by weighted preferences.",
      "Trained a PyTorch fake-profile classifier, served via FastAPI, flagging inauthentic accounts before users see them.",
      "Built dead-account detection on PostgreSQL activity data, pulling inactive profiles out of recommendations.",
    ],
  },
  {
    company: "IBM",
    role: "Summer Intern",
    dates: "June 2025 – July 2025",
    points: [
      "Built a physics-based destruction system for real-time graphics in a mentor-guided programme.",
      "Selected for a small Graphics & Gaming cohort, each member paired with an industry mentor.",
      "Worked remotely with an assigned mentor, iterating on design and implementation through feedback.",
    ],
  },
];

export const resumeProjects: { name: string; summary: string; points: string[]; stack: string[] }[] = [
  {
    name: "AIOS",
    summary: "Agentic AI platform with privacy-aware LLM orchestration",
    points: log("aios"),
    stack: ["Python", "FastAPI", "ChromaDB", "AWS"],
  },
  {
    name: "Simulr",
    summary: "AI-powered process simulation",
    points: log("simulr"),
    stack: ["Python", "Flask", "Ollama", "Groq"],
  },
];

export const resumeSkills: [label: string, value: string][] = [
  ["AI & ML", "Gen AI, Agentic AI, LLM integration, Agent orchestration, RAG, Matching & anomaly detection"],
  ["Languages", "Python, TypeScript, JavaScript, SQL, HTML5, CSS3"],
  ["Frameworks", "FastAPI, Pydantic, Next.js, PyTorch, TensorFlow, Hugging Face, vLLM, LangChain, LangGraph"],
  ["Data & Cloud", "PostgreSQL, Supabase, pgvector, AWS (Lambda, EC2, Bedrock, CloudWatch, S3), REST APIs"],
  ["Tools", "Docker, Git, GitHub, GitHub Actions, MLflow"],
];
