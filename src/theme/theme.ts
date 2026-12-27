import type { DesignFont, DesignPresetId, DesignTheme } from "../types";
import { CUTE_EXTRAS, CUTE_LABELS, CUTE_LOOK_IDS, CUTE_PALETTES } from "./cute-looks";

// v2: 2026-11 redesign; v1 custom themes (white controls, radii) are dropped.
const THEME_KEY = "deac-currency-design-v2";
const HEX = /^#[0-9a-fA-F]{6}$/;

const NAMED_PRESETS: Exclude<DesignPresetId, "custom">[] = [
  "default",
  "compact",
  "high-contrast",
  "soft",
  "neon",
  "rain",
  "mecha",
  "noir",
  "grid",
  "spice",
  "tokyo",
  ...CUTE_LOOK_IDS,
  "gold",
];

export const DEFAULT_DESIGN_THEME: DesignTheme = {
  presetId: "default",
  background: "#0b0b14",
  surface: "#16162a",
  control: "#2a2a48",
  controlText: "#f4f1e8",
  text: "#f4f1e8",
  muted: "#c6c4e4",
  money: "#ffd23f",
  error: "#ff6b6b",
  focus: "#ffd23f",
  uiScale: 1,
  font: "pixel",
  radius: 0,
  space: 1,
  controlHeight: 48,
};

export const DESIGN_PRESETS: Record<
  Exclude<DesignPresetId, "custom">,
  DesignTheme
> = {
  default: { ...DEFAULT_DESIGN_THEME },
  compact: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "compact",
    uiScale: 0.9,
    radius: 6,
    space: 0.75,
    controlHeight: 40,
  },
  "high-contrast": {
    ...DEFAULT_DESIGN_THEME,
    presetId: "high-contrast",
    background: "#000000",
    surface: "#000000",
    control: "#ffffff",
    controlText: "#000000",
    text: "#ffffff",
    muted: "#e6e6e6",
    money: "#ffff00",
    error: "#ff6666",
    focus: "#ffff00",
  },
  // Shown as "POCKET"; the id stays "soft" for compatibility.
  soft: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "soft",
    background: "#0f380f",
    surface: "#1e4a1e",
    control: "#306230",
    controlText: "#e0f8cf",
    text: "#e0f8cf",
    muted: "#c3e39c", // ≥ 7:1 on the Pocket surface
    money: "#c4f04a",
    error: "#ffb0a0",
    focus: "#c4f04a",
  },
  neon: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "neon",
    background: "#07071a",
    surface: "#12123a",
    control: "#26206a",
    controlText: "#f0e8ff",
    text: "#b8fff0",
    muted: "#b7c3ec",
    money: "#00ff88",
    error: "#ff2d6a",
    focus: "#ff00ff",
    radius: 4,
  },
  rain: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "rain",
    background: "#000a02",
    surface: "#021a08",
    control: "#0a3315",
    controlText: "#b8ffc8",
    text: "#b8ffc8",
    muted: "#4fd26b",
    money: "#00ff41",
    error: "#ff4d4d",
    focus: "#00ff41",
  },
  mecha: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "mecha",
    background: "#160a24",
    surface: "#2a1446",
    control: "#4b2580",
    controlText: "#e9ffd6",
    text: "#e9ffd6",
    muted: "#cfbdea",
    money: "#8cff3f",
    error: "#ff8a1f",
    focus: "#ff8a1f",
  },
  noir: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "noir",
    background: "#05080d",
    surface: "#0d1620",
    control: "#1b2a3a",
    controlText: "#e6f1ff",
    text: "#e6f1ff",
    muted: "#adc3da",
    money: "#ff3ea5",
    error: "#ff6b3d",
    focus: "#2ee6ff",
  },
  grid: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "grid",
    background: "#000208",
    surface: "#00111f",
    control: "#00283f",
    controlText: "#d8fbff",
    text: "#d8fbff",
    muted: "#5ec9e0",
    money: "#00e5ff",
    error: "#ff8c1a",
    focus: "#00e5ff",
  },
  spice: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "spice",
    background: "#1c1006",
    surface: "#2e1c0c",
    control: "#5a3714",
    controlText: "#fbe8c8",
    text: "#fbe8c8",
    muted: "#d6b48a",
    money: "#f2a03d",
    error: "#ff6a4d",
    focus: "#4fa3ff",
  },
  tokyo: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "tokyo",
    background: "#0a0405",
    surface: "#1a0809",
    control: "#6b0f14",
    controlText: "#fff1ee",
    text: "#fff1ee",
    muted: "#e0a39c",
    money: "#ff2a2a",
    error: "#ffd23f",
    focus: "#ff2a2a",
  },
  ...(Object.fromEntries(
    CUTE_LOOK_IDS.map((id) => [id, { ...DEFAULT_DESIGN_THEME, ...CUTE_PALETTES[id], presetId: id }]),
  ) as Record<(typeof CUTE_LOOK_IDS)[number], DesignTheme>),
  gold: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "gold",
    background: "#120d02",
    surface: "#241a06",
    control: "#4a360c",
    controlText: "#fff4d0",
    text: "#fff4d0",
    muted: "#d9c38a",
    money: "#ffcc33",
    error: "#ff7b5c",
    focus: "#ffe27a",
  },
};

function isHex(value: unknown): value is string {
  return typeof value === "string" && HEX.test(value);
}

function isFont(value: unknown): value is DesignFont {
  return value === "pixel" || value === "system";
}

function isPresetId(value: unknown): value is DesignPresetId {
  return (
    value === "custom" ||
    (typeof value === "string" &&
      (NAMED_PRESETS as string[]).includes(value))
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

export function normalizeDesignTheme(
  value: Partial<DesignTheme> | null | undefined,
): DesignTheme {
  const base = DEFAULT_DESIGN_THEME;
  if (!value || typeof value !== "object") return { ...base };

  return {
    presetId: isPresetId(value.presetId) ? value.presetId : "custom",
    background: isHex(value.background) ? value.background.toLowerCase() : base.background,
    surface: isHex(value.surface) ? value.surface.toLowerCase() : base.surface,
    control: isHex(value.control) ? value.control.toLowerCase() : base.control,
    controlText: isHex(value.controlText)
      ? value.controlText.toLowerCase()
      : base.controlText,
    text: isHex(value.text) ? value.text.toLowerCase() : base.text,
    muted: isHex(value.muted) ? value.muted.toLowerCase() : base.muted,
    money: isHex(value.money) ? value.money.toLowerCase() : base.money,
    error: isHex(value.error) ? value.error.toLowerCase() : base.error,
    focus: isHex(value.focus) ? value.focus.toLowerCase() : base.focus,
    uiScale: num(value.uiScale, base.uiScale, 0.75, 1.4),
    font: isFont(value.font) ? value.font : base.font,
    radius: num(value.radius, base.radius, 0, 24),
    space: num(value.space, base.space, 0.6, 1.4),
    controlHeight: num(value.controlHeight, base.controlHeight, 40, 64),
  };
}

export function getPresetTheme(
  id: Exclude<DesignPresetId, "custom">,
): DesignTheme {
  return { ...DESIGN_PRESETS[id] };
}

export function themeWithCustomFlag(theme: DesignTheme): DesignTheme {
  const { presetId: _ignored, ...rest } = theme;
  for (const id of NAMED_PRESETS) {
    const preset = DESIGN_PRESETS[id];
    const match = (Object.keys(rest) as (keyof typeof rest)[]).every(
      (key) => rest[key] === preset[key],
    );
    if (match) return { ...theme, presetId: id };
  }
  return { ...theme, presetId: "custom" };
}

export function loadDesignTheme(): DesignTheme {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (!raw) return { ...DEFAULT_DESIGN_THEME };
    const stored = normalizeDesignTheme(JSON.parse(raw) as Partial<DesignTheme>);
    // a named look follows its current palette, not the colours it was saved with
    return stored.presetId === "custom" ? stored : getPresetTheme(stored.presetId);
  } catch {
    return { ...DEFAULT_DESIGN_THEME };
  }
}

export function saveDesignTheme(theme: DesignTheme) {
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify(normalizeDesignTheme(theme)));
  } catch {
    /* unavailable storage is non-fatal */
  }
}

const LOOK_EXTRAS: Partial<Record<DesignPresetId, Record<string, string>>> = {
  default: {
    "--edge": "#000000",
    "--hi": "rgba(255, 255, 255, 0.26)",
    "--lo": "rgba(0, 0, 0, 0.42)",
    "--line": "rgba(255, 255, 255, 0.3)",
    "--live": "#4be37a",
    "--warn": "#ffb43f",
  },
  neon: {
    "--edge": "#000000",
    "--hi": "rgba(184, 255, 240, 0.18)",
    "--lo": "rgba(0, 0, 0, 0.45)",
    "--line": "rgba(184, 255, 240, 0.34)",
    "--live": "#00ff88",
    "--warn": "#ffcc00",
  },
  soft: {
    "--edge": "#081808",
    "--hi": "rgba(224, 248, 207, 0.16)",
    "--lo": "rgba(8, 24, 8, 0.45)",
    "--line": "rgba(196, 240, 74, 0.38)",
    "--live": "#c4f04a",
    "--warn": "#e0f8cf",
  },
  "high-contrast": {
    "--edge": "#ffffff",
    "--hi": "transparent",
    "--lo": "transparent",
    "--line": "rgba(255, 255, 255, 0.6)",
    "--live": "#00ff66",
    "--warn": "#ffff00",
  },
  rain: {
    "--edge": "#000000",
    "--hi": "rgba(0, 255, 65, 0.14)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(0, 255, 65, 0.4)",
    "--live": "#00ff41",
    "--warn": "#d4ff3a",
  },
  mecha: {
    "--edge": "#000000",
    "--hi": "rgba(140, 255, 63, 0.14)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(255, 138, 31, 0.5)",
    "--live": "#8cff3f",
    "--warn": "#ff8a1f",
  },
  noir: {
    "--edge": "#000000",
    "--hi": "rgba(230, 241, 255, 0.14)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(46, 230, 255, 0.4)",
    "--live": "#2ee6ff",
    "--warn": "#ffb000",
  },
  grid: {
    "--edge": "#000000",
    "--hi": "rgba(0, 229, 255, 0.2)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(0, 229, 255, 0.45)",
    "--live": "#00e5ff",
    "--warn": "#ff8c1a",
  },
  spice: {
    "--edge": "#000000",
    "--hi": "rgba(251, 232, 200, 0.14)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(242, 160, 61, 0.42)",
    "--live": "#4fa3ff",
    "--warn": "#f2a03d",
  },
  tokyo: {
    "--edge": "#000000",
    "--hi": "rgba(255, 255, 255, 0.16)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(255, 42, 42, 0.5)",
    "--live": "#ff2a2a",
    "--warn": "#ffd23f",
  },
  ...CUTE_EXTRAS,
  gold: {
    "--edge": "#000000",
    "--hi": "rgba(255, 226, 122, 0.2)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(255, 204, 51, 0.42)",
    "--live": "#ffcc33",
    "--warn": "#ffe27a",
  },
};

/** Who can use a look: everyone, Looks Pack owners, or Mega Super Fans. */
export type LookTier = "free" | "looks" | "cute" | "fan";

/** Presets offered in Settings, with their display names and tier. */
export const LOOK_PRESETS: {
  id: Exclude<DesignPresetId, "custom">;
  label: string;
  tier: LookTier;
}[] = [
  { id: "default", label: "NIGHT", tier: "free" },
  { id: "neon", label: "ARCADE", tier: "free" },
  { id: "soft", label: "POCKET", tier: "free" },
  { id: "high-contrast", label: "CONTRAST", tier: "free" },
  // Looks Pack: film-inspired palettes with original names (no film trademarks)
  { id: "rain", label: "DIGITAL RAIN", tier: "looks" },
  { id: "mecha", label: "MECHA", tier: "looks" },
  { id: "noir", label: "NEON NOIR", tier: "looks" },
  { id: "grid", label: "THE GRID", tier: "looks" },
  { id: "spice", label: "SPICE DUNES", tier: "looks" },
  { id: "tokyo", label: "NEON CITY", tier: "looks" },
  // Cute Pack: original kawaii looks
  ...CUTE_LOOK_IDS.map((id) => ({ id, label: CUTE_LABELS[id], tier: "cute" as const })),
  { id: "gold", label: "GOLDEN TICKET", tier: "fan" },
];

export function lookTier(id: DesignPresetId): LookTier {
  return LOOK_PRESETS.find((look) => look.id === id)?.tier ?? "free";
}

/** Whether a look can be used with the given unlocks. */
export function lookUnlocked(
  id: DesignPresetId,
  unlocks: { looksPack: boolean; cutePack: boolean; superFan: boolean },
): boolean {
  const tier = lookTier(id);
  if (tier === "free") return true;
  if (tier === "looks") return unlocks.looksPack;
  if (tier === "cute") return unlocks.cutePack;
  return unlocks.superFan;
}

export function applyTheme(
  theme: DesignTheme,
  root: HTMLElement = document.documentElement,
) {
  const t = normalizeDesignTheme(theme);
  const style = root.style;
  style.setProperty("--background", t.background);
  style.setProperty("--surface", t.surface);
  style.setProperty("--control", t.control);
  style.setProperty("--control-text", t.controlText);
  style.setProperty("--text", t.text);
  style.setProperty("--muted", t.muted);
  style.setProperty("--money", t.money);
  style.setProperty("--error", t.error);
  style.setProperty("--focus", t.focus);
  style.setProperty("--ui-scale", String(t.uiScale));
  style.setProperty("--radius", `${t.radius}px`);
  style.setProperty("--space", String(t.space));
  style.setProperty("--control-height", `${t.controlHeight}px`);
  // Per-look structure colours (edges, bevel light, dividers, live dot) so each
  // palette re-skins the whole UI, not just the fills.
  const extras = LOOK_EXTRAS[t.presetId] ?? LOOK_EXTRAS.default!;
  for (const [name, value] of Object.entries(extras)) style.setProperty(name, value);
  root.dataset.look = t.presetId;
  root.dataset.font = t.font;
  root.style.colorScheme =
    luminance(t.background) > 0.45 ? "light" : "dark";
}

function luminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export { THEME_KEY, NAMED_PRESETS };
