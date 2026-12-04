import { locale } from "../i18n";
import type { CurrencyDefinition } from "../types";

/**
 * Fiat names in the UI language from Intl.DisplayNames; the English name is
 * the fallback when the engine has no data (it then returns the code itself).
 * Crypto names are brands and stay as they are.
 */
export function localizedCurrencyName(
  code: string,
  englishName: string,
  type: "fiat" | "crypto",
  lang: string = locale,
): string {
  if (type !== "fiat" || lang === "en") return englishName;
  try {
    const name = new Intl.DisplayNames([lang], {
      type: "currency",
      fallback: "code",
    }).of(code);
    return name && name !== code ? name : englishName;
  } catch {
    return englishName;
  }
}

export const currencies: CurrencyDefinition[] = [
  ["ZAR", "South African Rand", "fiat", 2],
  ["USD", "US Dollar", "fiat", 2],
  ["EUR", "Euro", "fiat", 2],
  ["GBP", "British Pound", "fiat", 2],
  ["AUD", "Australian Dollar", "fiat", 2],
  ["CAD", "Canadian Dollar", "fiat", 2],
  ["CHF", "Swiss Franc", "fiat", 2],
  ["CNY", "Chinese Yuan", "fiat", 2],
  ["JPY", "Japanese Yen", "fiat", 0],
  ["INR", "Indian Rupee", "fiat", 2],
  ["NZD", "New Zealand Dollar", "fiat", 2],
  ["BRL", "Brazilian Real", "fiat", 2],
  ["BWP", "Botswana Pula", "fiat", 2],
  ["KES", "Kenyan Shilling", "fiat", 2],
  ["NGN", "Nigerian Naira", "fiat", 2],
  ["AED", "UAE Dirham", "fiat", 2],
  ["BTC", "Bitcoin", "crypto", 8],
  ["ETH", "Ethereum", "crypto", 8],
  ["USDC", "USD Coin", "crypto", 6],
  ["USDT", "Tether", "crypto", 6],
].map(([code, englishName, type, decimals]) => {
  const kind = type as "fiat" | "crypto";
  return {
    code: String(code),
    name: localizedCurrencyName(String(code), String(englishName), kind),
    englishName: String(englishName),
    type: kind,
    decimals: Number(decimals),
  };
});

export const getCurrency = (code: string) =>
  currencies.find((currency) => currency.code === code);
