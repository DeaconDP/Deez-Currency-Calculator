/**
 * Selectable UI fonts. Faces and per-font rules live in ./fonts.css; files are
 * bundled under public/fonts/<family>/ (SIL OFL, licence beside each file).
 * Every bundled font is pre-scaled to Press Start 2P's cap height and 1em
 * content box, so the px layout in styles.css holds whichever one is chosen.
 */

export type FontTier = "free" | "film" | "cute";

export interface FontOption {
  id: string;
  /** UPPERCASE, at most 10 characters. */
  label: string;
  tier: FontTier;
}

export const DEFAULT_FONT = "pixel";

export const FONTS: FontOption[] = [
  { id: "pixel", label: "PIXEL", tier: "free" }, // Press Start 2P
  { id: "system", label: "SYSTEM", tier: "free" }, // platform UI font; readability option
  { id: "terminal", label: "TERMINAL", tier: "film" }, // VT323
  { id: "dot", label: "DOT", tier: "film" }, // DotGothic16
  { id: "tech", label: "TECH", tier: "film" }, // Orbitron (renamed "DCC Tech")
  { id: "silk", label: "SILK", tier: "film" }, // Silkscreen
  { id: "serif", label: "SERIF", tier: "film" }, // Cinzel
  { id: "round", label: "ROUND", tier: "cute" }, // Sniglet
  { id: "pop", label: "POP", tier: "cute" }, // Mochiy Pop One
];

/** Look id -> the font that look comes with (used when FONT is AUTO). */
export const LOOK_FONTS: Record<string, string> = {
  default: "pixel", // NIGHT
  neon: "pixel", // ARCADE
  soft: "pixel", // GAMEBOY
  "high-contrast": "pixel", // CONTRAST
  rain: "terminal", // DIGITAL RAIN
  mecha: "dot", // MECHA
  noir: "silk", // NEON NOIR
  grid: "tech", // THE GRID
  spice: "serif", // SPICE DUNES
  tokyo: "dot", // NEON CITY
  gold: "silk", // GOLDEN TICKET
  strawberry: "pop", // STRAWBERRY
  lemon: "round", // LEMON DROP
  bubblegum: "pop", // BUBBLEGUM
  sleepy: "round", // SLEEPY CLOUD
  boba: "round", // BOBA
  paw: "pop", // KITTY PAW
};

const FONT_IDS = new Set(FONTS.map((font) => font.id));

export function isFontId(id: unknown): id is string {
  return typeof id === "string" && FONT_IDS.has(id);
}

/** Sets `data-font` on the root (html by default); unknown ids fall back to "pixel". */
export function applyFont(id: string, root: HTMLElement = document.documentElement): void {
  root.dataset.font = isFontId(id) ? id : DEFAULT_FONT;
}
