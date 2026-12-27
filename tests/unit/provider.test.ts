import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRateProvider,
  keepNewest,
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

  it("still works when the phone's clock is weeks ahead", () => {
    const ahead = Date.parse("2027-02-01T12:00:00Z");
    expect(parseFrankfurter([row("USD", 0.05)], "ZAR", ahead).rates.USD).toBe(
      "0.05",
    );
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
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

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

  it("prefers the backup when the primary has stopped updating", async () => {
    stub(
      () => Response.json(all.map((code) => row(code, 2, "2026-01-05"))),
      backup,
    );
    const table = await createRateProvider().getRates("ZAR");
    expect(table.rates.USD).toBe("3");
    expect(table.dates.USD).toBe(today);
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

  it("doesn't try the backup when cancelled while the primary is loading", async () => {
    const caller = new AbortController();
    const urls = stub(() => {
      caller.abort();
      throw new DOMException("Aborted", "AbortError");
    }, backup);
    await expect(
      createRateProvider().getRates("ZAR", caller.signal),
    ).rejects.toThrow();
    expect(urls).toHaveLength(1);
  });

  it("gives up on a silent primary after 6 seconds and uses the backup", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      url.includes("frankfurter")
        ? new Promise((_resolve, reject) =>
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            ),
          )
        : Promise.resolve(backup()),
    );
    const pending = createRateProvider().getRates("ZAR");
    await vi.advanceTimersByTimeAsync(6000);
    expect((await pending).provider).toBe("Currency-API");
  });

  it("never settles for a week-old copy from the HTTP cache", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      backup(),
    );
    vi.stubGlobal("fetch", fetchMock);
    await createRateProvider().getRates("ZAR");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls)
      expect(init.cache).toBe("no-cache");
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

describe("keeping the newest rates", () => {
  const table = (
    provider: string,
    dates: Record<string, string>,
    rate: string,
  ) => ({
    base: "ZAR",
    provider,
    dates,
    rates: {
      ZAR: "1",
      ...Object.fromEntries(Object.keys(dates).map((c) => [c, rate])),
    },
    fetchedAt: NOW,
  });

  it("keeps a saved rate only when it is newer or missing from the new table", () => {
    const saved = table(
      "Frankfurter",
      {
        USD: "2026-12-26",
        EUR: "2026-12-24",
        GBP: "2026-12-26",
        JPY: "2026-11-01",
      },
      "1.5",
    );
    const loaded = table(
      "Currency-API",
      { USD: "2026-12-24", EUR: "2026-12-26" },
      "2.5",
    );
    const result = keepNewest(saved, loaded);
    expect(result.rates).toEqual({
      ZAR: "1",
      USD: "1.5",
      EUR: "2.5",
      GBP: "1.5",
    });
    expect(result.dates.USD).toBe("2026-12-26");
    expect(result.provider).toBe("Currency-API + Frankfurter");
  });

  it("takes the new table when it is as new, or for another currency", () => {
    const loaded = table("Frankfurter", { USD: DAY }, "2.5");
    expect(keepNewest(null, loaded)).toBe(loaded);
    expect(keepNewest(table("Frankfurter", { USD: DAY }, "1.5"), loaded)).toBe(
      loaded,
    );
    expect(
      keepNewest(
        { ...table("Frankfurter", { USD: "2026-12-28" }, "1.5"), base: "EUR" },
        loaded,
      ),
    ).toBe(loaded);
  });
});

describe("cache freshness", () => {
  it("uses a one hour boundary", () => {
    expect(isFresh(0, 3_599_999)).toBe(true);
    expect(isFresh(0, 3_600_000)).toBe(false);
  });
  it("doesn't trust a fetch time in the future", () => {
    expect(isFresh(1_000, 999)).toBe(false);
  });
});
