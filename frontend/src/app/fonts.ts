import { Big_Shoulders, JetBrains_Mono } from "next/font/google";

// Hero name. Google merged "Big Shoulders Display" into this family: the Display cut is
// optical size 72 (set with font-variation-settings where the name is styled).
export const nameFont = Big_Shoulders({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-name",
});

// Console text: boot lines, HUD, labels, tagline.
export const monoFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono-op",
});
