import type { DesignFont, DesignPresetId, DesignTheme } from "../types";

// v2: 2026-11 redesign; v1 custom themes (white controls, radii) are dropped.
const THEME_KEY = "deac-currency-design-v2";
const HEX = /^#[0-9a-fA-F]{6}$/;

const NAMED_PRESETS: Exclude<DesignPresetId, "custom">[] = [
  "default",
  "compact",
  "high-contrast",
  "soft",
  "neon",
  "sunset",
  "ice",
  "vapor",
  "terminal",
  "paper",
  "candy",
  "gold",
];

export const DEFAULT_DESIGN_THEME: DesignTheme = {
  presetId: "default",
  background: "#0b0b14",
  surface: "#16162a",
  control: "#2a2a48",
  controlText: "#f4f1e8",
  text: "#f4f1e8",
  muted: "#a3a1c2",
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
  // Shown as "GAMEBOY"; the id stays "soft" for compatibility.
  soft: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "soft",
    background: "#0f380f",
    surface: "#1e4a1e",
    control: "#306230",
    controlText: "#e0f8cf",
    text: "#e0f8cf",
    muted: "#a8c880", // ≥ 4.5:1 on the Gameboy surface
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
    muted: "#9aa8d8",
    money: "#00ff88",
    error: "#ff2d6a",
    focus: "#ff00ff",
    radius: 4,
  },
  sunset: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "sunset",
    background: "#1a0b16",
    surface: "#2b1226",
    control: "#4a1d3a",
    controlText: "#ffe9d6",
    text: "#ffe9d6",
    muted: "#e0a8b8",
    money: "#ff9a3c",
    error: "#ff5e7a",
    focus: "#ff9a3c",
  },
  ice: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "ice",
    background: "#06141f",
    surface: "#0e2436",
    control: "#1d4060",
    controlText: "#e6f6ff",
    text: "#e6f6ff",
    muted: "#9cc4dc",
    money: "#7fe3ff",
    error: "#ff7a8a",
    focus: "#7fe3ff",
  },
  vapor: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "vapor",
    background: "#140a2a",
    surface: "#22124a",
    control: "#3a1f72",
    controlText: "#fdf0ff",
    text: "#fdf0ff",
    muted: "#c9a8e8",
    money: "#ff71ce",
    error: "#ff9e6b",
    focus: "#01cdfe",
  },
  terminal: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "terminal",
    background: "#000000",
    surface: "#051005",
    control: "#0f2a0f",
    controlText: "#33ff66",
    text: "#33ff66",
    muted: "#6fcf7f",
    money: "#33ff66",
    error: "#ff5555",
    focus: "#33ff66",
  },
  paper: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "paper",
    background: "#e8e0cc",
    surface: "#f6f0e0",
    control: "#d6cbb0",
    controlText: "#1e1a14",
    text: "#1e1a14",
    muted: "#5c5444",
    money: "#b0300f",
    error: "#b00020",
    focus: "#b0300f",
  },
  candy: {
    ...DEFAULT_DESIGN_THEME,
    presetId: "candy",
    background: "#2a0f24",
    surface: "#3d1636",
    control: "#6a2a5e",
    controlText: "#fff0f8",
    text: "#fff0f8",
    muted: "#f0b0d8",
    money: "#7dffb2",
    error: "#ffd166",
    focus: "#7dffb2",
  },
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
    return normalizeDesignTheme(JSON.parse(raw) as Partial<DesignTheme>);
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
    "--hi": "rgba(255, 255, 255, 0.16)",
    "--lo": "rgba(0, 0, 0, 0.42)",
    "--line": "rgba(255, 255, 255, 0.12)",
    "--live": "#4be37a",
    "--warn": "#ffb43f",
  },
  neon: {
    "--edge": "#000000",
    "--hi": "rgba(184, 255, 240, 0.18)",
    "--lo": "rgba(0, 0, 0, 0.45)",
    "--line": "rgba(184, 255, 240, 0.16)",
    "--live": "#00ff88",
    "--warn": "#ffcc00",
  },
  soft: {
    "--edge": "#081808",
    "--hi": "rgba(224, 248, 207, 0.16)",
    "--lo": "rgba(8, 24, 8, 0.45)",
    "--line": "rgba(196, 240, 74, 0.2)",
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
  sunset: {
    "--edge": "#000000",
    "--hi": "rgba(255, 233, 214, 0.16)",
    "--lo": "rgba(0, 0, 0, 0.45)",
    "--line": "rgba(255, 154, 60, 0.18)",
    "--live": "#ffb36b",
    "--warn": "#ffd23f",
  },
  ice: {
    "--edge": "#000000",
    "--hi": "rgba(230, 246, 255, 0.18)",
    "--lo": "rgba(0, 0, 0, 0.45)",
    "--line": "rgba(127, 227, 255, 0.18)",
    "--live": "#7fe3ff",
    "--warn": "#ffd23f",
  },
  vapor: {
    "--edge": "#000000",
    "--hi": "rgba(253, 240, 255, 0.18)",
    "--lo": "rgba(0, 0, 0, 0.45)",
    "--line": "rgba(1, 205, 254, 0.2)",
    "--live": "#01cdfe",
    "--warn": "#fffb96",
  },
  terminal: {
    "--edge": "#000000",
    "--hi": "rgba(51, 255, 102, 0.14)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(51, 255, 102, 0.22)",
    "--live": "#33ff66",
    "--warn": "#e6ff33",
  },
  paper: {
    "--edge": "#1e1a14",
    "--hi": "rgba(255, 255, 255, 0.6)",
    "--lo": "rgba(30, 26, 20, 0.18)",
    "--line": "rgba(30, 26, 20, 0.2)",
    "--live": "#1f8a3a",
    "--warn": "#a85a00",
  },
  candy: {
    "--edge": "#000000",
    "--hi": "rgba(255, 240, 248, 0.18)",
    "--lo": "rgba(0, 0, 0, 0.45)",
    "--line": "rgba(125, 255, 178, 0.18)",
    "--live": "#7dffb2",
    "--warn": "#ffd166",
  },
  gold: {
    "--edge": "#000000",
    "--hi": "rgba(255, 226, 122, 0.2)",
    "--lo": "rgba(0, 0, 0, 0.5)",
    "--line": "rgba(255, 204, 51, 0.22)",
    "--live": "#ffcc33",
    "--warn": "#ffe27a",
  },
};

/** Who can use a look: everyone, Looks Pack owners, or Mega Super Fans. */
export type LookTier = "free" | "looks" | "fan";

/** Presets offered in Settings, with their display names and tier. */
export const LOOK_PRESETS: {
  id: Exclude<DesignPresetId, "custom">;
  label: string;
  tier: LookTier;
}[] = [
  { id: "default", label: "NIGHT", tier: "free" },
  { id: "neon", label: "ARCADE", tier: "free" },
  { id: "soft", label: "GAMEBOY", tier: "free" },
  { id: "high-contrast", label: "CONTRAST", tier: "free" },
  { id: "sunset", label: "SUNSET", tier: "looks" },
  { id: "ice", label: "ICE", tier: "looks" },
  { id: "vapor", label: "VAPOR", tier: "looks" },
  { id: "terminal", label: "TERMINAL", tier: "looks" },
  { id: "paper", label: "PAPER", tier: "looks" },
  { id: "candy", label: "CANDY", tier: "looks" },
  { id: "gold", label: "GOLD", tier: "fan" },
];

export function lookTier(id: DesignPresetId): LookTier {
  return LOOK_PRESETS.find((look) => look.id === id)?.tier ?? "free";
}

/** Whether a look can be used with the given unlocks. */
export function lookUnlocked(
  id: DesignPresetId,
  unlocks: { looksPack: boolean; superFan: boolean },
): boolean {
  const tier = lookTier(id);
  return tier === "free" || (tier === "looks" ? unlocks.looksPack : unlocks.superFan);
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
