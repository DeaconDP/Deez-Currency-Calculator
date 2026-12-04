import { en, type MessageKey, type Messages } from "./en";
import de from "./locales/de";
import es419 from "./locales/es-419";
import fr from "./locales/fr";
import hi from "./locales/hi";
import it from "./locales/it";
import ja from "./locales/ja";
import ko from "./locales/ko";
import nl from "./locales/nl";
import ptBR from "./locales/pt-BR";
import zhHans from "./locales/zh-Hans";
import zhHant from "./locales/zh-Hant";

export type { MessageKey, Messages };

/** Every UI language, keyed by its BCP 47 tag (also what <html lang> gets). */
export const MESSAGES = {
  en,
  de,
  "es-419": es419,
  fr,
  it,
  ja,
  ko,
  nl,
  "pt-BR": ptBR,
  "zh-Hans": zhHans,
  "zh-Hant": zhHant,
  hi,
} satisfies Record<string, Messages>;

export type Locale = keyof typeof MESSAGES;
export const LOCALES = Object.keys(MESSAGES) as Locale[];

/** Map one browser language tag to a supported locale, or null. */
export function matchLocale(tag: string): Locale | null {
  let canonical: string;
  try {
    canonical = Intl.getCanonicalLocales(tag.replace(/_/g, "-"))[0] ?? "";
  } catch {
    return null;
  }
  if (!canonical) return null;
  const lower = canonical.toLowerCase();
  const [lang] = lower.split("-");
  if (lang === "zh") {
    // Script first (zh-Hant-HK), then region: Taiwan, Hong Kong and Macau use Traditional.
    if (/-hant\b/.test(lower)) return "zh-Hant";
    if (/-hans\b/.test(lower)) return "zh-Hans";
    return /-(tw|hk|mo)\b/.test(lower) ? "zh-Hant" : "zh-Hans";
  }
  if (lang === "es") return "es-419"; // one Spanish for every region
  if (lang === "pt") return "pt-BR";
  return (LOCALES as string[]).includes(lang) ? (lang as Locale) : null;
}

/** First supported language in the user's preference list, else English. */
export function resolveLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    const match = matchLocale(tag);
    if (match) return match;
  }
  return "en";
}

function preferredTags(): string[] {
  const tags: string[] = [];
  try {
    // ?lang=ja overrides the device language (screenshots, testing)
    const forced = new URLSearchParams(globalThis.location?.search ?? "").get(
      "lang",
    );
    if (forced) tags.push(forced);
  } catch {
    /* no location (tests) */
  }
  const nav = globalThis.navigator;
  if (nav?.languages?.length) tags.push(...nav.languages);
  else if (nav?.language) tags.push(nav.language);
  return tags;
}

export const locale: Locale = resolveLocale(preferredTags());
const messages: Messages = MESSAGES[locale];

/** Translate a key; {name} placeholders are filled from params. Falls back to English. */
export function t(
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = messages[key] ?? en[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  );
}

/** Uppercase with the active locale's rules (e.g. for currency names). */
export const upper = (s: string) => s.toLocaleUpperCase(locale);

/** Tag the page with the active language so fonts, hyphenation and screen readers follow it. */
export function applyDocumentLocale(
  doc: Document | undefined = globalThis.document,
) {
  if (!doc) return;
  doc.documentElement.lang = locale;
}
