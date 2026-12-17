"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { links } from "@/data/links";

// --- Prefill ------------------------------------------------------------------------------
const SUBJECT = "Hello Prithvi";
const BODY = "Hi Prithvi,\n\nI found your portfolio and wanted to reach out about ";
// ------------------------------------------------------------------------------------------

const enc = encodeURIComponent;
const MAILTO = `mailto:${links.email}?subject=${enc(SUBJECT)}&body=${enc(BODY)}`;

/** Where the message can be written: webmail compose pages, or the device's mail app. */
const OPTIONS = [
  { label: "Gmail", href: `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(links.email)}&su=${enc(SUBJECT)}&body=${enc(BODY)}` },
  { label: "Outlook", href: `https://outlook.live.com/mail/0/deeplink/compose?to=${enc(links.email)}&subject=${enc(SUBJECT)}&body=${enc(BODY)}` },
  { label: "Yahoo", href: `https://compose.mail.yahoo.com/?to=${enc(links.email)}&subject=${enc(SUBJECT)}&body=${enc(BODY)}` },
  { label: "Mail app", href: MAILTO },
];

/**
 * SEND MESSAGE. Touch screens (and anything without a fine pointer) open the mail app straight
 * away through the mailto: link. With a mouse or trackpad, a small menu under the button offers
 * Gmail, Outlook, Yahoo or the mail app, each in a new tab. No form, no backend.
 */
export default function SendMessage({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLAnchorElement>(null);
  const itemRefs = useRef<(HTMLAnchorElement | null)[]>([]);

  // Open: focus the first option. Close on Esc (focus back to the button) or a click elsewhere.
  useEffect(() => {
    if (!open) return;
    itemRefs.current[0]?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    // Esc on window, capture phase, so it closes the popover wherever focus is. Checked by hand:
    // open the popover, press Esc with focus on each option and after clicking the page
    // background; it closes each time and focus returns to "Send message".
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey, { capture: true });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey, { capture: true });
    };
  }, [open]);

  // Arrow keys move between the options (wrapping); Enter follows the focused link as usual.
  const onMenuKey = (e: KeyboardEvent) => {
    const items = itemRefs.current.filter((el): el is HTMLAnchorElement => el !== null);
    const at = items.indexOf(document.activeElement as HTMLAnchorElement);
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    // A flex wrapper, so the button lays out exactly as it did without one.
    <div ref={rootRef} className="relative flex max-sm:w-full">
      <a
        ref={buttonRef}
        href={MAILTO}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          if (!window.matchMedia("(pointer: fine)").matches) return; // touch: straight to the mail app
          e.preventDefault();
          setOpen((o) => !o);
        }}
        className={className}
      >
        Send message
      </a>

      {open && (
        <div
          role="menu"
          aria-label="Send with"
          onKeyDown={onMenuKey}
          className="absolute left-0 top-full z-10 mt-2 min-w-full border border-[#3dff7a]/45 bg-black/95 py-1 text-left font-mono text-[12px] uppercase tracking-[0.28em]"
        >
          {OPTIONS.map((option, i) => (
            <a
              key={option.label}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              role="menuitem"
              href={option.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="block whitespace-nowrap px-5 py-2.5 text-[#c9f7d6] outline-none transition-colors hover:bg-[#3dff7a]/10 hover:text-[#d8ffe4] focus-visible:bg-[#3dff7a]/10 focus-visible:text-[#d8ffe4]"
            >
              {option.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
