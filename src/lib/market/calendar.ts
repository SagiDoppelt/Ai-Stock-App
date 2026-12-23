/**
 * US equity market calendar (NYSE / Nasdaq), in America/New_York time.
 *
 * Holidays and early closes come from the official NYSE Group calendar
 * announcement for 2026–2028 (plus 2025 for history). Extend the tables
 * when NYSE publishes later years; dates outside the table fall back to
 * "weekday = trading day" and are flagged as unverified.
 * Source: https://www.nyse.com/trade/hours-calendars
 */

export const MARKET_TZ = "America/New_York";

export const NYSE_HOLIDAYS: Record<string, string> = {
  // 2025
  "2025-01-01": "ראש השנה האזרחית",
  "2025-01-09": "יום אבל לאומי (הנשיא קרטר)",
  "2025-01-20": "יום מרטין לותר קינג",
  "2025-02-17": "יום הנשיאים",
  "2025-04-18": "יום שישי הטוב",
  "2025-05-26": "יום הזיכרון האמריקאי",
  "2025-06-19": "ג׳ונטינת׳",
  "2025-07-04": "יום העצמאות האמריקאי",
  "2025-09-01": "יום העבודה",
  "2025-11-27": "חג ההודיה",
  "2025-12-25": "חג המולד",
  // 2026
  "2026-01-01": "ראש השנה האזרחית",
  "2026-01-19": "יום מרטין לותר קינג",
  "2026-02-16": "יום הנשיאים",
  "2026-04-03": "יום שישי הטוב",
  "2026-05-25": "יום הזיכרון האמריקאי",
  "2026-06-19": "ג׳ונטינת׳",
  "2026-07-03": "יום העצמאות האמריקאי (מועבר)",
  "2026-09-07": "יום העבודה",
  "2026-11-26": "חג ההודיה",
  "2026-12-25": "חג המולד",
  // 2027
  "2027-01-01": "ראש השנה האזרחית",
  "2027-01-18": "יום מרטין לותר קינג",
  "2027-02-15": "יום הנשיאים",
  "2027-03-26": "יום שישי הטוב",
  "2027-05-31": "יום הזיכרון האמריקאי",
  "2027-06-18": "ג׳ונטינת׳ (מועבר)",
  "2027-07-05": "יום העצמאות האמריקאי (מועבר)",
  "2027-09-06": "יום העבודה",
  "2027-11-25": "חג ההודיה",
  "2027-12-24": "חג המולד (מועבר)",
  // 2028
  "2028-01-17": "יום מרטין לותר קינג",
  "2028-02-21": "יום הנשיאים",
  "2028-04-14": "יום שישי הטוב",
  "2028-05-29": "יום הזיכרון האמריקאי",
  "2028-06-19": "ג׳ונטינת׳",
  "2028-07-04": "יום העצמאות האמריקאי",
  "2028-09-04": "יום העבודה",
  "2028-11-23": "חג ההודיה",
  "2028-12-25": "חג המולד",
};

/** Early close days: regular session ends 1:00 p.m. ET. */
export const NYSE_EARLY_CLOSES: Record<string, string> = {
  "2025-07-03": "ערב יום העצמאות האמריקאי",
  "2025-11-28": "יום אחרי חג ההודיה",
  "2025-12-24": "ערב חג המולד",
  "2026-11-27": "יום אחרי חג ההודיה",
  "2026-12-24": "ערב חג המולד",
  "2027-11-26": "יום אחרי חג ההודיה",
  "2028-07-03": "ערב יום העצמאות האמריקאי",
  "2028-11-24": "יום אחרי חג ההודיה",
};

const CALENDAR_YEARS = new Set([2025, 2026, 2027, 2028]);

export type SessionPhase = "closed" | "pre_market" | "regular" | "after_hours";

export interface NyParts {
  date: string; // YYYY-MM-DD in New York
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
}

/** Wall-clock parts of `instant` in New York, DST-aware via Intl. */
export function nyParts(instant: Date): NyParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: MARKET_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(fmt.formatToParts(instant).map((x) => [x.type, x.value]));
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour),
    minute: Number(p.minute),
    weekday: weekdays.indexOf(p.weekday),
  };
}

export interface TradingDayInfo {
  date: string;
  isTradingDay: boolean;
  holiday: string | null;
  earlyClose: string | null;
  /** Regular session close in minutes after midnight ET. */
  closeMinutes: number;
  calendarVerified: boolean;
}

function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function tradingDayInfo(date: string): TradingDayInfo {
  const wd = weekdayOf(date);
  const holiday = NYSE_HOLIDAYS[date] ?? null;
  const earlyClose = NYSE_EARLY_CLOSES[date] ?? null;
  const isWeekend = wd === 0 || wd === 6;
  return {
    date,
    isTradingDay: !isWeekend && !holiday,
    holiday,
    earlyClose,
    closeMinutes: earlyClose ? 13 * 60 : 16 * 60,
    calendarVerified: CALENDAR_YEARS.has(Number(date.slice(0, 4))),
  };
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function nextTradingDay(date: string): string {
  let d = addDays(date, 1);
  for (let i = 0; i < 15 && !tradingDayInfo(d).isTradingDay; i++) d = addDays(d, 1);
  return d;
}

export function previousTradingDay(date: string): string {
  let d = addDays(date, -1);
  for (let i = 0; i < 15 && !tradingDayInfo(d).isTradingDay; i++) d = addDays(d, -1);
  return d;
}

export interface MarketStatus {
  phase: SessionPhase;
  nyDate: string;
  nyTime: string;
  day: TradingDayInfo;
  label: string;
}

/** Pre-market 4:00–9:30, regular 9:30–16:00 (13:00 on early-close days), after-hours until 20:00 (17:00 on early-close days). */
export function marketStatus(instant: Date): MarketStatus {
  const p = nyParts(instant);
  const day = tradingDayInfo(p.date);
  const mins = p.hour * 60 + p.minute;
  let phase: SessionPhase = "closed";
  if (day.isTradingDay) {
    const afterEnd = day.earlyClose ? 17 * 60 : 20 * 60;
    if (mins >= 4 * 60 && mins < 9 * 60 + 30) phase = "pre_market";
    else if (mins >= 9 * 60 + 30 && mins < day.closeMinutes) phase = "regular";
    else if (mins >= day.closeMinutes && mins < afterEnd) phase = "after_hours";
  }
  const labels: Record<SessionPhase, string> = {
    closed: day.holiday ? `סגור (${day.holiday})` : "השוק סגור",
    pre_market: "טרום מסחר",
    regular: day.earlyClose ? "השוק פתוח (סגירה מוקדמת ב-13:00 ניו יורק)" : "השוק פתוח",
    after_hours: "מסחר מאוחר",
  };
  return {
    phase,
    nyDate: p.date,
    nyTime: `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`,
    day,
    label: labels[phase],
  };
}

export type ReportKind = "pre_market" | "post_market";

/**
 * Whether a scheduled job firing at `instant` should produce a report.
 * Cron runs in UTC, so the scheduler fires at both DST-possible UTC times
 * and this function decides, in ET, whether this firing is the right one:
 *  - pre-market report: trading day, between 08:00 and 09:29 ET
 *  - post-market report: trading day, from 30 minutes after the close until 19:59 ET
 */
export function shouldGenerateReport(kind: ReportKind, instant: Date): { ok: boolean; reason: string; nyDate: string } {
  const p = nyParts(instant);
  const day = tradingDayInfo(p.date);
  if (!day.isTradingDay) return { ok: false, reason: day.holiday ? `חג: ${day.holiday}` : "סוף שבוע", nyDate: p.date };
  const mins = p.hour * 60 + p.minute;
  if (kind === "pre_market") {
    const ok = mins >= 8 * 60 && mins < 9 * 60 + 30;
    return { ok, reason: ok ? "חלון טרום פתיחה" : "מחוץ לחלון 08:00–09:30 (ניו יורק)", nyDate: p.date };
  }
  const ok = mins >= day.closeMinutes + 30 && mins < 20 * 60;
  return { ok, reason: ok ? "חלון אחרי סגירה" : "מחוץ לחלון שאחרי הסגירה", nyDate: p.date };
}
