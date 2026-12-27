import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRateProvider,
  parseCurrencyApi,
  parseFrankfurter,
} from "../../src/api/rates";
import { currencies } from "../../src/data/currencies";
import { isFresh } from "../../src/storage/storage";

const NOW = Date.parse("2026-12-27T12:00:00Z");
const DAY = "2026-12-27";
const row = (quote: string, rate: unknown, date = DAY, base = "ZAR") => ({
  date,
  base,
  quote,
  rate,
});

describe("Frankfurter responses", () => {
  it("keeps each rate with its own publication day", () => {
    const table = parseFrankfurter(
      [row("USD", 0.056395), row("BTC", 0.0000011495, "2026-12-26")],
      "ZAR",
      NOW,
    );
    expect(table.rates).toEqual({
      ZAR: "1",
      USD: "0.056395",
      BTC: "0.0000011495",
    });
    expect(table.dates).toEqual({ USD: DAY, BTC: "2026-12-26" });
    expect(table.provider).toBe("Frankfurter");
  });

  it("drops bad rows and keeps the good ones", () => {
    const table = parseFrankfurter(
      [
        row("USD", 0.05),
        row("EUR", 0),
        row("GBP", -1),
        row("JPY", "9"),
        row("AUD", 0.08, "2026-12-01"),
        row("CAD", 0.07, "soon"),
        row("CHF", 0.04, DAY, "USD"),
        null,
      ],
      "ZAR",
      NOW,
    );
    expect(Object.keys(table.rates).sort()).toEqual(["USD", "ZAR"]);
  });

  it.each([[null], [{}], [[]], [[row("USD", 0)]], [{ status: 422 }]])(
    "rejects invalid payload %#",
    (payload) => expect(() => parseFrankfurter(payload, "ZAR", NOW)).toThrow(),
  );
});

describe("Currency-API responses", () => {
  it("reads only the app's currencies", () => {
    const table = parseCurrencyApi(
      { date: DAY, zar: { zar: 1, usd: 0.0564, btc: 1.146e-6, doge: 0.5 } },
      "ZAR",
      NOW,
    );
    expect(table.rates).toEqual({
      ZAR: "1",
      USD: "0.0564",
      BTC: "0.000001146",
    });
  });

  it.each([
    [null],
    [{ date: DAY }],
    [{ date: DAY, usd: { zar: 17 } }],
    [{ date: "2026-11-01", zar: { usd: 0.05 } }],
  ])("rejects invalid payload %#", (payload) =>
    expect(() => parseCurrencyApi(payload, "ZAR", NOW)).toThrow(),
  );
});

describe("falling back", () => {
  afterEach(() => vi.unstubAllGlobals());

  const today = new Date().toISOString().slice(0, 10);
  const all = currencies.filter((c) => c.code !== "ZAR").map((c) => c.code);
  const primary = (codes: string[]) => () =>
    Response.json(codes.map((code) => row(code, 2, today)));
  const backup = () =>
    Response.json({
      date: today,
      zar: Object.fromEntries(all.map((code) => [code.toLowerCase(), 3])),
    });
  const fail = (status: number) => () => new Response("", { status });
  const offline = () => {
    throw new TypeError("Failed to fetch");
  };

  function stub(first: () => Response, second: () => Response) {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        return url.includes("frankfurter") ? first() : second();
      }),
    );
    return urls;
  }

  it("uses only the primary when it has every currency", async () => {
    const urls = stub(primary(all), backup);
    const table = await createRateProvider().getRates("ZAR");
    expect(table.provider).toBe("Frankfurter");
    expect(currencies.every((c) => table.rates[c.code])).toBe(true);
    expect(urls).toHaveLength(1);
  });

  it.each([
    ["is down", fail(503)],
    ["is rate limited", fail(429)],
    ["is unreachable", offline],
    ["sends rubbish", () => Response.json({ nope: true })],
  ])("uses the backup when the primary %s", async (_name, first) => {
    stub(first, backup);
    const table = await createRateProvider().getRates("ZAR");
    expect(table.provider).toBe("Currency-API");
    expect(table.rates.BTC).toBe("3");
  });

  it("fills in only the currencies the primary lacks", async () => {
    stub(primary(["USD"]), backup);
    const table = await createRateProvider().getRates("ZAR");
    expect(table.rates.USD).toBe("2");
    expect(table.rates.BTC).toBe("3");
    expect(table.provider).toBe("Frankfurter + Currency-API");
  });

  it("keeps a partial primary table when the backup fails", async () => {
    stub(primary(["USD"]), fail(500));
    const table = await createRateProvider().getRates("ZAR");
    expect(table.rates).toEqual({ ZAR: "1", USD: "2" });
  });

  it("reports the primary's error when both fail", async () => {
    stub(fail(500), fail(404));
    await expect(createRateProvider().getRates("ZAR")).rejects.toThrow("500");
  });

  it("doesn't try the backup after the caller cancels", async () => {
    const urls = stub(primary(all), backup);
    await expect(
      createRateProvider().getRates("ZAR", AbortSignal.abort()),
    ).rejects.toThrow();
    expect(urls).toHaveLength(0);
  });

  it("sends nothing but currency codes", async () => {
    const urls = stub(primary(["USD"]), backup);
    await createRateProvider().getRates("ZAR");
    expect(urls).toEqual([
      `https://api.frankfurter.dev/v2/rates?base=ZAR&quotes=${all.join(",")}`,
      "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/zar.min.json",
    ]);
  });
});

describe("cache freshness", () => {
  it("uses a one hour boundary", () => {
    expect(isFresh(0, 3_599_999)).toBe(true);
    expect(isFresh(0, 3_600_000)).toBe(false);
  });
});
