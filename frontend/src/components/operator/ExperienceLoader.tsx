"use client";

import dynamic from "next/dynamic";

// The experience reads localStorage, media queries and WebGL, so it only renders in the browser.
// ssr:false is only allowed inside a Client Component, so the page imports this wrapper.
const Experience = dynamic(() => import("@/components/operator/Experience"), { ssr: false });

export default function ExperienceLoader() {
  return <Experience />;
}
