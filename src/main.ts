import "./styles.css";
import "./theme/cute-looks.css";
import "./theme/fonts.css";
import "./i18n/script-fonts.css";
import Big from "big.js";
import { registerSW } from "virtual:pwa-register";
import { createRateProvider, keepNewest } from "./api/rates";
import { calculate, calculateInverse } from "./conversion/calculate";
import { describeStatus } from "./conversion/describeStatus";
import { formatRate, formatResult } from "./conversion/format";
import { parseAmount } from "./conversion/parseAmount";
import { tipDestinations } from "./config/tips";
import { currencies, getCurrency } from "./data/currencies";
import { applyDocumentLocale, t, upper } from "./i18n";
import {
  FRESH_MS,
  clearRateCache,
  getCachedRates,
  isFresh,
  loadPreferences,
  savePreferences,
  setCachedRates,
} from "./storage/storage";
import {
  LOOK_PRESETS,
  applyTheme,
  getPresetTheme,
  loadDesignTheme,
  lookUnlocked,
  saveDesignTheme,
  type LookTier,
  themeWithCustomFlag,
} from "./theme/theme";
import { syncLookEffects } from "./theme/effects";
import { DEFAULT_FONT, FONTS, LOOK_FONTS, applyFont, isFontId } from "./theme/fonts";
import {
  PRODUCT_CUTE,
  PRODUCT_FAN,
  PRODUCT_LOOKS,
  createMockStore,
  createStore,
  type ProductId,
} from "./store/entitlements";
import type { AppStatus, DesignTheme, RateTable } from "./types";

declare global {
  interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
  }
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  }
}

applyDocumentLocale();

const isTauri = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
// App Store / Play reject non-IAP donations (ASC 3.1.1). Keep tips on web + desktop only.
const tauriPlatform = String(import.meta.env.TAURI_ENV_PLATFORM ?? "")
  .trim()
  .toLowerCase();
// iOS only for now: Play has no public listing yet, so there is nothing to rate on Android.
const APP_STORE_REVIEW_URL = "https://apps.apple.com/app/id6768931946?action=write-review";
const canRate = isTauri && tauriPlatform === "ios";
const forceNoTips = new URLSearchParams(location.search).has("forceNoTips");
const tipsAllowed =
  !forceNoTips && tauriPlatform !== "ios" && tauriPlatform !== "android";

// Freemium: conversion is free everywhere. On iOS/Android, extra looks and the
// Mega Super Fan tier are in-app purchases; desktop and the web unlock all looks.
const mockStore = new URLSearchParams(location.search).has("mockStore");
const store = mockStore
  ? createMockStore()
  : createStore(isTauri && (tauriPlatform === "ios" || tauriPlatform === "android"), (msg) =>
      log(msg),
    );

const provider = createRateProvider();
const prefs = loadPreferences();
let designTheme = loadDesignTheme();
// a paid look whose purchase is gone (refund, new device not yet restored) falls back to NIGHT
if (!lookUnlocked(designTheme.presetId, store.entitlements())) designTheme = getPresetTheme("default");
/* Font: AUTO follows the look's own font; any other choice overrides it. */
const FONT_KEY = "deac-currency-font";
let fontChoice = (() => {
  try {
    const stored = localStorage.getItem(FONT_KEY);
    return stored && isFontId(stored) ? stored : "auto";
  } catch {
    return "auto";
  }
})();
const fontTier = (id: string) => FONTS.find((f) => f.id === id)?.tier ?? "free";
function fontUnlocked(id: string) {
  const tier = fontTier(id);
  const unlocks = store.entitlements();
  return tier === "free" || (tier === "film" ? unlocks.looksPack : unlocks.cutePack);
}
/** The font a look shows with: the chosen one, or the look's own (locked fonts fall back). */
function fontFor(look: string) {
  if (fontChoice !== "auto" && fontUnlocked(fontChoice)) return fontChoice;
  return LOOK_FONTS[look] ?? DEFAULT_FONT;
}

/** Paints a look, including its font and moving backdrop. */
function showLook(theme: DesignTheme, ownFont = false) {
  applyTheme(theme);
  applyFont(ownFont ? (LOOK_FONTS[theme.presetId] ?? DEFAULT_FONT) : fontFor(theme.presetId));
  syncLookEffects(theme.presetId);
}
showLook(designTheme);
/** A locked look being tried on. Never saved; reverts unless it's bought. */
let previewLook: Exclude<DesignTheme["presetId"], "custom"> | null = null;
let table: RateTable | null = null;
let status: AppStatus = "loading";
let lastError = "None";
let lastFetchFailed = false;
let lastFetchOffline = false; // the network itself failed (WebView keeps navigator.onLine true)
const online = () => navigator.onLine && !lastFetchOffline;
let requestDuration: number | null = null;
let abortController: AbortController | null = null;
let deferredInstall: BeforeInstallPromptEvent | null = null;
let source: "top" | "bottom" = prefs.source;
const logs: string[] = [];

const app = document.querySelector<HTMLDivElement>("#app")!;
let fromCode = prefs.from;
let toCode = prefs.to;
let currencyPickerTarget: "from" | "to" | null = null;

/* ---------- locale numbers ---------- */

const numberParts = new Intl.NumberFormat().formatToParts(1234.5);
const decimalSeparator = (numberParts.find((p) => p.type === "decimal")?.value === "," ? "," : ".") as
  | "."
  | ",";
/** Parse with the device locale's decimal point (the keypad shows the same one). */
const parse = (value: string) => parseAmount(value, decimalSeparator);

/* ---------- pixel icons (drawn on a grid, rendered with crisp edges) ---------- */

function pixelIcon(
  grid: number,
  size: number,
  rects: [number, number, number, number][],
  cls: string,
) {
  const body = rects
    .map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`)
    .join("");
  return `<svg class="px-icon ${cls}" viewBox="0 0 ${grid} ${grid}" width="${size}" height="${size}" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">${body}</svg>`;
}

const gearIcon = pixelIcon(
  16,
  32,
  [
    // teeth
    [7, 1, 2, 2], [7, 13, 2, 2], [1, 7, 2, 2], [13, 7, 2, 2],
    [3, 3, 2, 2], [11, 3, 2, 2], [3, 11, 2, 2], [11, 11, 2, 2],
    // ring with a hollow hub
    [5, 3, 6, 1], [4, 4, 8, 1], [3, 5, 3, 1], [10, 5, 3, 1],
    [3, 6, 2, 4], [11, 6, 2, 4], [3, 10, 3, 1], [10, 10, 3, 1],
    [4, 11, 8, 1], [5, 12, 6, 1],
  ],
  "icon-gear",
);
const heartIcon = pixelIcon(
  8,
  32,
  [
    [1, 1, 2, 1], [5, 1, 2, 1], [0, 2, 8, 2], [1, 4, 6, 1], [2, 5, 4, 1], [3, 6, 2, 1],
  ],
  "icon-heart",
);
const flipIcon = pixelIcon(
  16,
  32,
  [
    // up arrow (left)
    [4, 2, 2, 1], [3, 3, 4, 1], [2, 4, 6, 1], [4, 5, 2, 9],
    // down arrow (right)
    [10, 2, 2, 9], [8, 11, 6, 1], [9, 12, 4, 1], [10, 13, 2, 1],
  ],
  "icon-flip",
);
const starIcon = pixelIcon(
  8,
  16,
  [[3, 0, 2, 2], [0, 2, 8, 2], [1, 4, 6, 1], [2, 5, 4, 1], [1, 6, 2, 2], [5, 6, 2, 2]],
  "icon-star",
);
const lockIcon = pixelIcon(
  8,
  8,
  [[2, 0, 4, 1], [1, 1, 1, 3], [6, 1, 1, 3], [0, 4, 8, 4]],
  "icon-lock",
);
const chevronIcon = pixelIcon(
  8,
  16,
  [[1, 2, 6, 1], [2, 3, 4, 1], [3, 4, 2, 1]],
  "icon-chevron",
);
const closeIcon = pixelIcon(
  8,
  16,
  [
    [1, 1, 2, 1], [5, 1, 2, 1], [2, 2, 2, 1], [4, 2, 2, 1], [3, 3, 2, 2],
    [2, 5, 2, 1], [4, 5, 2, 1], [1, 6, 2, 1], [5, 6, 2, 1],
  ],
  "icon-close",
);
const checkIcon = pixelIcon(
  8,
  16,
  [[6, 1, 2, 1], [5, 2, 2, 1], [0, 3, 2, 1], [4, 3, 2, 1], [1, 4, 4, 1], [2, 5, 2, 1]],
  "icon-check",
);
const refreshIcon = pixelIcon(
  8,
  16,
  [
    [2, 1, 3, 1], [5, 0, 1, 1], [5, 1, 2, 1], [5, 2, 1, 1],
    [1, 2, 1, 1], [0, 3, 1, 2], [1, 5, 1, 1], [2, 6, 4, 1], [6, 5, 1, 1], [7, 3, 1, 2],
  ],
  "icon-refresh",
);

const arrowIcon = pixelIcon(8, 16, [[0, 3, 5, 2], [5, 1, 1, 6], [6, 2, 1, 4], [7, 3, 1, 2]], "icon-arrow");
const searchIcon = pixelIcon(
  8,
  16,
  [[1, 0, 4, 1], [0, 1, 1, 4], [5, 1, 1, 4], [1, 5, 4, 1], [5, 5, 1, 1], [6, 6, 2, 2]],
  "icon-search",
);

/** Extra words people search by: symbols, countries, nicknames. */
const SEARCH_ALIASES: Record<string, string> = {
  ZAR: "r rand south africa sa",
  USD: "$ dollar america united states us usa greenback",
  EUR: "€ europe eurozone",
  GBP: "£ pound sterling uk britain england",
  AUD: "a$ australia aussie",
  CAD: "c$ canada loonie",
  CHF: "switzerland swiss",
  CNY: "¥ china renminbi rmb yuan",
  JPY: "¥ japan yen",
  INR: "₹ india rupee",
  NZD: "nz$ new zealand kiwi",
  BRL: "r$ brazil",
  BWP: "p botswana",
  KES: "ksh kenya",
  NGN: "₦ nigeria",
  AED: "uae emirates dubai dirham",
  BTC: "₿ bitcoin xbt sats",
  ETH: "ether ethereum",
  USDC: "stablecoin circle",
  USDT: "stablecoin tether",
};
const rightIcon = pixelIcon(16, 16, [[5, 3, 2, 10], [7, 5, 2, 6], [9, 7, 2, 2]], "icon-right");

/* ---------- markup ---------- */

const currencyPickerListMarkup = (["fiat", "crypto"] as const)
  .map((type) => {
    const label = t(type === "fiat" ? "groupFiat" : "groupCrypto");
    const rows = currencies
      .filter((c) => c.type === type)
      .map(
        (c) =>
          `<button type="button" class="currency-option" data-code="${c.code}" data-search="${c.code.toLowerCase()} ${c.name.toLocaleLowerCase()} ${c.englishName.toLowerCase()} ${SEARCH_ALIASES[c.code] ?? ""}" aria-label="${c.code} ${c.name}">
            <span class="opt-code">${c.code}</span>
            <span class="opt-name">${upper(c.name)}</span>
            <span class="opt-tag" aria-hidden="true">${t("tradePlaces")}</span>
            ${checkIcon}
          </button>`,
      )
      .join("");
    return `<section class="currency-group" aria-label="${t("groupAria", { group: label })}">
      <h3 class="group-label">${upper(label)}</h3>
      <div class="currency-option-list">${rows}</div>
    </section>`;
  })
  .join("");

const tipCards = tipDestinations
  .map(
    (tip) =>
      `<figure class="tip-card"><img src="${tip.qrAssetPath}" alt="${t("tipQrAlt", { asset: tip.asset })}" width="394" height="394"><figcaption>${tip.label}</figcaption></figure>`,
  )
  .join("");

const fontMarkup = [
  `<button type="button" class="font-opt" role="radio" data-font-id="auto" data-tier="free" aria-label="${t("fontAutoAria")}">
      <span class="font-sample">AUTO</span><span class="font-name">${t("fontAutoName")}</span>
    </button>`,
  ...FONTS.map(
    ({ id, label, tier }) => `<button type="button" class="font-opt" role="radio" data-font-id="${id}" data-tier="${tier}" aria-label="${t("fontAria", { font: label })}">
      <span class="font-sample" data-sample="${id}">0.0577</span><span class="font-name">${label}</span>${
        tier === "free" ? "" : `<span class="font-lock" aria-hidden="true">${lockIcon}</span>`
      }
    </button>`,
  ),
].join("");

const lookMarkup = LOOK_PRESETS.map(({ id, label, tier }) => {
  const look = getPresetTheme(id);
  const lock =
    tier === "free"
      ? ""
      : `<span class="look-lock" aria-hidden="true">${tier === "fan" ? starIcon : lockIcon}<span>${{ looks: t("tierFilm"), cute: t("tierCute"), fan: t("tierFan") }[tier]}</span></span>`;
  return `<button type="button" class="look" role="radio" data-preset="${id}" data-tier="${tier}" data-label="${label}" aria-checked="${designTheme.presetId === id}" aria-label="${t("lookAria", { look: label })}">${lock}
      <span class="look-swatch" aria-hidden="true">
        <i style="background:${look.background}"></i><i style="background:${look.control}"></i><i style="background:${look.money}"></i>
      </span>
      <span class="look-name">${label}</span>
      <span class="look-lcd" aria-hidden="true" style="background:${look.surface};color:${look.money};border-color:${look.control}">69.78</span>
    </button>`;
}).join("");

/** A pack card in the Extras sheet: its looks as swatches and a buy button. */
function packOffer(product: ProductId, title: string, tier: LookTier, kind: string) {
  const looks = LOOK_PRESETS.filter((l) => l.tier === tier);
  return `<article class="offer" data-product="${product}">
        <h3 class="offer-title">${lockIcon}<span>${title}</span></h3>
        <p class="offer-text">${t("packText", { count: looks.length, kind, looks: looks.map((l) => l.label).join(", ") })}</p>
        <div class="offer-swatches" aria-hidden="true">${looks
          .map(({ id }) => `<i style="background:${getPresetTheme(id).money}"></i>`)
          .join("")}</div>
        <button class="btn offer-buy" type="button" data-buy="${product}">${t("buy")}</button>
      </article>`;
}

const leg = (
  which: "top" | "bottom",
  inputId: "amount" | "result",
  triggerId: "from-trigger" | "to-trigger",
  code: string,
  value: string,
) => `
  <div class="leg" data-leg="${which}">
    <span class="leg-label" aria-hidden="true"><span class="leg-role" id="${inputId}-role"></span><span class="leg-name" id="${inputId}-name"></span></span>
    <div class="leg-row">
      <div class="well">
        <button id="${inputId}-done" class="done-btn" type="button" aria-label="${t("doneAria")}" hidden>${t("done")}</button>
        <input id="${inputId}" inputmode="decimal" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" maxlength="28" placeholder="--" value="${value}" aria-describedby="${inputId}-error">
        <span class="leg-aside">
          <button id="${inputId}-copy" class="copy-btn" type="button" hidden>${t("copy")}</button>
          <span id="${inputId}-error" class="field-error"></span>
          <span id="${inputId}-sats" class="leg-sats" hidden></span>
        </span>
      </div>
      <button id="${triggerId}" class="currency-trigger" type="button" aria-haspopup="dialog" aria-controls="currency-picker">
        <span class="currency-trigger-code">${code}</span>
        ${chevronIcon}
      </button>
    </div>
  </div>`;

/** For translated text placed in markup that may contain &, < or >. */
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const sheetHead = (titleId: string, title: string, closeLabel: string) => `
  <div class="sheet-head">
    <h2 id="${titleId}" class="sheet-title${title.length > 11 && !title.includes(" ") ? " is-long" : ""}">${title}</h2>
    <button class="close" type="button" aria-label="${closeLabel}">${closeIcon}</button>
  </div>`;

app.innerHTML = `
  <main class="shell">
    ${
      forceNoTips
        ? `<p class="store-shell-banner" role="status">${t("storeShellBanner")}</p>`
        : ""
    }
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark-wrap" aria-hidden="true"><span class="brand-mark"></span></span>
        <div class="brand-text">
          <h1 class="wordmark" aria-label="Deez Currency Calculator"><span class="wordmark-main">DEEZ</span><span class="wordmark-sub">${t("wordmarkSub")}</span></h1>
          <span id="fan-badge" class="fan-badge" title="${t("megaSuperFanName")}" hidden>${starIcon}<span>${t("superFan")}</span></span>
        </div>
      </div>
      <div class="topbar-actions">
        ${tipsAllowed ? `<button id="tip-open" class="icon-btn" type="button" aria-label="${t("tipJar")}" aria-haspopup="dialog">${heartIcon}</button>` : ""}
        <button id="design-open" class="icon-btn" type="button" aria-label="${t("settingsAria")}" aria-haspopup="dialog" aria-controls="design-dialog">${gearIcon}</button>
      </div>
    </header>
    <section class="converter" aria-labelledby="converter-title">
      <h2 id="converter-title" class="sr-only">${t("converterTitle")}</h2>
      <div class="panel">
        ${leg("top", "amount", "from-trigger", prefs.from, prefs.amount)}
        <div class="divider">
          <button id="swap" class="swap" type="button" aria-label="${t("flipAria")}" title="${t("flipTitle")}">${flipIcon}<span id="swap-cap" class="swap-cap" aria-hidden="true"></span></button>
        </div>
        ${leg("bottom", "result", "to-trigger", prefs.to, prefs.result)}
      </div>
      <button id="rate-status" class="status" type="button" data-kind="loading">
        <span class="status-top">
          <span class="status-dot" aria-hidden="true"></span>
          <span id="status-label" class="status-label">${t("loading")}</span>
          <span id="status-when" class="status-when"></span>
          <span class="status-refresh" aria-hidden="true">${refreshIcon}</span>
        </span>
        <span id="status-rate" class="status-rate"></span>
        <span id="status-inverse" class="status-rate status-inverse"></span>
        <span id="status-hint" class="status-hint"></span>
      </button>
      <section id="pairs" class="pairs" aria-labelledby="pairs-label" hidden>
        <h3 id="pairs-label" class="group-label">${t("recentPairs")}</h3>
        <div id="pairs-row" class="pairs-row"></div>
      </section>
      <p id="main-error" class="sr-only" role="alert"></p>
      <p id="announce" class="sr-only" role="status" aria-live="polite"></p>
    </section>
    <footer class="foot"><span>${t("footRate")}</span><span>${t("footCard")}</span><span id="foot-data"></span><span class="foot-credit">${t("footMadeBy")} <b>DEAC.ONLINE</b> @ <b>WORLDBUILD.IO</b></span></footer>
  </main>
  ${
    tipsAllowed
      ? `<dialog id="tip-dialog" class="sheet tip-dialog" aria-labelledby="tip-title">
    ${sheetHead("tip-title-bar", t("tipJarTitle"), t("closeTip"))}
    <div class="sheet-body tip-body">
      <h2 id="tip-title" class="tip-title"><span>${t("tipLine1")}</span> <span>${t("tipLine2")}</span> <span>${t("tipLine3")}</span></h2>
      <div class="tip-qr-well">${tipCards}</div>
    </div>
  </dialog>`
      : ""
  }
  <dialog id="currency-picker" class="sheet currency-picker" aria-labelledby="currency-picker-title">
    ${sheetHead("currency-picker-title", t("pickerTypeTitle"), t("closeCurrencyList"))}
    <div class="sheet-search">
      <div class="well search-well">
        ${searchIcon}
        <input id="currency-search" type="search" placeholder="${t("searchPlaceholder")}" aria-label="${t("searchAria")}" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search">
      </div>
    </div>
    <section id="currency-recents" class="currency-recents" aria-labelledby="recents-label" hidden>
      <h3 id="recents-label" class="group-label">${t("recent")}</h3>
      <div id="currency-recents-row" class="recents-row"></div>
    </section>
    <div id="currency-picker-list" class="sheet-body currency-picker-list">
      ${currencyPickerListMarkup}
      <p id="currency-empty" class="empty" hidden>${t("noMatch")}</p>
    </div>
  </dialog>
  <dialog id="design-dialog" class="sheet design-dialog" aria-labelledby="design-title">
    ${sheetHead("design-title", t("settings"), t("closeSettings"))}
    <div class="sheet-body">
      <section class="group" aria-labelledby="look-label">
        <h3 id="look-label" class="group-label">${t("look")}</h3>
        <div class="looks" role="radiogroup" aria-labelledby="look-label">${lookMarkup}</div>
      </section>
      <section class="group" aria-labelledby="font-label">
        <h3 id="font-label" class="group-label">${t("font")}</h3>
        <div class="fonts" role="radiogroup" aria-labelledby="font-label">${fontMarkup}</div>
      </section>
      ${
        store.billing
          ? `<section class="group" aria-labelledby="support-label">
        <h3 id="support-label" class="group-label">${t("support")}</h3>
        <div class="list">
          <button id="support-open" class="list-row" type="button" aria-haspopup="dialog" aria-controls="support-dialog">
            <span class="row-title">${escapeHtml(t("extrasSupport"))}</span><span id="support-summary" class="row-value"></span>${rightIcon}
          </button>
          <button id="restore-purchases" class="list-row" type="button">
            <span class="row-title">${t("restorePurchases")}</span><span id="restore-status" class="row-value"></span>
          </button>
          ${
            canRate
              ? `<button id="rate-app" class="list-row" type="button"><span class="row-title">${t("rateApp")}</span>${rightIcon}</button>`
              : ""
          }
        </div>
      </section>`
          : ""
      }
      <section class="group" aria-labelledby="text-label">
        <h3 id="text-label" class="group-label">${t("text")}</h3>
        <div class="list">
          <button id="large-text" class="list-row" type="button" role="switch" aria-checked="false">
            <span class="row-title">${t("largeText")}</span><span class="switch" aria-hidden="true"><span class="switch-text switch-on">${t("on")}</span><span class="switch-text switch-off">${t("off")}</span><span class="switch-knob"></span></span>
          </button>
        </div>
      </section>
      <section class="group" aria-labelledby="rates-label">
        <h3 id="rates-label" class="group-label">${t("rates")}</h3>
        <div class="list">
          <button id="settings-refresh" class="list-row" type="button">
            <span class="row-title">${t("refreshNow")}</span><span id="settings-updated" class="row-value"></span>
          </button>
          <div class="list-row is-static"><span class="row-title">${t("source")}</span><span id="settings-source" class="row-value"></span></div>
        </div>
      </section>
      <section class="group" aria-labelledby="about-label">
        <h3 id="about-label" class="group-label">${t("about")}</h3>
        <div class="list">
          <div class="list-row is-static"><span class="row-title">${t("version")}</span><span class="row-value">${__APP_VERSION__}</span></div>
          <div class="list-row is-static"><span class="row-title">${t("madeBy")}</span><span class="row-value">DEAC.ONLINE @ WORLDBUILD.IO</span></div>
          <button id="debug-open" class="list-row" type="button" aria-haspopup="dialog" aria-controls="debug-panel">
            <span class="row-title">${t("diagnostics")}</span>${rightIcon}
          </button>
        </div>
      </section>
    </div>
  </dialog>
  ${
    store.billing
      ? `<dialog id="support-dialog" class="sheet support-dialog" aria-labelledby="support-title">
    ${sheetHead("support-title", t("extras"), t("closeExtras"))}
    <div class="sheet-body support-body">
      <p class="support-intro">${t("supportIntro")}</p>
      ${packOffer(PRODUCT_LOOKS, t("filmPack"), "looks", t("filmLooks"))}
      ${packOffer(PRODUCT_CUTE, t("cutePack"), "cute", t("cuteLooks"))}
      <article class="offer offer-fan" data-product="${PRODUCT_FAN}">
        <h3 class="offer-title">${starIcon}<span>${t("megaSuperFan")}</span></h3>
        <p class="offer-text">${t("fanText")}</p>
        <button class="btn offer-buy" type="button" data-buy="${PRODUCT_FAN}">${t("buy")}</button>
      </article>
      <p id="support-message" class="support-message" role="status" aria-live="polite"></p>
      ${canRate ? `<button id="support-rate" class="btn support-restore" type="button" hidden>${t("rateApp")}</button>` : ""}
      <button id="support-restore" class="btn support-restore" type="button">${t("restorePurchases")}</button>
    </div>
  </dialog>`
      : ""
  }
  <dialog id="debug-panel" class="sheet debug-panel" aria-labelledby="debug-title">
    ${sheetHead("debug-title", t("diagnostics"), t("closeDiagnostics"))}
    <div class="sheet-body">
      <div id="debug-content" class="debug-meta"></div>
      <h3 class="group-label">${t("sessionLog")}</h3>
      <pre id="session-log" tabindex="0"></pre>
      <div class="debug-actions">
        <button id="debug-refresh" class="btn" type="button">${t("refreshRates")}</button>
        <button id="clear-cache" class="btn" type="button">${t("clearCache")}</button>
        <button id="copy-diagnostics" class="btn" type="button">${t("copyReport")}</button>
        <button id="install-app" class="btn" type="button" hidden>${t("installApp")}</button>
      </div>
    </div>
  </dialog>
  <aside id="preview-bar" class="preview-bar" hidden>
    <span class="preview-label"><span class="preview-kicker">${t("preview")}</span><b id="preview-name"></b></span>
    <button id="preview-unlock" class="btn preview-unlock" type="button">${t("unlock")}</button>
    <button id="preview-exit" class="btn" type="button" aria-label="${t("previewExitAria")}">${t("back")}</button>
  </aside>
  <aside id="update-toast" hidden>${t("newVersionReady")} <button id="update-app" class="btn" type="button">${t("update")}</button></aside>`;

/* ---------- elements ---------- */

function byId<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const amount = byId<HTMLInputElement>("amount");
const result = byId<HTMLInputElement>("result");
const fromTrigger = byId<HTMLButtonElement>("from-trigger");
const toTrigger = byId<HTMLButtonElement>("to-trigger");
const swapButton = byId<HTMLButtonElement>("swap");
const statusButton = byId<HTMLButtonElement>("rate-status");
const currencyPicker = byId<HTMLDialogElement>("currency-picker");
const currencyPickerTitle = byId("currency-picker-title");
const currencySearch = byId<HTMLInputElement>("currency-search");
const debugPanel = byId<HTMLDialogElement>("debug-panel");
const tipDialog = tipsAllowed ? byId<HTMLDialogElement>("tip-dialog") : null;
const designDialog = byId<HTMLDialogElement>("design-dialog");
const designOpen = byId<HTMLButtonElement>("design-open");
const supportDialog = store.billing ? byId<HTMLDialogElement>("support-dialog") : null;

/**
 * Tap-to-replace. A tap on an amount arms "replace": the well inverts, the
 * caret sits at the end, and the first keystroke replaces the whole value.
 * No native selection is made, so Android never raises its Cut/Copy/Read-aloud
 * bar over DONE or COPY. A second tap places the caret to edit in place.
 */
function selectAllOnFocus(input: HTMLInputElement) {
  const well = input.closest(".well")!;
  let focusing = false;
  let armed = false;
  let pendingFrom = -1; // value length when an armed append began
  const disarm = () => {
    armed = false;
    well.classList.remove("is-replacing");
  };
  const arm = () => {
    armed = Boolean(input.value);
    well.classList.toggle("is-replacing", armed);
    const end = input.value.length;
    try {
      input.setSelectionRange(end, end);
    } catch {
      /* some input modes refuse selection APIs */
    }
  };
  input.addEventListener("focus", () => {
    focusing = true;
    window.setTimeout(() => (focusing = false), 500); // keyboard focus: no click follows
    arm();
    requestAnimationFrame(() => {
      if (armed && document.activeElement === input) arm();
    });
  });
  // Runs before the converter's own input handler (registered first).
  input.addEventListener("beforeinput", (event) => {
    if (!armed) return;
    const end = input.value.length;
    const atEnd = input.selectionStart === end && input.selectionEnd === end;
    // a real full selection (e.g. select-all, or a test's fill) needs no help
    pendingFrom = atEnd ? end : -1;
    if (atEnd && event.inputType.startsWith("delete")) pendingFrom = -2;
  });
  input.addEventListener("input", () => {
    if (pendingFrom === -2) input.value = "";
    else if (pendingFrom >= 0) input.value = input.value.slice(pendingFrom);
    pendingFrom = -1;
    disarm();
  });
  input.addEventListener("blur", () => {
    disarm();
    // a selection left in a blurred field keeps Android's Copy/Share bar up
    window.getSelection()?.removeAllRanges();
    try {
      input.setSelectionRange(0, 0);
    } catch {
      /* ignore */
    }
  });
  input.addEventListener("click", () => {
    if (focusing) focusing = false; // the tap that focused it
    else disarm(); // a second tap places the caret
  });
  // Android selects the tapped number itself (smart selection) and raises its
  // Cut/Copy bar over DONE. While armed, collapse any selection to the end:
  // a collapsed selection dismisses that bar.
  const collapse = () => {
    if (!armed || document.activeElement !== input) return;
    const end = input.value.length;
    if (input.selectionStart !== end || input.selectionEnd !== end) {
      try {
        input.setSelectionRange(end, end);
      } catch {
        /* ignore */
      }
    }
  };
  input.addEventListener("select", collapse);
  document.addEventListener("selectionchange", collapse);
  input.addEventListener("focus", () => {
    for (const ms of [120, 300, 600]) window.setTimeout(collapse, ms);
  });
}
selectAllOnFocus(amount);
selectAllOnFocus(result);

function log(message: string) {
  logs.push(`[${new Date().toLocaleTimeString()}] ${message}`);
  if (logs.length > 100) logs.shift();
  renderDebug();
}

function save() {
  savePreferences({
    amount: amount.value,
    result: result.value,
    from: fromCode,
    to: toCode,
    source,
    favorites: [],
    feePercent: "",
  });
}

/* ---------- converter ---------- */

function syncCurrencyTriggers() {
  const fromCurrency = getCurrency(fromCode);
  const toCurrency = getCurrency(toCode);
  fromTrigger.querySelector(".currency-trigger-code")!.textContent = fromCode;
  toTrigger.querySelector(".currency-trigger-code")!.textContent = toCode;
  byId("amount-name").textContent = upper(fromCurrency?.name ?? fromCode);
  byId("result-name").textContent = upper(toCurrency?.name ?? toCode);
  fromTrigger.setAttribute(
    "aria-label",
    t("topCurrencyAria", { currency: `${fromCode}${fromCurrency ? ` ${fromCurrency.name}` : ""}` }),
  );
  toTrigger.setAttribute(
    "aria-label",
    t("bottomCurrencyAria", { currency: `${toCode}${toCurrency ? ` ${toCurrency.name}` : ""}` }),
  );
  paintFields();
}

const nameOf = (code: string) => getCurrency(code)?.name ?? code;

/** Amount sizes, biggest first (styles.css sizes the input from data-size). */
const AMOUNT_SIZES = [40, 32, 24, 16, 12, 8];
/** Fit the amount to its well: Press Start 2P is monospace, so 1 char = 1 em. */
function fitInput(input: HTMLInputElement) {
  const chars = Math.max(input.value.length, 1);
  const width = input.clientWidth - 2;
  if (width <= 0) return;
  // While editing, never below 16px (readable, and iOS zooms inputs under 16px
  // on focus). At rest a very long amount may go smaller rather than be cut off.
  const editing = document.activeElement === input;
  const floor = editing ? 16 : 8;
  const size = AMOUNT_SIZES.find((px) => px <= floor || chars * px <= width) ?? floor;
  input.dataset.size = String(size);
}

/**
 * Roles follow the direction: the field you type in says YOU TYPE, the computed
 * one says ≈ YOU GET in the accent colour. Labels stay true after a flip.
 */
function paintFields() {
  const legs = {
    top: app.querySelector<HTMLElement>('[data-leg="top"]')!,
    bottom: app.querySelector<HTMLElement>('[data-leg="bottom"]')!,
  };
  const drivenSide = source === "top" ? "bottom" : "top";
  legs[source].classList.remove("is-driven");
  legs[drivenSide].classList.add("is-driven");
  byId(source === "top" ? "amount-role" : "result-role").textContent = t("youType");
  byId(source === "top" ? "result-role" : "amount-role").textContent = t("youGet");
  const typedCode = source === "top" ? fromCode : toCode;
  const drivenCode = source === "top" ? toCode : fromCode;
  byId("swap-cap").textContent = t("typeIn", { code: drivenCode });
  const sourceInput = source === "top" ? amount : result;
  const drivenInput = source === "top" ? result : amount;
  sourceInput.setAttribute("aria-label", t("youTypeAria", { name: nameOf(typedCode) }));
  drivenInput.setAttribute(
    "aria-label",
    t("youGetAria", { name: nameOf(drivenCode) }),
  );
  swapButton.setAttribute("aria-label", t("flipToAria", { name: nameOf(drivenCode) }));
  swapButton.title = t("flipToTitle", { code: drivenCode });
  byId(source === "top" ? "amount-copy" : "result-copy").hidden = true;
  byId(source === "top" ? "result-copy" : "amount-copy").hidden =
    !drivenInput.value || document.activeElement === drivenInput;
  byId(source === "top" ? "result-copy" : "amount-copy").setAttribute(
    "aria-label",
    t("copyAria", { value: drivenInput.value, name: nameOf(drivenCode) }),
  );
  paintSats(amount, fromCode, "amount-sats");
  paintSats(result, toCode, "result-sats");
  fitInput(amount);
  fitInput(result);
}

/** Bitcoin amounts also read in sats (1 BTC = 100,000,000 sats). */
function paintSats(input: HTMLInputElement, code: string, id: string) {
  const node = byId(id);
  const parsed = code === "BTC" && input.value ? parse(input.value) : null;
  if (!parsed?.valid) {
    node.hidden = true;
    return;
  }
  const sats = new Big(parsed.normalized).times(1e8).round(0, Big.roundHalfUp);
  node.textContent = t("sats", { sats: new Intl.NumberFormat().format(BigInt(sats.toFixed(0))) }).replace(/^= /, "=\u00a0");
  node.classList.toggle("is-long", node.textContent.length > 18);
  node.hidden = false;
}

let announceTimer = 0;
/** Speak to VoiceOver; clearing first makes repeats (e.g. copying twice) speak again. */
function say(text: string) {
  const node = byId("announce");
  node.textContent = "";
  window.setTimeout(() => (node.textContent = text), 50);
}
/** Spoken summary — only after the user acts (typing, flipping, picking). Typed side first. */
function announce(prefix = "") {
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => {
    const parts: string[] = [];
    if (prefix) parts.push(prefix);
    const [typed, typedCode, got, gotCode] =
      source === "top"
        ? [amount.value, fromCode, result.value, toCode]
        : [result.value, toCode, amount.value, fromCode];
    if (typed && got)
      parts.push(t("saidResult", { typed, typedName: nameOf(typedCode), got, gotName: nameOf(gotCode) }));
    if (parts.length) say(parts.join(". "));
  }, prefix ? 250 : 700);
}

function renderConversion() {
  finishTally();
  const rate = table?.rates[toCode];
  const fromCurrency = getCurrency(fromCode);
  const toCurrency = getCurrency(toCode);
  const sourceInput = source === "top" ? amount : result;
  const drivenInput = source === "top" ? result : amount;
  const sourceError = byId(source === "top" ? "amount-error" : "result-error");
  const drivenError = byId(source === "top" ? "result-error" : "amount-error");
  const drivenCurrency = source === "top" ? toCurrency : fromCurrency;
  const parsed = parse(sourceInput.value);
  const invalid = Boolean(sourceInput.value && !parsed.valid);

  const previousError = sourceError.textContent;
  drivenError.textContent = "";
  sourceError.textContent = clipped
    ? t("maxLength")
    : !parsed.valid && invalid
      ? shortReason(parsed.reason)
      : "";
  // VoiceOver doesn't re-read aria-describedby, so speak a new error once
  if (sourceError.textContent && sourceError.textContent !== previousError)
    say(sourceError.textContent === t("maxLength") ? t("saidMaxLength") : t("saidNumbersOnly"));
  sourceInput.closest(".well")!.classList.toggle("is-invalid", invalid);
  sourceInput.closest(".well")!.classList.toggle("is-limit", clipped);
  sourceError.classList.toggle("is-notice", clipped);
  drivenError.classList.remove("is-notice");
  drivenInput.closest(".well")!.classList.remove("is-invalid");

  if (sourceInput.value && parsed.valid && rate && drivenCurrency) {
    const mid =
      source === "top"
        ? calculate(parsed.normalized, rate)!
        : calculateInverse(parsed.normalized, rate)!;
    const before = parse(drivenInput.value);
    drivenInput.value = formatResult(mid, drivenCurrency);
    if (tallyNext && before.valid) tally(drivenInput, before.normalized, mid, drivenCurrency);
  } else {
    // empty, invalid or no rate: never leave a stale number standing
    drivenInput.value = "";
    if (sourceInput.value && parsed.valid && !rate && status !== "loading" && status !== "refreshing")
      drivenError.textContent = t(table ? "noRate" : online() ? "noData" : "offline");
  }

  tallyNext = false;
  paintFields();
  renderStatus();
  save();
}

/**
 * After a flip, a pick, or a refresh you asked for, the answer counts up like a
 * game score. Only the pixels animate: everything that reads the field (save,
 * COPY, sats, VoiceOver) sees the final value, and any interaction finishes the
 * count at once.
 */
let tallyNext = false;
let tallyTimer = 0;
let tallyDone: (() => void) | null = null;
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function finishTally() {
  tallyDone?.();
}
function tally(
  input: HTMLInputElement,
  from: string,
  to: string,
  currency: NonNullable<ReturnType<typeof getCurrency>>,
) {
  finishTally();
  const a = Number(from);
  const b = Number(to);
  const finalText = input.value;
  if (reduceMotion() || !Number.isFinite(a) || !Number.isFinite(b) || a === b) return;
  if (document.activeElement === input) return; // never rewrite a field being edited
  const well = input.closest(".well")!;
  well.classList.add("is-tallying");
  let k = 0;
  tallyDone = () => {
    window.clearInterval(tallyTimer);
    tallyDone = null;
    input.value = finalText;
    well.classList.remove("is-tallying");
    fitInput(input);
  };
  tallyTimer = window.setInterval(() => {
    k += 1;
    if (k >= 5) return finishTally();
    input.value = formatResult(String(a + ((b - a) * k) / 5), currency);
    fitInput(input);
  }, 40);
}
// any touch, key or copy settles the number immediately
document.addEventListener("pointerdown", finishTally, true);
document.addEventListener("keydown", finishTally, true);
document.addEventListener("focusin", finishTally, true); // e.g. a VoiceOver swipe onto the answer

function shortReason(reason: string) {
  if (/18 significant/.test(reason)) return t("maxLength");
  return t("numbersOnly");
}

/** Where the decimal point is, using the same rules as parseAmount (-1 if none). */
function decimalIndex(raw: string): number {
  const dot = raw.lastIndexOf(".");
  const comma = raw.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) return Math.max(dot, comma); // "1.250,50" / "1,250.50"
  const sep = dot >= 0 ? "." : comma >= 0 ? "," : null;
  if (!sep) return -1;
  if (sep === decimalSeparator) return raw.lastIndexOf(sep);
  const parts = raw.replace(/[\s\u00a0\u202f'’]/g, "").split(sep);
  const grouped =
    /^\d{1,3}$/.test(parts[0]) && parts[0] !== "0" && parts.slice(1).every((p) => /^\d{3}$/.test(p));
  if (grouped) return -1;
  return parts.length === 2 ? raw.lastIndexOf(sep) : -1;
}

let clipped = false;
/**
 * Keep only characters that can be part of a number and cap it at 12 whole
 * digits / 18 in all. It never moves or rewrites separators, so a pasted
 * "$1,250.50" or "€1.250,50" reaches the parser intact in any locale.
 */
function sanitize(input: HTMLInputElement) {
  const raw = input.value.replace(/[^\d.,\s\u00a0\u202f'’]/g, "").replace(/^\s+/, "");
  const cut = decimalIndex(raw);
  let whole = 0;
  let total = 0;
  let out = "";
  [...raw].forEach((ch, i) => {
    if (!/\d/.test(ch)) {
      out += ch;
      return;
    }
    const isWhole = cut < 0 || i < cut;
    if (total >= 18 || (isWhole && whole >= 12)) {
      clipped = true;
      return;
    }
    if (isWhole) whole += 1;
    total += 1;
    out += ch;
  });
  if (out !== input.value) input.value = out;
}

/** Show a parsed amount the locale's way: grouped, with its decimal point. */
function formatTyped(normalized: string) {
  const [int, frac] = normalized.split(".");
  const grouped = new Intl.NumberFormat(undefined, { useGrouping: true }).format(BigInt(int));
  return frac ? `${grouped}${decimalSeparator}${frac}` : grouped;
}
// Typed amounts are reformatted on blur with the same locale rules as the
// computed side (1250.5 → 1,250.5 / 1 250,5 / 1.250,5) and shown plain while
// editing (1250.5 / 1250,5). Both go through the locale-aware parser, so the
// round trip never changes the number.
function groupOnBlur(input: HTMLInputElement) {
  const parsed = parse(input.value);
  if (!parsed.valid) return;
  input.value = formatTyped(parsed.normalized);
  fitInput(input);
}
function ungroupOnFocus(input: HTMLInputElement) {
  const parsed = parse(input.value);
  if (!parsed.valid) return;
  const plain = parsed.normalized.replace(".", decimalSeparator);
  if (plain !== input.value) input.value = plain; // replace is armed separately; no native selection
  fitInput(input);
}

/** What COPY puts on the clipboard: the value as shown, digits plus the decimal point. */
function copyValue(display: string) {
  return display
    .split(decimalSeparator)
    .map((part) => part.replace(/\D/g, ""))
    .join(decimalSeparator);
}

/* ---------- status line ---------- */

/** The day the shown pair's rate was published, e.g. "27 Dec" (not when it was downloaded). */
function rateDay() {
  const published = table?.dates[toCode];
  if (!published) return "";
  // some banks already publish under tomorrow's date: never show a day in the future
  const day = new Date(Math.min(new Date(`${published}T00:00`).getTime(), Date.now()));
  // no-break spaces: "UPDATED 27 DEC" may wrap, but never inside the date
  return day.toLocaleDateString(undefined, { day: "numeric", month: "short" }).replace(/ /g, "\u00a0");
}

function renderStatus() {
  const pairRate = table?.rates[toCode] ?? null;
  const refreshing = status === "loading" || status === "refreshing";
  const line = describeStatus(table, Date.now(), {
    online: online(),
    pairRate,
    fromCode,
    toCode,
    feePercent: "",
    fetchError: status === "error" ? lastError : null,
    refreshing,
  });
  let kind: string = line.kind;
  let label = "";
  let hint = "";
  const when = upper(rateDay());
  const age = table ? Date.now() - table.fetchedAt : 0;
  if (table && !pairRate && !refreshing) kind = "error";
  // open apps refresh hourly: only call rates saved once that refresh is overdue
  if (kind === "stale" && age < FRESH_MS + 10 * 60_000 && !lastFetchFailed) kind = "fresh";
  switch (kind) {
    case "loading":
      label = t("loading");
      hint = t("fetchingRates");
      break;
    case "refreshing":
      label = t("updating");
      hint = t("fetchingLatest");
      break;
    case "fresh":
      label = t("latest");
      hint = lastFetchFailed ? t("couldntUpdateRetry") : "";
      break;
    case "stale":
      label = t("saved");
      hint = t(
        age > 24 * 3_600_000
          ? lastFetchFailed
            ? "oldRatesCouldntUpdate"
            : "oldRatesTapToUpdate"
          : lastFetchFailed
            ? "couldntUpdateRetry"
            : "tapToUpdate",
      );
      break;
    case "offline":
      label = t("offline");
      hint = t(
        !table
          ? "noSavedRatesRetry"
          : age > 24 * 3_600_000
            ? "oldSavedRatesRetry"
            : "showingSavedRetry",
      );
      break;
    default:
      label = t("noRates");
      hint =
        table && !pairRate
          ? t("noRateForPair", { from: fromCode, to: toCode })
          : t("cantGetRates");
  }
  statusButton.dataset.kind = kind;
  byId("status-label").textContent = label;
  byId("status-when").textContent = when && kind !== "error" ? t("updatedWhen", { when }) : "";
  // lead with the currency you're typing in
  const inverse = pairRate ? calculateInverse("1", pairRate) : null;
  const forward = pairRate ? rateLine(fromCode, toCode, pairRate) : "";
  const backward = inverse ? rateLine(toCode, fromCode, inverse) : "";
  const [main, second] = source === "top" ? [forward, backward] : [backward, forward];
  byId("status-rate").innerHTML =
    main && kind !== "error" ? main.replace(" = ", ' <span class="eq">=</span> ') : "";
  byId("status-inverse").textContent = second && kind !== "error" ? second : "";
  byId("status-hint").textContent = hint;
  statusButton.setAttribute(
    "aria-label",
    [
      label,
      byId("status-rate").textContent ?? "",
      byId("status-inverse").textContent,
      when ? t("updatedWhenAria", { when }) : "",
      hint || t("refreshRatesAria"),
    ]
      .filter(Boolean)
      .join(". "),
  );
  statusButton.setAttribute("aria-busy", String(refreshing));
  const alertText = kind === "error" ? hint.replace(t("tapToRetrySuffix"), "") : "";
  if (byId("main-error").textContent !== alertText) byId("main-error").textContent = alertText;
  const sourceName = (table?.provider ?? "Frankfurter").toUpperCase();
  byId("foot-data").textContent = t("footData", { source: sourceName });
  byId("settings-source").textContent = sourceName;
  byId("settings-updated").textContent = when ? t("updatedWhen", { when }) : "";
}

/** "1 ZAR = 0.0558 USD", or in sats when a bitcoin rate is tiny: "1 ZAR = 58 SATS". */
function rateLine(a: string, b: string, rate: string) {
  if (b === "BTC" && Number(rate) < 0.0001) {
    const sats = new Big(rate).times(1e8);
    const shown = sats.gte(10) ? sats.round(0).toFixed(0) : sats.round(2).toString();
    return t("rateSats", {
      code: a,
      sats: new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(shown)),
    });
  }
  return `1 ${a} = ${formatRate(rate)} ${b}`;
}

/* ---------- rates ---------- */

async function loadRates(force = false, userAsked = false) {
  abortController?.abort();
  const own = new AbortController();
  abortController = own;
  status = table ? "refreshing" : "loading";
  renderStatus();
  const cached = await getCachedRates(fromCode);
  if (own.signal.aborted) return;
  // after a failed fetch keep trying, or OFFLINE would stay up long after the network is back
  const willFetch = force || !cached || !isFresh(cached.fetchedAt) || lastFetchFailed;
  if (cached) {
    table = cached;
    status = !online()
      ? "offline"
      : willFetch
        ? "refreshing" // a fetch follows: don't flash SAVED in between
        : "fresh";
    log(`Loaded cached ${cached.base} rates`);
    renderConversion();
  }
  // navigator.onLine is a hint only — always attempt the network when needed.
  if (!willFetch) return;
  const started = performance.now();
  status = table ? "refreshing" : "loading";
  renderStatus();
  log(`Fetching ${fromCode} rates`);
  try {
    const fetched = await provider.getRates(fromCode, own.signal);
    if (own.signal.aborted || fetched.base !== fromCode) return;
    const loaded = keepNewest(cached, fetched);
    if (!loaded.rates[toCode])
      throw new Error(`No current rate is available for ${fromCode} → ${toCode}.`);
    const previous = table;
    table = loaded;
    requestDuration = Math.round(performance.now() - started);
    await setCachedRates(loaded);
    const changed = Boolean(previous) && JSON.stringify(previous?.rates) !== JSON.stringify(loaded.rates);
    status = "fresh";
    lastError = "None";
    lastFetchFailed = false;
    lastFetchOffline = false;
    tallyNext = changed && userAsked;
    pingLive();
    log(`Loaded ${Object.keys(loaded.rates).length} valid rates`);
  } catch (error) {
    if (own.signal.aborted) return;
    lastFetchFailed = true;
    lastFetchOffline =
      !navigator.onLine ||
      error instanceof TypeError ||
      (error instanceof Error && /timed out/i.test(error.message));
    lastError =
      error instanceof Error ? error.message : "Rates are temporarily unavailable.";
    if (!online()) status = "offline";
    else status = table ? "stale" : "error";
    log(lastError);
  }
  renderConversion();
  renderDebug();
}

function pingLive() {
  const dot = statusButton.querySelector(".status-dot")!;
  dot.classList.remove("is-ping");
  void (dot as HTMLElement).offsetWidth;
  dot.classList.add("is-ping");
  window.setTimeout(() => dot.classList.remove("is-ping"), 500);
}

/* ---------- recent pairs ---------- */

const PAIRS_KEY = "deac-currency-pairs-v1";
function loadPairs(): [string, string][] {
  try {
    const list = JSON.parse(localStorage.getItem(PAIRS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((p): p is string => typeof p === "string")
      .map((p) => p.split(">") as [string, string])
      .filter(([a, b]) => getCurrency(a) && getCurrency(b) && a !== b);
  } catch {
    return [];
  }
}
function pushPair(a: string, b: string) {
  const key = `${a}>${b}`;
  const reverse = `${b}>${a}`; // B→A is the same pair (the flip button covers direction)
  const list = [key, ...loadPairs().map(([x, y]) => `${x}>${y}`).filter((k) => k !== key && k !== reverse)].slice(0, 6);
  try {
    localStorage.setItem(PAIRS_KEY, JSON.stringify(list));
  } catch {
    /* non-fatal */
  }
}
function renderPairs() {
  const pairs = loadPairs().slice(0, 4);
  const isCurrent = ([a, b]: [string, string]) =>
    (a === fromCode && b === toCode) || (a === toCode && b === fromCode);
  byId("pairs").hidden = pairs.filter((p) => !isCurrent(p)).length === 0;
  const focusedKey = (document.activeElement as HTMLElement | null)?.dataset?.pair;
  byId("pairs-row").innerHTML = pairs
    .map(
      (p) =>
        `<button type="button" class="pair-chip" data-pair="${p[0]}>${p[1]}" data-from="${p[0]}" data-to="${p[1]}" aria-pressed="${isCurrent(p)}" aria-label="${t("pairAria", { from: nameOf(p[0]), to: nameOf(p[1]) })}"><span>${p[0]}</span>${arrowIcon}<span>${p[1]}</span></button>`,
    )
    .join("");
  // keep focus on the chip that was tapped (the row is rebuilt in place, same order)
  if (focusedKey)
    byId("pairs-row").querySelector<HTMLElement>(`[data-pair="${focusedKey}"]`)?.focus({ preventScroll: true });
}
/** Switch the pair (from a chip or the picker), remembering where you were. */
function setPair(a: string, b: string, fromChip = false) {
  if (a === fromCode && b === toCode) return;
  if (!fromChip) {
    // chips keep their order so they don't move under your finger
    pushPair(fromCode, toCode);
    pushPair(a, b);
  }
  const baseChanged = a !== fromCode;
  fromCode = a;
  toCode = b;
  syncCurrencyTriggers();
  tallyNext = true;
  if (baseChanged) {
    table = null;
    status = "loading";
  }
  renderConversion();
  renderPairs();
  announce(t("pairAria", { from: nameOf(fromCode), to: nameOf(toCode) }));
  if (baseChanged || !table?.rates[toCode]) void loadRates(!baseChanged);
}

/* ---------- currency picker ---------- */

function paintCurrencyPickerSelection() {
  const selected = currencyPickerTarget === "from" ? fromCode : toCode;
  const other = currencyPickerTarget === "from" ? toCode : fromCode;
  currencyPicker.querySelectorAll<HTMLButtonElement>(".currency-option").forEach((btn) => {
    const active = btn.dataset.code === selected;
    btn.setAttribute("aria-current", String(active));
    btn.classList.toggle("is-selected", active);
    const isOther = btn.dataset.code === other;
    btn.classList.toggle("is-other", isOther);
    const c = getCurrency(btn.dataset.code ?? "");
    btn.setAttribute(
      "aria-label",
      isOther ? t("optionSwaps", { code: c?.code ?? "", name: c?.name ?? "" }) : `${c?.code} ${c?.name}`,
    );
  });
}

const RECENTS_KEY = "deac-currency-recents-v1";
function loadRecents(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === "string" && !!getCurrency(c)) : [];
  } catch {
    return [];
  }
}
function pushRecent(code: string) {
  const list = [code, ...loadRecents().filter((c) => c !== code)].slice(0, 6);
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(list));
  } catch {
    /* non-fatal */
  }
}
function renderRecents() {
  const selected = currencyPickerTarget === "from" ? fromCode : toCode;
  const other = currencyPickerTarget === "from" ? toCode : fromCode;
  // history first, topped up with the usual suspects
  const codes = [...new Set([...loadRecents(), "USD", "EUR", "GBP", "BTC"])]
    .filter((c) => c !== selected)
    .slice(0, 4);
  byId("currency-recents").hidden = codes.length === 0 || Boolean(currencySearch.value.trim());
  byId("currency-recents-row").innerHTML = codes
    .map(
      (c) =>
        `<button type="button" class="recent-chip" data-code="${c}" aria-label="${t(c === other ? "recentChipSwaps" : "recentChip", { code: c, name: nameOf(c) })}">${c}</button>`,
    )
    .join("");
}

/** Enter picks the best match: exact code, then code prefix, then name prefix, then anything. */
function bestMatch(): string | undefined {
  const q = currencySearch.value.trim().toLowerCase();
  const visible = [...currencyPicker.querySelectorAll<HTMLButtonElement>(".currency-option:not([hidden])")];
  const score = (b: HTMLButtonElement) => {
    const code = (b.dataset.code ?? "").toLowerCase();
    const name = getCurrency(b.dataset.code ?? "")?.name.toLocaleLowerCase() ?? "";
    if (code === q) return 0;
    if (code.startsWith(q)) return 1;
    if (name.startsWith(q)) return 2;
    if (name.includes(q)) return 3;
    return 4;
  };
  return visible.sort((a, b) => score(a) - score(b))[0]?.dataset.code;
}

/** Light up the matched letters ("do" → DOllar). */
function highlight(node: Element, q: string) {
  const el = node as HTMLElement;
  const text = (el.dataset.text ??= el.textContent ?? "");
  const i = q ? text.toLocaleLowerCase().indexOf(q) : -1;
  if (i < 0) {
    el.textContent = text;
    return;
  }
  el.innerHTML = `${text.slice(0, i)}<mark>${text.slice(i, i + q.length)}</mark>${text.slice(i + q.length)}`;
}

function filterCurrencies() {
  const q = currencySearch.value.trim().toLowerCase();
  let shown = 0;
  currencyPicker.querySelectorAll<HTMLElement>(".currency-group").forEach((group) => {
    let groupShown = 0;
    group.querySelectorAll<HTMLButtonElement>(".currency-option").forEach((btn) => {
      const match = !q || (btn.dataset.search ?? "").includes(q);
      btn.hidden = !match;
      if (match) groupShown += 1;
      highlight(btn.querySelector(".opt-code")!, q);
      highlight(btn.querySelector(".opt-name")!, q);
    });
    group.hidden = groupShown === 0;
    shown += groupShown;
    const visible = group.querySelectorAll<HTMLButtonElement>(".currency-option:not([hidden])");
    group.querySelectorAll(".currency-option").forEach((b) => b.classList.remove("is-last"));
    visible[visible.length - 1]?.classList.add("is-last");
  });
  byId("currency-empty").hidden = shown > 0;
  renderRecents();
}

function openCurrencyPicker(target: "from" | "to") {
  currencyPickerTarget = target;
  const typing = (target === "from") === (source === "top");
  currencyPickerTitle.textContent = t(typing ? "pickerTypeTitle" : "pickerGetTitle");
  currencySearch.value = "";
  filterCurrencies();
  paintCurrencyPickerSelection();
  currencyPicker.showModal();
  const selected = currencyPicker.querySelector<HTMLButtonElement>(".currency-option.is-selected");
  selected?.scrollIntoView({ block: "center" });
  (selected ?? currencyPicker.querySelector<HTMLElement>(".close"))?.focus({ preventScroll: true });
}

function closeCurrencyPicker() {
  if (!currencyPicker.open) return;
  currencyPicker.close();
  currencyPickerTarget = null;
}

function applyCurrencyPick(code: string) {
  if (!currencyPickerTarget || !getCurrency(code)) return;
  const target = currencyPickerTarget;
  const current = target === "from" ? fromCode : toCode;
  const other = target === "from" ? toCode : fromCode;
  closeCurrencyPicker();
  pushRecent(code);
  if (code === current) return;
  if (code === other) setPair(toCode, fromCode); // picking the other side trades places
  else if (target === "from") setPair(code, toCode);
  else setPair(fromCode, code);
}

/* ---------- events: converter ---------- */

/** A paste like "R50 - R100" or "Total: 1,250.50 (15% VAT)" keeps its first number. */
function firstNumberOnPaste(input: HTMLInputElement, event: Event) {
  if ((event as InputEvent).inputType !== "insertFromPaste") return;
  const match = /\d[\d.,\s\u00a0\u202f'’]*\d|\d/.exec(input.value);
  if (match) input.value = match[0];
}

amount.addEventListener("input", (event) => {
  clipped = false;
  firstNumberOnPaste(amount, event);
  sanitize(amount);
  source = "top";
  renderConversion();
  announce();
});
result.addEventListener("input", (event) => {
  clipped = false;
  firstNumberOnPaste(result, event);
  sanitize(result);
  source = "bottom";
  renderConversion();
  announce();
});
for (const input of [amount, result]) {
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") input.blur();
  });
  input.addEventListener("focus", () => ungroupOnFocus(input));
  input.addEventListener("blur", () => {
    const isSource = (source === "top" ? amount : result) === input;
    if (isSource) {
      groupOnBlur(input);
      save();
    } else {
      renderConversion(); // restore the computed value's formatting
    }
  });
}

// DONE closes the decimal pad (it has no return key on iPhone).
for (const [doneId, input] of [["amount-done", amount], ["result-done", result]] as const) {
  const done = byId<HTMLButtonElement>(doneId);
  done.addEventListener("pointerdown", (event) => event.preventDefault()); // keep focus until click
  done.addEventListener("click", () => input.blur());
  input.addEventListener("focus", () => {
    done.hidden = false;
    paintFields();
  });
  input.addEventListener("blur", () => {
    done.hidden = true;
    window.setTimeout(paintFields, 0);
  });
}

// Copy the computed amount as shown, minus grouping, so it pastes as a number.
for (const [btnId, input] of [["amount-copy", amount], ["result-copy", result]] as const) {
  const btn = byId<HTMLButtonElement>(btnId);
  let resetTimer = 0;
  btn.addEventListener("click", async () => {
    if (!input.value) return;
    const code = input === amount ? fromCode : toCode;
    window.clearTimeout(resetTimer);
    try {
      await navigator.clipboard.writeText(copyValue(input.value));
      btn.innerHTML = `${checkIcon}${t("copied")}`;
      const well = input.closest(".well")!;
      well.classList.remove("is-copied");
      void (well as HTMLElement).offsetWidth;
      well.classList.add("is-copied");
      window.setTimeout(() => well.classList.remove("is-copied"), 400);
      say(t("saidCopied", { value: input.value, name: nameOf(code) }));
    } catch {
      btn.textContent = t("cantCopy");
      say(t("saidCantCopy"));
    }
    resetTimer = window.setTimeout(() => (btn.textContent = t("copy")), 1400);
  });
}

// Touch taps shouldn't leave keyboard-style focus rings behind (e.g. on the
// gear after a sheet closes); a hardware keyboard brings them back.
document.addEventListener(
  "pointerdown",
  () => (document.documentElement.dataset.input = "touch"),
  true,
);
document.addEventListener(
  "keydown",
  (event) => {
    if (event.key === "Tab" || event.key.startsWith("Arrow"))
      document.documentElement.dataset.input = "keys";
  },
  true,
);
// Tap anywhere outside a field to put the keyboard away.
document.addEventListener("pointerdown", (event) => {
  const active = document.activeElement;
  if (
    (active === amount || active === result) &&
    (!(event.target as HTMLElement).closest(".well") ||
      (event.target as HTMLElement).closest(".copy-btn"))
  ) {
    (active as HTMLInputElement).blur();
  }
});

// The strip under a number belongs to its field: a tap there starts typing.
for (const input of [amount, result]) {
  input.closest(".well")!.addEventListener("click", (event) => {
    if (event.target !== input && !(event.target as HTMLElement).closest("button")) input.focus();
  });
}

fromTrigger.addEventListener("click", () => openCurrencyPicker("from"));
toTrigger.addEventListener("click", () => openCurrencyPicker("to"));
swapButton.addEventListener("click", () => {
  // Flip direction — currencies stay put and the typed amount carries over.
  // 1 FROM = X TO  →  Y FROM = 1 TO;  100 FROM = X TO  →  Y FROM = 100 TO.
  const sourceInput = source === "top" ? amount : result;
  const typed = sourceInput.value.trim();
  const carried = typed && parse(typed).valid ? typed : "1";
  if (source === "top") {
    result.value = carried;
    source = "bottom";
  } else {
    amount.value = carried;
    source = "top";
  }
  swapButton.classList.remove("is-flipping");
  void swapButton.offsetWidth;
  swapButton.classList.add("is-flipping");
  tallyNext = true;
  renderConversion();
  announce(t("saidNowTyping", { name: nameOf(source === "top" ? fromCode : toCode) }));
});
swapButton.addEventListener("animationend", () => swapButton.classList.remove("is-flipping"));
statusButton.addEventListener("click", () => void refreshByUser());

/** A refresh the user asked for, spoken when it lands. */
async function refreshByUser() {
  await loadRates(true, true);
  if (status === "fresh" && table) say(t("saidRatesUpdated", { when: rateDay() }));
  else if (lastFetchFailed) say(t("saidCouldntUpdate"));
}

/* ---------- events: dialogs ---------- */

function wireSheet(dialog: HTMLDialogElement, onClose: () => void = () => dialog.close()) {
  dialog.querySelector<HTMLButtonElement>(".sheet-head .close")?.addEventListener("click", onClose);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) onClose();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    onClose();
  });
}

wireSheet(currencyPicker, closeCurrencyPicker);
byId("pairs-row").addEventListener("click", (event) => {
  const chip = (event.target as HTMLElement).closest<HTMLButtonElement>(".pair-chip");
  if (chip?.dataset.from && chip.dataset.to) setPair(chip.dataset.from, chip.dataset.to, true);
});
currencySearch.addEventListener("input", filterCurrencies);
// with a hardware keyboard, typing a letter anywhere in the picker searches
currencyPicker.addEventListener("keydown", (event) => {
  if (event.target === currencySearch || event.metaKey || event.ctrlKey || event.altKey) return;
  if (/^[a-z$€£¥₿]$/i.test(event.key)) currencySearch.focus();
});
currencySearch.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    // search inputs swallow Escape to clear themselves; close the sheet instead
    event.preventDefault();
    closeCurrencyPicker();
    return;
  }
  if (event.key !== "Enter") return;
  // consume the key, or it re-activates the trigger that regains focus on close
  event.preventDefault();
  const code = bestMatch();
  if (code) applyCurrencyPick(code);
});
currencyPicker.addEventListener("click", (event) => {
  const btn = (event.target as HTMLElement).closest<HTMLButtonElement>(".currency-option, .recent-chip");
  if (!btn?.dataset.code) return;
  applyCurrencyPick(btn.dataset.code);
});

if (tipDialog) {
  wireSheet(tipDialog);
  byId("tip-open").addEventListener("click", () => {
    tipDialog.showModal();
    tipDialog.querySelector<HTMLElement>(".close")?.focus({ preventScroll: true });
  });
}

function commitTheme(next: DesignTheme) {
  designTheme = themeWithCustomFlag(next);
  showLook(designTheme);
  saveDesignTheme(designTheme);
  syncDesignControls();
}

function syncDesignControls() {
  const unlocks = store.entitlements();
  designDialog.querySelectorAll<HTMLButtonElement>("[data-font-id]").forEach((btn) => {
    const id = btn.dataset.fontId!;
    const locked = id !== "auto" && !fontUnlocked(id);
    btn.dataset.locked = String(locked);
    btn.setAttribute("aria-checked", String(id === fontChoice));
  });
  designDialog.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
    const locked = !lookUnlocked(btn.dataset.preset as DesignTheme["presetId"], unlocks);
    btn.dataset.locked = String(locked);
    btn.setAttribute("aria-checked", String(btn.dataset.preset === designTheme.presetId));
    btn.setAttribute(
      "aria-label",
      locked
        ? t("lookLockedAria", {
            look: btn.dataset.label ?? "",
            pack: t(
              ({ looks: "filmPackName", cute: "cutePackName", fan: "megaSuperFanName" } as const)[
                btn.dataset.tier as "looks" | "cute" | "fan"
              ],
            ),
          })
        : t("lookAria", { look: btn.dataset.label ?? "" }),
    );
  });
}

wireSheet(designDialog);
designOpen.addEventListener("click", () => {
  endPreview();
  syncDesignControls();
  renderStatus();
  designDialog.showModal();
  designDialog.querySelector<HTMLElement>(".close")?.focus({ preventScroll: true });
});
designDialog.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.dataset.preset as Exclude<DesignTheme["presetId"], "custom"> | undefined;
    if (!id) return;
    if (btn.dataset.locked === "true") {
      startPreview(id);
      return;
    }
    commitTheme(getPresetTheme(id));
  });
});
byId("settings-refresh").addEventListener("click", () => void refreshByUser());
designDialog.querySelectorAll<HTMLButtonElement>("[data-font-id]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.dataset.fontId!;
    if (btn.dataset.locked === "true") {
      openSupport(btn.dataset.tier === "cute" ? PRODUCT_CUTE : PRODUCT_LOOKS);
      return;
    }
    fontChoice = id;
    try {
      if (id === "auto") localStorage.removeItem(FONT_KEY);
      else localStorage.setItem(FONT_KEY, id);
    } catch {
      /* ignore */
    }
    showLook(designTheme);
    syncDesignControls();
    fitInput(amount);
    fitInput(result);
  });
});

/* ---------- extras (in-app purchases) ---------- */

function renderEntitlements() {
  const { looksPack, cutePack, superFan } = store.entitlements();
  byId("fan-badge").hidden = !(store.billing && superFan);
  // a refunded look goes back to NIGHT
  if (!lookUnlocked(designTheme.presetId, store.entitlements())) commitTheme(getPresetTheme("default"));
  syncDesignControls();
  if (!supportDialog) return;
  byId("support-summary").textContent = superFan
    ? t("superFan")
    : [looksPack && t("tierFilm"), cutePack && t("tierCute")].filter(Boolean).join(" + ");
  const owned: Record<ProductId, boolean> = {
    looks_pack: looksPack,
    cute_pack: cutePack,
    mega_super_fan: superFan,
  };
  for (const { id, price } of store.products()) {
    const button = supportDialog.querySelector<HTMLButtonElement>(`[data-buy="${id}"]`)!;
    button.disabled = owned[id];
    button.textContent = owned[id] ? t("owned") : price ? t("buyPrice", { price }) : t("buy");
    button.closest(".offer")!.toggleAttribute("data-owned", owned[id]);
  }
}

function openSupport(focus?: ProductId) {
  if (!supportDialog) return;
  designDialog.close();
  byId("support-message").textContent = "";
  renderEntitlements();
  supportDialog.showModal();
  const target = focus
    ? supportDialog.querySelector<HTMLElement>(`[data-product="${focus}"]`)
    : null;
  target?.scrollIntoView({ block: "nearest" });
  supportDialog.querySelector<HTMLElement>(".close")?.focus({ preventScroll: true });
}

const closeSupport = () => {
  supportDialog?.close();
  if (previewLook) return; // back to the look being tried on
  syncDesignControls();
  designDialog.showModal();
};

/* ---------- try a locked look before buying ---------- */

const previewProduct = (id: DesignTheme["presetId"]): ProductId =>
  ({ looks: PRODUCT_LOOKS, cute: PRODUCT_CUTE, fan: PRODUCT_FAN, free: PRODUCT_LOOKS } as const)[
    LOOK_PRESETS.find((l) => l.id === id)?.tier ?? "free"
  ];

function startPreview(id: Exclude<DesignTheme["presetId"], "custom">) {
  previewLook = id;
  showLook(getPresetTheme(id), true); // a preview shows the look as it comes, font included
  designDialog.close();
  const label = LOOK_PRESETS.find((l) => l.id === id)?.label ?? "";
  byId("preview-name").textContent = label;
  const price = store.products().find((p) => p.id === previewProduct(id))?.price;
  byId("preview-unlock").textContent = price ? t("unlockPrice", { price }) : t("unlock");
  byId("preview-bar").hidden = false;
  document.documentElement.dataset.preview = "on";
  say(t("saidPreviewing", { look: label }));
}

/** Back to the look the user owns. */
function endPreview() {
  if (!previewLook) return;
  previewLook = null;
  byId("preview-bar").hidden = true;
  delete document.documentElement.dataset.preview;
  showLook(designTheme);
}

/** Keeps the previewed look for good (after it was bought). */
function keepPreview() {
  const id = previewLook;
  if (!id || !lookUnlocked(id, store.entitlements())) return false;
  previewLook = null;
  byId("preview-bar").hidden = true;
  delete document.documentElement.dataset.preview;
  commitTheme(getPresetTheme(id));
  return true;
}

byId("preview-exit").addEventListener("click", endPreview);
byId("preview-unlock").addEventListener("click", () => {
  if (previewLook) openSupport(previewProduct(previewLook));
});

async function restorePurchases(statusEl: HTMLElement) {
  statusEl.textContent = t("checking");
  try {
    const count = await store.restore();
    statusEl.textContent = t(count > 0 ? "restored" : "nothingToRestore");
  } catch (error) {
    log(`Restore failed: ${String(error)}`);
    statusEl.textContent = t("storeUnreachable");
  }
  renderEntitlements();
}

store.onChange(renderEntitlements);
if (supportDialog) {
  wireSheet(supportDialog, closeSupport);
  byId("support-open").addEventListener("click", () => openSupport());
  byId("restore-purchases").addEventListener(
    "click",
    () => void restorePurchases(byId("restore-status")),
  );
  byId("support-restore").addEventListener(
    "click",
    () => void restorePurchases(byId("support-message")),
  );
  supportDialog.querySelectorAll<HTMLButtonElement>("[data-buy]").forEach((button) => {
    button.addEventListener("click", async () => {
      const id = button.dataset.buy as ProductId;
      const message = byId("support-message");
      button.disabled = true;
      message.textContent = t("openingStore");
      const outcome = await store.buy(id);
      message.textContent = {
        purchased: t(id === PRODUCT_FAN ? "thanksFan" : "thanksPack"),
        pending: t("purchasePending"),
        cancelled: "",
        failed: t("storeFailed"),
      }[outcome];
      if (outcome === "purchased" && !keepPreview() && id === PRODUCT_FAN)
        commitTheme(getPresetTheme("gold"));
      if (outcome === "purchased") log(`Purchased ${id}`);
      // a happy buyer is the best moment to ask, but only as a button they choose to tap (App Review 5.6.1)
      if (outcome === "purchased" && canRate) byId("support-rate").hidden = false;
      renderEntitlements();
    });
  });
}

/* ---------- rate the app (iOS) ---------- */

async function openReviewPage() {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(APP_STORE_REVIEW_URL);
  } catch (error) {
    log(`Opening the review page failed: ${String(error)}`);
  }
}
if (canRate) {
  byId("rate-app").addEventListener("click", () => void openReviewPage());
  byId("support-rate").addEventListener("click", () => void openReviewPage());
}

// Diagnostics is opened from Settings, so closing it goes back there
const closeDiagnostics = () => {
  debugPanel.close();
  syncDesignControls();
  designDialog.showModal();
};
wireSheet(debugPanel, closeDiagnostics);
byId("debug-open").addEventListener("click", () => {
  designDialog.close();
  renderDebug();
  debugPanel.showModal();
  debugPanel.querySelector<HTMLElement>(".close")?.focus({ preventScroll: true });
});

/* ---------- Android back button ---------- */

// Back closes the top sheet, then the keypad, and only then leaves the app
// (by default it quit straight away, even with Settings open).
if (isTauri && tauriPlatform === "android") {
  void import("@tauri-apps/api/app").then(({ onBackButtonPress, exit }) =>
    onBackButtonPress(() => {
      const sheets: [HTMLDialogElement | null, () => void][] = [
        [debugPanel, closeDiagnostics],
        [currencyPicker, closeCurrencyPicker],
        [supportDialog, closeSupport],
        [designDialog, () => designDialog.close()],
        [tipDialog, () => tipDialog?.close()],
      ];
      const open = sheets.find(([d]) => d?.open);
      if (open) return open[1]();
      if (previewLook) return endPreview();
      const active = document.activeElement;
      if (active === amount || active === result) return (active as HTMLInputElement).blur();
      void exit(0);
    }),
  );
}

/* ---------- diagnostics ---------- */

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    log("Copied report to clipboard");
  } catch {
    lastError = "Clipboard access was denied.";
    log(lastError);
  }
}

function renderDebug() {
  const age = table
    ? `${Math.floor((Date.now() - table.fetchedAt) / 1000)} s`
    : "Not available";
  const rows: [string, string][] = [
    ["Version", __APP_VERSION__],
    ["Shell", isTauri ? `Tauri ${tauriPlatform || "desktop"}` : "Browser"],
    ["Connection", online() ? "Online" : "Offline"],
    ["Provider", table?.provider ?? "Not available"],
    ["Base", fromCode],
    ["Rates", String(table ? Object.keys(table.rates).length : 0)],
    ["Last fetch", table ? new Date(table.fetchedAt).toLocaleString() : "Never"],
    ["Cache age", age],
    ...(isTauri
      ? []
      : ([
          ["Service worker", navigator.serviceWorker?.controller ? "Active" : "Not controlling"],
          [
            "PWA",
            matchMedia("(display-mode: standalone)").matches
              ? "Installed"
              : deferredInstall
                ? "Available"
                : "Browser",
          ],
        ] as [string, string][])),
    ["Request", requestDuration === null ? "Not available" : `${requestDuration} ms`],
    ["Last error", lastError],
  ];
  const node = byId("debug-content");
  if (node)
    node.innerHTML = `<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  const session = byId("session-log");
  if (session) session.textContent = logs.join("\n") || "No session events yet.";
}
byId("debug-refresh").addEventListener("click", () => void loadRates(true));
byId("clear-cache").addEventListener("click", async () => {
  await clearRateCache();
  log("Rate cache cleared");
});
byId("copy-diagnostics").addEventListener(
  "click",
  () => void copyText(`${byId("debug-content").innerText}\n${logs.join("\n")}`),
);

/* ---------- lifecycle ---------- */

window.addEventListener("online", () => {
  log("Connection restored");
  void loadRates(true);
});
window.addEventListener("offline", () => {
  status = "offline";
  log("Browser is offline");
  renderStatus();
});
document.addEventListener("visibilitychange", () => {
  // leaving the app ends a preview: the look isn't theirs until they buy it
  if (document.visibilityState !== "visible") return endPreview();
  applyTextSize(); // the iOS text size may have changed meanwhile
  if (lastFetchFailed || (table && !isFresh(table.fetchedAt))) void loadRates();
  else renderStatus();
});
window.setInterval(() => {
  if (table && status === "fresh" && !isFresh(table.fetchedAt)) status = "stale";
  renderStatus();
  // keep rates current while the app is open and in front
  if (document.visibilityState === "visible" && (lastFetchFailed || (table && !isFresh(table.fetchedAt)))) void loadRates();
}, 60_000);

if (!isTauri) {
  // the service worker's copy of the Coinbase rates used up to 1.1.0
  if ("caches" in window) void caches.delete("coinbase-rates").catch(() => false);
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstall = event as BeforeInstallPromptEvent;
    byId("install-app").hidden = false;
    renderDebug();
  });
  byId("install-app").addEventListener("click", () => void deferredInstall?.prompt());

  const updateSW = registerSW({
    onNeedRefresh() {
      byId("update-toast").hidden = false;
    },
    onOfflineReady() {
      log("App is ready for offline use");
    },
    onRegisterError() {
      lastError = "Offline support could not be started.";
      log(lastError);
    },
  });
  byId("update-app").addEventListener("click", () => void updateSW(true));
}

/* ---------- large text ---------- */

const TEXT_KEY = "deac-currency-large-text";
/** iOS reports the Dynamic Type size through -apple-system-body (17px by default). */
function systemPrefersLargeText() {
  // Android: MainActivity pins WebView text zoom to 100% (pixel grid) and
  // reports the system font scale in the user agent instead.
  const androidScale = /DeacsFontScale\/([\d.]+)/.exec(navigator.userAgent);
  if (androidScale) return Number(androidScale[1]) >= 1.15;
  const probe = document.createElement("span");
  probe.style.cssText = "font: -apple-system-body; position: absolute; visibility: hidden;";
  document.body.append(probe);
  const size = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return Number.isFinite(size) && size >= 20;
}
function applyTextSize() {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(TEXT_KEY);
  } catch {
    /* ignore */
  }
  const large = stored === null ? systemPrefersLargeText() : stored === "on";
  document.documentElement.dataset.text = large ? "large" : "normal";
  byId("large-text").setAttribute("aria-checked", String(large));
  fitInput(amount);
  fitInput(result);
}
byId("large-text").addEventListener("click", () => {
  const next = document.documentElement.dataset.text !== "large";
  try {
    // matching the iOS text size again means "follow iOS" from now on
    if (next === systemPrefersLargeText()) localStorage.removeItem(TEXT_KEY);
    else localStorage.setItem(TEXT_KEY, next ? "on" : "off");
  } catch {
    /* ignore */
  }
  applyTextSize();
});
applyTextSize();

new ResizeObserver(() => {
  fitInput(amount);
  fitInput(result);
}).observe(amount);

log("Application started");
renderPairs();
syncCurrencyTriggers();
paintFields();
renderStatus();
renderDebug();
renderEntitlements();
void store.refresh();
void loadRates();
