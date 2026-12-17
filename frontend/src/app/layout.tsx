import type { Metadata, Viewport } from "next";
import { monoFont, nameFont } from "./fonts";
import "./globals.css";

const title = "Prithvi Singh Chauhan — Operator";
const description =
  "Prithvi Singh Chauhan, full-stack AI developer in New Delhi: agent platforms, LLM applications and ML models, from backend APIs to AWS deployment. Founder of StudioRig.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, siteName: "Prithvi Singh Chauhan", locale: "en_IN", type: "website" },
};

// Notched phones: draw edge to edge; the HUD keeps clear of the notch with safe-area insets.
// (No effect on laptops and desktops.)
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${nameFont.variable} ${monoFont.variable}`}>
      <body>{children}</body>
    </html>
  );
}
