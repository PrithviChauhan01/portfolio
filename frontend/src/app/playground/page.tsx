import type { Metadata } from "next";
import PlaygroundLoader from "@/components/playground/PlaygroundLoader";

export const metadata: Metadata = {
  title: "Playground · Prithvi Singh Chauhan",
  description: "SNAKE.EXE: a snake game played on the Matrix rain's own grid.",
};

export default function Playground() {
  return (
    <main>
      <h1 className="sr-only">SNAKE.EXE: a Matrix rain snake game</h1>
      <p className="sr-only">
        Arrow keys or WASD to move, Space or P to pause, Enter to start, Escape to exit. On touch screens, swipe to
        move and tap to start.
      </p>
      <PlaygroundLoader />
    </main>
  );
}
