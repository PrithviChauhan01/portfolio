const KEY = "operator:intro";

export type IntroChoice = "red" | "blue" | "skip";

/** The visitor's earlier choice, or null if they haven't been through the intro. */
export function readIntroChoice(): IntroChoice | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "red" || value === "blue" || value === "skip" ? value : null;
  } catch {
    return null;
  }
}

export function clearIntroChoice() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing stored if storage is blocked.
  }
}

export function saveIntroChoice(choice: IntroChoice) {
  try {
    window.localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked (private mode, disabled cookies): the intro just plays again.
  }
}

const SWIPED_KEY = "operator:swiped";

/** Phones and tablets: has the visitor scrolled the hero before? (The SWIPE UP hint shows once.) */
export function hasSwiped(): boolean {
  try {
    return window.localStorage.getItem(SWIPED_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveSwiped() {
  try {
    window.localStorage.setItem(SWIPED_KEY, "1");
  } catch {
    // Storage blocked: the hint just shows again next visit.
  }
}
