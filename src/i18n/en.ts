/**
 * English source strings. Every locale file must have exactly these keys
 * (enforced by the `Messages` type and tests/unit/i18n.test.ts).
 *
 * - UPPERCASE strings are shown on screen in the pixel font; translations stay
 *   uppercase where the script has case.
 * - Mixed-case strings are spoken (VoiceOver / TalkBack) or tooltips.
 * - {name} placeholders are filled by t(); keep every one in a translation.
 * - Brand names stay untranslated: Deez Currency Calculator, DEEZ, Coinbase,
 *   DEAC.ONLINE, WORLDBUILD.IO, and the look and font names (theme.ts, fonts.ts).
 */
export const en = {
  // currency picker
  groupFiat: "FIAT",
  groupCrypto: "CRYPTO",
  groupAria: "{group} currencies",
  tradePlaces: "TRADE PLACES",
  pickerTypeTitle: "YOU TYPE",
  pickerGetTitle: "YOU GET",
  closeCurrencyList: "Close currency list",
  searchPlaceholder: "SEARCH",
  searchAria: "Search currencies",
  recent: "RECENT",
  noMatch: "NO MATCH",
  optionSwaps: "{code} {name}, selecting swaps the pair",
  recentChip: "Recent: {code} {name}",
  recentChipSwaps: "Recent: {code} {name}, selecting trades places",

  // tips (web and desktop only)
  tipQrAlt: "{asset} donation QR code",
  tipJar: "Tip jar",
  tipJarTitle: "TIP JAR",
  closeTip: "Close tip screen",
  tipLine1: "TIP IF",
  tipLine2: "YOU'RE",
  tipLine3: "COOL",

  // fonts and looks
  fontAutoAria: "Font: automatic, each look's own",
  fontAutoName: "LOOK'S OWN",
  fontAria: "Font: {font}",
  tierFilm: "FILM",
  tierCute: "CUTE",
  tierFan: "FAN",
  lookAria: "{look} look",
  lookLockedAria: "{look} look, locked, {pack}. Tap to preview",

  // extras (in-app purchases)
  packText: "{count} {kind} WITH THEIR OWN FONTS: {looks}.",
  buy: "BUY",
  buyPrice: "BUY {price}",
  owned: "OWNED",
  filmPack: "FILM PACK",
  cutePack: "CUTE PACK",
  megaSuperFan: "MEGA SUPER FAN",
  filmPackName: "Film Pack",
  cutePackName: "Cute Pack",
  megaSuperFanName: "Mega Super Fan",
  filmLooks: "FILM-INSPIRED LOOKS",
  cuteLooks: "CUTE LOOKS",
  fanText:
    "EVERY PACK, EVERY FONT, THE GOLDEN TICKET LOOK ONLY FANS GET, AND A SUPER FAN BADGE. A BIG THANK YOU THAT KEEPS THIS APP GOING.",
  supportIntro:
    "EVERY CONVERSION IS FREE. FOREVER. NO ADS. NO ACCOUNT. THESE ARE EXTRAS.",
  extras: "EXTRAS",
  closeExtras: "Close extras",
  superFan: "SUPER FAN",
  openingStore: "OPENING STORE…",
  thanksFan: "THANK YOU, SUPER FAN! GOLD LOOK ON.",
  thanksPack: "THANK YOU! NEW LOOKS UNLOCKED.",
  purchasePending: "PURCHASE PENDING. IT UNLOCKS WHEN APPROVED.",
  storeFailed: "COULD NOT REACH THE STORE. TRY AGAIN.",
  checking: "CHECKING…",
  restored: "RESTORED",
  nothingToRestore: "NOTHING TO RESTORE",
  storeUnreachable: "COULD NOT REACH THE STORE",

  // converter
  doneAria: "Done, close keypad",
  done: "DONE",
  copy: "COPY",
  copied: "COPIED",
  cantCopy: "CAN'T COPY",
  copyAria: "Copy {value} {name}",
  saidCopied: "Copied {value} {name}",
  saidCantCopy: "Couldn't copy",
  converterTitle: "Currency calculator",
  flipAria: "Flip direction",
  flipTitle: "Flip direction: type the other amount",
  flipToAria: "Flip: type in {name} instead",
  flipToTitle: "Type in {code} instead",
  youType: "YOU TYPE",
  youGet: "YOU GET",
  typeIn: "TYPE IN {code}",
  youTypeAria: "You type, in {name}",
  youGetAria: "You get, in {name}. Edit to convert the other way",
  topCurrencyAria: "Top currency: {currency}. Change",
  bottomCurrencyAria: "Bottom currency: {currency}. Change",
  sats: "= {sats} SATS",
  saidResult: "{typed} {typedName} is {got} {gotName}",
  maxLength: "MAX LENGTH",
  numbersOnly: "NUMBERS ONLY",
  saidMaxLength: "Maximum length reached",
  saidNumbersOnly: "Numbers only",
  noRate: "NO RATE",
  noData: "NO DATA",
  offline: "OFFLINE",
  recentPairs: "RECENT PAIRS",
  pairAria: "{from} to {to}",
  saidNowTyping: "Now typing {name}",

  // status line
  loading: "LOADING",
  fetchingRates: "FETCHING RATES",
  updating: "UPDATING",
  fetchingLatest: "FETCHING LATEST RATES",
  live: "LIVE",
  couldntUpdateRetry: "COULDN'T UPDATE · TAP TO RETRY",
  saved: "SAVED",
  oldRatesCouldntUpdate: "OLD RATES · COULDN'T UPDATE",
  oldRatesTapToUpdate: "OLD RATES · TAP TO UPDATE",
  tapToUpdate: "TAP TO UPDATE",
  noSavedRatesRetry: "NO SAVED RATES · TAP TO RETRY",
  oldSavedRatesRetry: "OLD SAVED RATES · TAP TO RETRY",
  showingSavedRetry: "SHOWING SAVED RATES · TAP TO RETRY",
  noRates: "NO RATES",
  noRateForPair: "NO RATE FOR {from} → {to} · TAP TO RETRY",
  cantReachCoinbase: "CAN'T REACH COINBASE · TAP TO RETRY",
  tapToRetrySuffix: " · TAP TO RETRY",
  updatedWhen: "UPDATED {when}",
  updatedWhenAria: "updated {when}",
  refreshRatesAria: "Refresh rates",
  rateSats: "1 {code} = {sats} SATS",
  saidRatesUpdated: "Rates updated, {when}",
  saidCouldntUpdate: "Couldn't update rates",

  // header and footer
  wordmarkSub: "CURRENCY CALC",
  settingsAria: "Settings",
  storeShellBanner:
    "Store shell preview — tip donations hidden (App Store 3.1.1)",
  footRate: "REAL MARKET RATE",
  footCard: "YOUR CARD MAY CHARGE MORE",
  footData: "DATA: COINBASE",
  footMadeBy: "MADE BY",

  // settings
  settings: "SETTINGS",
  closeSettings: "Close settings",
  look: "LOOK",
  font: "FONT",
  support: "SUPPORT",
  extrasSupport: "EXTRAS & SUPPORT",
  restorePurchases: "RESTORE PURCHASES",
  rateApp: "RATE THE APP",
  text: "TEXT",
  largeText: "LARGE TEXT",
  on: "ON",
  off: "OFF",
  rates: "RATES",
  refreshNow: "REFRESH NOW",
  source: "SOURCE",
  about: "ABOUT",
  version: "VERSION",
  madeBy: "MADE BY",
  diagnostics: "DIAGNOSTICS",
  closeDiagnostics: "Close diagnostics",
  sessionLog: "SESSION LOG",
  refreshRates: "REFRESH RATES",
  clearCache: "CLEAR CACHE",
  copyReport: "COPY REPORT",
  installApp: "INSTALL APP",

  // try a locked look
  preview: "PREVIEW",
  unlock: "UNLOCK",
  unlockPrice: "UNLOCK {price}",
  back: "BACK",
  previewExitAria: "End preview and go back to your look",
  saidPreviewing: "Previewing the {look} look. Unlock to keep it, or go back.",

  // PWA update
  newVersionReady: "NEW VERSION READY",
  update: "UPDATE",
} as const;

export type MessageKey = keyof typeof en;
export type Messages = { readonly [K in MessageKey]: string };
