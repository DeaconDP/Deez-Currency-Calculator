import Big from "big.js";
import { currencies } from "../data/currencies";
import type { ExchangeRateProvider, RateTable } from "../types";

/**
 * Both sources publish daily reference rates and allow commercial apps:
 * - Frankfurter: free "including in paid products", no key (frankfurter.dev, FAQ).
 * - Currency-API: CC0 dataset (github.com/fawazahmed0/exchange-api), fallback only.
 * Requests carry the currency codes and nothing about the app or the user.
 */
const FRANKFURTER = "https://api.frankfurter.dev/v2/rates";
const CURRENCY_API =
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies";

const TIMEOUT_MS = 6000;
/** Covers long bank holidays; anything older counts as a missing rate. */
const MAX_RATE_AGE_MS = 10 * 24 * 3_600_000;

const invalid = () =>
  new Error("The rate provider returned an invalid response.");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function isCurrentDate(value: unknown, now: number): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && now - time <= MAX_RATE_AGE_MS;
}

function buildTable(
  base: string,
  provider: string,
  rows: { code: string; rate: unknown; date: unknown }[],
  now: number,
  ageFrom = now,
): RateTable {
  const rates: Record<string, string> = {};
  const dates: Record<string, string> = {};
  for (const { code, rate, date } of rows) {
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0)
      continue;
    if (code === base || !isCurrentDate(date, ageFrom)) continue;
    // toFixed: tiny rates (ZAR to BTC) would print as "1.1e-6"
    rates[code] = new Big(rate).toFixed();
    dates[code] = date;
  }
  if (!Object.keys(rates).length)
    throw new Error("No valid rates were returned.");
  rates[base] = "1";
  return { base, rates, dates, fetchedAt: now, provider };
}

export function parseFrankfurter(
  input: unknown,
  base: string,
  now = Date.now(),
): RateTable {
  if (!Array.isArray(input)) throw invalid();
  // Age is judged against the newest row, not the device clock: a phone whose
  // date is set wrong must still get rates.
  const newest = Math.max(
    ...input.map(
      (row) => Date.parse(isRecord(row) ? String(row.date) : "") || 0,
    ),
  );
  const rows = input.filter(
    (row): row is { quote: string; rate: unknown; date: unknown } =>
      isRecord(row) && row.base === base && typeof row.quote === "string",
  );
  return buildTable(
    base,
    "Frankfurter",
    rows.map(({ quote, rate, date }) => ({ code: quote, rate, date })),
    now,
    Math.min(now, newest),
  );
}

export function parseCurrencyApi(
  input: unknown,
  base: string,
  now = Date.now(),
): RateTable {
  const rates = isRecord(input) ? input[base.toLowerCase()] : null;
  if (!isRecord(input) || !isRecord(rates)) throw invalid();
  return buildTable(
    base,
    "Currency-API",
    currencies.map(({ code }) => ({
      code,
      rate: rates[code.toLowerCase()],
      date: input.date,
    })),
    now,
  );
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      // jsDelivr lets clients reuse a file for 7 days: always ask for the current one
      cache: "no-cache",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok)
      throw new Error(`Rate request failed (${response.status}).`);
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted)
      throw new Error("The rate request timed out.");
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

export class FrankfurterProvider implements ExchangeRateProvider {
  async getRates(base: string, signal?: AbortSignal): Promise<RateTable> {
    const quotes = currencies
      .map(({ code }) => code)
      .filter((code) => code !== base)
      .join(",");
    const url = `${FRANKFURTER}?base=${encodeURIComponent(base)}&quotes=${quotes}`;
    return parseFrankfurter(await fetchJson(url, signal), base);
  }
}

export class CurrencyApiProvider implements ExchangeRateProvider {
  async getRates(base: string, signal?: AbortSignal): Promise<RateTable> {
    const url = `${CURRENCY_API}/${encodeURIComponent(base.toLowerCase())}.min.json`;
    return parseCurrencyApi(await fetchJson(url, signal), base);
  }
}

/** Keeps saved rates that are newer than the loaded ones (or missing from them). */
export function keepNewest(
  saved: RateTable | null,
  loaded: RateTable,
): RateTable {
  if (saved?.base !== loaded.base) return loaded;
  const kept = Object.keys(saved.dates).filter((code) =>
    loaded.dates[code]
      ? saved.dates[code] > loaded.dates[code]
      : isCurrentDate(saved.dates[code], loaded.fetchedAt),
  );
  if (!kept.length) return loaded;
  const pick = (from: Record<string, string>) =>
    Object.fromEntries(kept.map((code) => [code, from[code]]));
  const sources = `${loaded.provider} + ${saved.provider}`.split(" + ");
  return {
    ...loaded,
    rates: { ...loaded.rates, ...pick(saved.rates) },
    dates: { ...loaded.dates, ...pick(saved.dates) },
    provider: [...new Set(sources)].join(" + "),
  };
}

/** Uses the backup when the primary fails, is out of date or lacks a currency. */
export class FallbackProvider implements ExchangeRateProvider {
  constructor(
    private primary: ExchangeRateProvider,
    private backup: ExchangeRateProvider,
  ) {}

  async getRates(base: string, signal?: AbortSignal): Promise<RateTable> {
    let table: RateTable | null = null;
    let primaryError: unknown;
    try {
      table = await this.primary.getRates(base, signal);
      const { rates, dates, fetchedAt } = table;
      // a feed that stopped updating still answers: then the backup may be newer
      const current = Object.values(dates).some((date) =>
        isCurrentDate(date, fetchedAt),
      );
      if (current && currencies.every(({ code }) => rates[code])) return table;
    } catch (error) {
      if (signal?.aborted) throw error;
      primaryError = error;
    }
    try {
      const backup = await this.backup.getRates(base, signal);
      return table ? keepNewest(backup, table) : backup;
    } catch (error) {
      if (table && !signal?.aborted) return table;
      throw signal?.aborted ? error : primaryError;
    }
  }
}

export const createRateProvider = (): ExchangeRateProvider =>
  new FallbackProvider(new FrankfurterProvider(), new CurrencyApiProvider());
