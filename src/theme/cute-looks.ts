import type { DesignTheme } from "../types";

/**
 * Cute Looks: soft pastel palettes with pixel sprite backdrops (cute-looks.css).
 * Original names only (no characters or brands). Two are light looks
 * (strawberry, lemon); applyTheme sets colorScheme "light" from the background.
 *
 * Contrast (WCAG): text/controlText ≥ 4.5:1 on surface/control, muted ≥ 4.5:1 on
 * surface, money ≥ 3:1 on surface, and both --background and --on-money ≥ 4.5:1
 * on a money fill. The light looks override --on-money/--well/--dot in the CSS.
 */
export const CUTE_LOOK_IDS = [
  "strawberry",
  "lemon",
  "bubblegum",
  "sleepy",
  "boba",
  "paw",
] as const;

export type CuteLookId = (typeof CUTE_LOOK_IDS)[number];

type CutePalette = Omit<
  DesignTheme,
  "presetId" | "uiScale" | "font" | "radius" | "space" | "controlHeight"
> & { radius?: number };

/** A small radius softens panels and controls; the pixel sprites keep it crisp. */
const SOFT = 4;

export const CUTE_PALETTES: Record<CuteLookId, CutePalette> = {
  // STRAWBERRY MILK (light): milky pink, cream panels, berry-red digits
  strawberry: {
    background: "#ffdfe9",
    surface: "#fff7f2",
    control: "#ffd3df",
    controlText: "#4a1528",
    text: "#4a1528",
    muted: "#86405a",
    money: "#b81c55",
    error: "#a3300c",
    focus: "#b81c55",
    radius: SOFT,
  },
  // LEMON DROP (light): butter yellow, sparkles, toasted-orange digits
  lemon: {
    background: "#fff1a8",
    surface: "#fffbe8",
    control: "#ffe680",
    controlText: "#3b2f00",
    text: "#3b2f00",
    muted: "#6b5600",
    money: "#a84800",
    error: "#b3261e",
    focus: "#a84800",
    radius: SOFT,
  },
  // BUBBLEGUM: berry-plum night, mint digits, floating bubbles and hearts
  bubblegum: {
    background: "#2a1036",
    surface: "#43204f",
    control: "#643070",
    controlText: "#fff0f8",
    text: "#fff0f8",
    muted: "#e8b6d8",
    money: "#7dffd2",
    error: "#ff9ab0",
    focus: "#ff8fd0",
    radius: SOFT,
  },
  // SLEEPY CLOUD: pastel midnight blue, moon-yellow digits, drifting clouds
  sleepy: {
    background: "#18214a",
    surface: "#26336b",
    control: "#3a4a92",
    controlText: "#f0f3ff",
    text: "#f0f3ff",
    muted: "#bcc8f2",
    money: "#ffe58a",
    error: "#ff9a9a",
    focus: "#ffe58a",
    radius: SOFT,
  },
  // BOBA: brown-sugar tea, caramel-cream digits, tapioca pearls at the bottom
  boba: {
    background: "#2e1d13",
    surface: "#4a3020",
    control: "#6b4730",
    controlText: "#fff3e2",
    text: "#fff3e2",
    muted: "#e8cba8",
    money: "#ffcf8a",
    error: "#ff9a80",
    focus: "#ffcf8a",
    radius: SOFT,
  },
  // KITTY PAW: lilac dusk, candy-pink digits, tiny paw prints
  paw: {
    background: "#251d3d",
    surface: "#3a2e5e",
    control: "#544382",
    controlText: "#f7f1ff",
    text: "#f7f1ff",
    muted: "#cdbff2",
    money: "#ffb0d8",
    error: "#ff9a9a",
    focus: "#ffb0d8",
    radius: SOFT,
  },
};

type ExtraKey = "--edge" | "--hi" | "--lo" | "--line" | "--live" | "--warn";

export const CUTE_EXTRAS: Record<CuteLookId, Record<ExtraKey, string>> = {
  strawberry: {
    "--edge": "#4a1528",
    "--hi": "rgba(255, 255, 255, 0.75)",
    "--lo": "rgba(74, 21, 40, 0.12)",
    "--line": "rgba(184, 28, 85, 0.28)",
    "--live": "#1f8a4c",
    "--warn": "#a35a00",
  },
  lemon: {
    "--edge": "#3b2f00",
    "--hi": "rgba(255, 255, 255, 0.75)",
    "--lo": "rgba(59, 47, 0, 0.12)",
    "--line": "rgba(168, 72, 0, 0.28)",
    "--live": "#1f8a4c",
    "--warn": "#a84800",
  },
  bubblegum: {
    "--edge": "#12041a",
    "--hi": "rgba(255, 176, 224, 0.2)",
    "--lo": "rgba(18, 4, 26, 0.45)",
    "--line": "rgba(125, 255, 210, 0.22)",
    "--live": "#7dffd2",
    "--warn": "#ffd27d",
  },
  sleepy: {
    "--edge": "#0a0f26",
    "--hi": "rgba(232, 237, 255, 0.18)",
    "--lo": "rgba(10, 15, 38, 0.45)",
    "--line": "rgba(188, 200, 242, 0.22)",
    "--live": "#8af0c0",
    "--warn": "#ffc078",
  },
  boba: {
    "--edge": "#160c06",
    "--hi": "rgba(255, 243, 226, 0.16)",
    "--lo": "rgba(22, 12, 6, 0.45)",
    "--line": "rgba(255, 207, 138, 0.22)",
    "--live": "#a8e07a",
    "--warn": "#ffcf8a",
  },
  paw: {
    "--edge": "#120c22",
    "--hi": "rgba(247, 241, 255, 0.18)",
    "--lo": "rgba(18, 12, 34, 0.45)",
    "--line": "rgba(255, 176, 216, 0.24)",
    "--live": "#9ff0c8",
    "--warn": "#ffd08a",
  },
};

export const CUTE_LABELS: Record<CuteLookId, string> = {
  strawberry: "STRAWBERRY",
  lemon: "LEMON DROP",
  bubblegum: "BUBBLEGUM",
  sleepy: "SLEEPY CLOUD",
  boba: "BOBA",
  paw: "KITTY PAW",
};
