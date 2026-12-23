import "server-only";
/**
 * SEC EDGAR adapter (free, official). Lists recent 10-K / 10-Q / 8-K filings
 * with links to the original documents. SEC requires a descriptive
 * User-Agent with contact info (set SEC_USER_AGENT) and allows up to
 * 10 requests/second. https://www.sec.gov/os/accessing-edgar-data
 */
import type { Filing } from "@/lib/types/market";
import { fetchJson } from "./http";
import type { FilingsProvider } from "./types";

const ID = "sec-edgar";

export class SecEdgarProvider implements FilingsProvider {
  readonly id = ID;
  constructor(private readonly userAgent: string) {}

  private async tickerToCik(symbol: string): Promise<string | null> {
    const map = await fetchJson<Record<string, { cik_str: number; ticker: string }>>(ID, "https://www.sec.gov/files/company_tickers.json", {
      revalidateSeconds: 86400,
      headers: { "User-Agent": this.userAgent },
    });
    const hit = Object.values(map).find((x) => x.ticker.toUpperCase() === symbol.toUpperCase());
    return hit ? String(hit.cik_str) : null;
  }

  async getFilings(symbol: string, cik: string | null): Promise<Filing[]> {
    const id = cik ?? (await this.tickerToCik(symbol));
    if (!id) return [];
    const padded = id.replace(/^0+/, "").padStart(10, "0");
    const data = await fetchJson<{
      filings: { recent: { form: string[]; filingDate: string[]; accessionNumber: string[]; primaryDocument: string[]; primaryDocDescription: string[] } };
    }>(ID, `https://data.sec.gov/submissions/CIK${padded}.json`, { revalidateSeconds: 21600, headers: { "User-Agent": this.userAgent } });
    const r = data.filings?.recent;
    if (!r) return [];
    const out: Filing[] = [];
    for (let i = 0; i < r.form.length && out.length < 12; i++) {
      if (!["10-K", "10-Q", "8-K", "20-F", "6-K"].includes(r.form[i])) continue;
      const acc = r.accessionNumber[i].replace(/-/g, "");
      out.push({
        form: r.form[i],
        filedAt: r.filingDate[i],
        url: `https://www.sec.gov/Archives/edgar/data/${Number(padded)}/${acc}/${r.primaryDocument[i]}`,
        description: r.primaryDocDescription[i] || null,
      });
    }
    return out;
  }
}
