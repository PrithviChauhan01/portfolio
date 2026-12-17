"use client";

import dynamic from "next/dynamic";

// The game reads the window, input devices and WebGL, so it only renders in the browser.
// ssr:false is only allowed inside a Client Component, so the page imports this wrapper.
const SnakeGame = dynamic(() => import("./SnakeGame"), { ssr: false });

export default function PlaygroundLoader() {
  return <SnakeGame />;
}
