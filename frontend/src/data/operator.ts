/** The operator file (about) and skills upload (stack). */

export const operatorFile: [label: string, value: string][] = [
  ["File", "PSC-0415"],
  ["Name", "Prithvi Singh Chauhan"],
  ["Role", "Full-stack AI developer"],
  ["Base", "New Delhi, IN"],
  ["Clearance", "Open for work"],
];

export const operatorBio = [
  "I build AI systems that do real work: agent platforms, LLM applications, ML models and the software around them, from backend APIs to AWS deployment. I also run StudioRig, where creative studios run their projects and billing on software I've built.",
  "I came to engineering through design. Figma, Blender and brand identity work taught me how software should feel, and 3D and real-time rendering is why this site looks the way it does. I care about both the system and the last pixel.",
  "Right now I'm looking for AI Automation Developer and full-stack AI roles, and taking on freelance builds.",
];

export const skillGroups: { name: string; skills: string[] }[] = [
  {
    name: "AI & ML",
    skills: ["Gen AI", "Agentic AI", "LLM integration", "Agent orchestration", "RAG", "Matching & anomaly detection"],
  },
  { name: "Languages", skills: ["Python", "TypeScript", "JavaScript", "SQL", "HTML5", "CSS3"] },
  {
    name: "Frameworks",
    skills: ["FastAPI", "Pydantic", "Next.js", "PyTorch", "TensorFlow", "Hugging Face", "vLLM", "LangChain", "LangGraph"],
  },
  {
    name: "Data & Cloud",
    skills: ["PostgreSQL", "Supabase", "pgvector", "AWS (Lambda, EC2, Bedrock, CloudWatch, S3)", "REST APIs"],
  },
  { name: "Tools", skills: ["Docker", "Git", "GitHub", "GitHub Actions", "MLflow"] },
  { name: "Design & 3D", skills: ["Figma", "Adobe Creative Suite", "Blender", "Three.js"] },
];
