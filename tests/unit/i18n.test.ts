import { describe, expect, it } from "vitest";
import { en, type MessageKey } from "../../src/i18n/en";
import { LOCALES, MESSAGES, matchLocale, resolveLocale } from "../../src/i18n";
import { localizedCurrencyName } from "../../src/data/currencies";

const placeholders = (s: string) =>
  [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enKeys = Object.keys(en).sort();

describe("i18n dictionaries", () => {
  it.each(LOCALES)("%s has exactly the English keys", (locale) => {
    expect(Object.keys(MESSAGES[locale]).sort()).toEqual(enKeys);
  });

  it.each(LOCALES)(
    "%s keeps every placeholder and leaves nothing empty",
    (locale) => {
      const messages = MESSAGES[locale];
      for (const key of enKeys as MessageKey[]) {
        expect(messages[key].trim(), `${locale}.${key}`).not.toBe("");
        expect(placeholders(messages[key]), `${locale}.${key}`).toEqual(
          placeholders(en[key]),
        );
      }
    },
  );

  it.each(LOCALES)(
    "%s: the retry suffix ends every retry hint (it is stripped for alerts)",
    (locale) => {
      const m = MESSAGES[locale];
      for (const key of [
        "couldntUpdateRetry",
        "noSavedRatesRetry",
        "oldSavedRatesRetry",
        "showingSavedRetry",
        "noRateForPair",
        "cantReachCoinbase",
      ] as const) {
        expect(m[key].endsWith(m.tapToRetrySuffix), `${locale}.${key}`).toBe(
          true,
        );
      }
    },
  );

  it.each(LOCALES)("%s keeps the brand names", (locale) => {
    const m = MESSAGES[locale];
    expect(m.footData).toMatch(/COINBASE/);
    expect(m.cantReachCoinbase).toMatch(/COINBASE/);
  });
});

describe("locale matching", () => {
  it.each([
    ["de-AT", "de"],
    ["de", "de"],
    ["es-ES", "es-419"],
    ["es-MX", "es-419"],
    ["pt-PT", "pt-BR"],
    ["zh-CN", "zh-Hans"],
    ["zh-Hans-CN", "zh-Hans"],
    ["zh-TW", "zh-Hant"],
    ["zh-HK", "zh-Hant"],
    ["zh-Hant-HK", "zh-Hant"],
    ["ja-JP", "ja"],
    ["hi-IN", "hi"],
    ["en_ZA", "en"],
    ["sv-SE", null],
    ["not a tag!", null],
  ])("%s -> %s", (tag, expected) => {
    expect(matchLocale(tag)).toBe(expected);
  });

  it("takes the first supported language and falls back to English", () => {
    expect(resolveLocale(["sv-SE", "fr-CA", "de"])).toBe("fr");
    expect(resolveLocale(["en-ZA", "de"])).toBe("en");
    expect(resolveLocale(["sv-SE"])).toBe("en");
    expect(resolveLocale([])).toBe("en");
  });
});

describe("currency names", () => {
  it("uses Intl.DisplayNames for fiat in other languages", () => {
    expect(localizedCurrencyName("EUR", "Euro", "fiat", "de")).toBe("Euro");
    expect(localizedCurrencyName("USD", "US Dollar", "fiat", "ja")).toBe(
      "米ドル",
    );
    expect(
      localizedCurrencyName("ZAR", "South African Rand", "fiat", "de"),
    ).toMatch(/Rand/);
  });
  it("keeps English for English and for crypto", () => {
    expect(localizedCurrencyName("USD", "US Dollar", "fiat", "en")).toBe(
      "US Dollar",
    );
    expect(localizedCurrencyName("BTC", "Bitcoin", "crypto", "ja")).toBe(
      "Bitcoin",
    );
  });
  it("falls back to English when the engine has no name", () => {
    expect(localizedCurrencyName("XYZ", "Made Up", "fiat", "de")).toBe(
      "Made Up",
    );
  });
});
