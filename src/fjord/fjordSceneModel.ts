import { bandFor, bandsFrom, DEFAULT_PRICE_BANDS, DEFAULT_USAGE_BANDS } from "../data/api-types";
import type {
  Bands,
  ElectricityUsageResponse,
  EnergyPricePoint,
  EnergyPricesResponse,
  FamilyMemberSetting,
  SettingsResponse,
  WeatherResponse,
} from "../data/api-types";
import { heatPumpState } from "../MelCloudPage";
import type { MelCloudDevice } from "../MelCloudPage";

export type FjordSeason = "spring" | "summer" | "autumn" | "winter_dry" | "winter";
export type WaveMode = "calm" | "breeze" | "fresh" | "gale";
export type DanishHoliday = "jul" | "santa_chimney" | "nytaar" | "sankthans" | "paaske" | "fastelavn" | "birthday";
export type VignetteKind =
  | "firewood_run"
  | "bin_duty"
  | "fjord_stroll"
  | "snowman_play"
  | "birthday_flag"
  | "snowball_ambush"
  | "hat_chase"
  | "fjord_fishing"
  | "free_power_jig"
  | "stargazing"
  | "kite_flying"
  | "paper_boat"
  | "eave_ladder";
export type PriceBand = "low" | "medium" | "high";
export type PrecipKind = "none" | "snow" | "rain";
export type SkyCondition = "clear" | "partly" | "overcast" | "storm";
export type HeatComfort = "working" | "cozy" | "cool" | "offline";
export type TruckStage = "away" | "day_before" | "pickup_morning";

export type HourlyPriceSlot = {
  hourLabel: string;
  dkkPerKwh: number | null;
  band: PriceBand;
};

export type HistoricWindmill = {
  dateLabel: string;
  kwh: number | null;
  band: PriceBand;
  rpm: number;
};

export type WasteScheduleState = {
  stage: TruckStage;
  fractionsLabel: string;
  whenLabel: string;
  badgeColors: string[];
};

export type FjordSceneState = {
  sourceMode: "live" | "sandbox";
  season: FjordSeason;
  dayHourFloat: number;
  clockTime: string;
  clockDate: string;
  outdoorTempLabel: string;
  outdoorTempC: number | null;
  currentPrice: HourlyPriceSlot;
  next7Hours: HourlyPriceSlot[];
  frontWindmill: HistoricWindmill;
  rearWindmill: HistoricWindmill;
  foregroundWeather: {
    sky: SkyCondition;
    precip: PrecipKind;
    windMs: number;
    summaryLabel: string;
  };
  horizonWeather: {
    sky: SkyCondition;
    precip: PrecipKind;
    windMs: number;
    summaryLabel: string;
  };
  cottage: {
    comfort: HeatComfort;
    chimneyActive: boolean;
    roomTempLabel: string;
    tankTempLabel: string;
    statusLabel: string;
  };
  waste: WasteScheduleState;
  family: FamilyMemberSetting[];
  holidays: DanishHoliday[];
  birthdayNames: string[];
};

export type CalendarEventsPayload = {
  events: Array<{ id: string; title: string; start: string; allDay: boolean; sourceName?: string }>;
};

export const DEFAULT_SCENE_FAMILY: FamilyMemberSetting[] = [
  { role: "adult1", name: "Voksen 1", birthdayDdMm: "", coatColor: "#b45309" },
  { role: "adult2", name: "Voksen 2", birthdayDdMm: "", coatColor: "#1d4ed8" },
  { role: "child", name: "Barn", birthdayDdMm: "", coatColor: "#dc2626" },
];

export const VIGNETTE_LABELS_DA: Record<VignetteKind, string> = {
  snowball_ambush: "Sneboldkamp bag snemanden",
  hat_chase: "Kuling-hatten flyver!",
  fjord_fishing: "Fisketur (fisk, støvle & måge)",
  free_power_jig: "Gratis-strøm sejrsdans!",
  stargazing: "Stjernekikkert & stjerneskud",
  kite_flying: "Drageflyvning i fjordbrisen",
  paper_boat: "Papirbåd i regnvejret",
  eave_ladder: "Stige ved tagrenden",
  firewood_run: "Henter brænde i skuret",
  bin_duty: "Triller skraldespand til lågen",
  fjord_stroll: "Familie-kig mod fyrtårnet",
  snowman_play: "Bygger snemand i forhaven",
  birthday_flag: "Fødselsdags-flag ved lågen!",
};

/** Anonymous Gregorian Computus for Easter Sunday (year -> UTC timestamp of Easter Sunday). */
function easterSundayUtc(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

function detectHolidaysAndBirthdays(
  now: Date,
  family: FamilyMemberSetting[],
  calendar: CalendarEventsPayload | null,
): { holidays: DanishHoliday[]; birthdayNames: string[] } {
  const p = copenhagenParts(now);
  const year = Number(p.year);
  const month = Number(p.month);
  const day = Number(p.day);
  const ddMm = `${p.day}-${p.month}`;
  const todayUtc = Date.UTC(year, month - 1, day);

  const holidays: DanishHoliday[] = [];
  if (month === 12 && day >= 1 && day <= 26) holidays.push("jul");
  if (month === 12 && day >= 23 && day <= 26) holidays.push("santa_chimney");
  if ((month === 12 && day === 31) || (month === 1 && day === 1 && Number(p.hour) < 5)) holidays.push("nytaar");
  if (month === 6 && day === 23) holidays.push("sankthans");

  // Easter window: Maundy Thursday (-3d) through Easter Monday (+1d); Fastelavn: 49 days before Easter (+/- 1d)
  const easterUtc = easterSundayUtc(year);
  const diffFromEaster = Math.round((todayUtc - easterUtc) / 86_400_000);
  if (diffFromEaster >= -3 && diffFromEaster <= 1) holidays.push("paaske");
  if (diffFromEaster >= -50 && diffFromEaster <= -48) holidays.push("fastelavn");

  const birthdayNames: string[] = [];
  for (const member of family) {
    if (member.birthdayDdMm && member.birthdayDdMm === ddMm) {
      birthdayNames.push(member.name);
    }
  }

  for (const ev of calendar?.events ?? []) {
    const ep = copenhagenParts(new Date(ev.start));
    if (Number(ep.year) !== year || Number(ep.month) !== month || Number(ep.day) !== day) continue;
    const titleNorm = normalizeDa(ev.title);
    const srcNorm = normalizeDa(ev.sourceName ?? "");
    const isBday =
      titleNorm.includes("fodselsdag") ||
      titleNorm.includes("fødselsdag") ||
      titleNorm.includes("birthday") ||
      ev.title.includes("🎂") ||
      ev.title.includes("🇩🇰") ||
      srcNorm.includes("fodselsdag") ||
      srcNorm.includes("fødselsdag") ||
      srcNorm.includes("birthday");
    if (isBday) {
      const cleaned = ev.title
        .replace(/fødselsdag|fodselsdag|birthday|🎂|🇩🇰|'s|s\s+fødselsdag/gi, "")
        .replace(/[-–:()]/g, " ")
        .trim();
      const label = cleaned || ev.title.trim();
      if (label && !birthdayNames.some((n) => normalizeDa(n) === normalizeDa(label))) {
        birthdayNames.push(label);
      }
    }
  }

  if (birthdayNames.length > 0) holidays.push("birthday");
  return { holidays, birthdayNames };
}

const TZ = "Europe/Copenhagen";

function copenhagenParts(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

function hasSnowInWeatherReport(weather: WeatherResponse | null): boolean {
  const wf = weather?.data;
  if (!wf) return false;
  const isSnowSymbol = (sym: string | null | undefined, tempC: number) => {
    const s = (sym ?? "").toLowerCase();
    if (s.includes("snow") || s.includes("sleet")) return true;
    if ((s.includes("rain") || s.includes("drizzle")) && tempC <= -0.5) return true;
    return false;
  };
  if (isSnowSymbol(wf.current.symbol, wf.current.temperature)) return true;
  // Check the upcoming 6 hours in MET Norway report
  for (const h of (wf.hourly ?? []).slice(0, 6)) {
    if (isSnowSymbol(h.symbol, h.temperature)) return true;
  }
  return false;
}

function resolveSeasonPlate(month1To12: number, dayOfMonth: number, weather: WeatherResponse | null): FjordSeason {
  if (month1To12 >= 3 && month1To12 <= 5) return "spring";
  if (month1To12 >= 6 && month1To12 <= 8) return "summer";
  if (month1To12 >= 9 && month1To12 <= 11) return "autumn";
  // Guaranteed White Christmas on Juleaftensdag (December 24th)!
  if (month1To12 === 12 && dayOfMonth === 24) return "winter";
  // Otherwise only show snow on the ground/roof when snow is actually in the weather report!
  return hasSnowInWeatherReport(weather) ? "winter" : "winter_dry";
}

export const SEASON_LABELS_DA: Record<FjordSeason, string> = {
  spring: "Forår",
  summer: "Sommer",
  autumn: "Efterår",
  winter_dry: "Vinter",
  winter: "Vinter · Sne",
};

export const WAVE_MODE_LABELS_DA: Record<WaveMode, string> = {
  calm: "Blikstille",
  breeze: "Brise",
  fresh: "Frisk vind",
  gale: "Kuling",
};

export function waveModeForWind(windMs: number): WaveMode {
  if (windMs < 2.6) return "calm";
  if (windMs < 6.2) return "breeze";
  if (windMs < 10.0) return "fresh";
  return "gale";
}

function hourBucketKey(date: Date): string {
  const p = copenhagenParts(date);
  return `${p.year}-${p.month}-${p.day}-${p.hour}`;
}

function formatKr(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(2).replace(".", ",")} kr/kWh`;
}

export function describeSlot(slot: HourlyPriceSlot): string {
  return `${slot.hourLabel} · ${formatKr(slot.dkkPerKwh)}`;
}

function pointPrice(point: EnergyPricePoint): number {
  return point.totalDkkPerKwh ?? point.approxDkkPerKwh;
}

function classifySymbol(symbol: string | null | undefined, tempC: number): { sky: SkyCondition; precip: PrecipKind } {
  const s = (symbol ?? "").toLowerCase();
  if (s.includes("thunder")) return { sky: "storm", precip: tempC <= 0.5 ? "snow" : "rain" };
  if (s.includes("snow") || s.includes("sleet")) return { sky: "overcast", precip: "snow" };
  if (s.includes("rain") || s.includes("drizzle")) {
    return { sky: s.includes("heavy") ? "storm" : "overcast", precip: tempC <= -0.5 ? "snow" : "rain" };
  }
  if (s.includes("fog") || s.includes("cloudy")) {
    return { sky: s.includes("partly") ? "partly" : "overcast", precip: "none" };
  }
  if (s.includes("fair")) return { sky: "partly", precip: "none" };
  return { sky: "clear", precip: "none" };
}

function severityScore(item: { sky: SkyCondition; precip: PrecipKind }): number {
  let score = 0;
  if (item.sky === "partly") score += 1;
  if (item.sky === "overcast") score += 2;
  if (item.sky === "storm") score += 4;
  if (item.precip === "snow" || item.precip === "rain") score += 3;
  return score;
}

function danishWeatherSummary(sky: SkyCondition, precip: PrecipKind, windMs: number): string {
  const wind = `${windMs.toFixed(1).replace(".", ",")} m/s`;
  if (precip === "snow") return `Snefald · ${wind}`;
  if (precip === "rain") return sky === "storm" ? `Kraftig regn · ${wind}` : `Regnbyger · ${wind}`;
  if (sky === "overcast") return `Overskyet · ${wind}`;
  if (sky === "partly") return `Let skyet · ${wind}`;
  return `Klart fjordvejr · ${wind}`;
}

function usageToRpm(kwh: number | null, bands: Bands): number {
  if (kwh === null || !Number.isFinite(kwh)) return 3.2;
  const ratio = Math.max(0.15, Math.min(1.6, kwh / Math.max(1, bands.high)));
  return Number((2.2 + ratio * 9.5).toFixed(2));
}

function normalizeDa(value: string): string {
  return value
    .toLocaleLowerCase("da-DK")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9æøå]+/g, " ")
    .trim();
}

function deriveWasteState(calendar: CalendarEventsPayload | null, now: Date): WasteScheduleState {
  const events = calendar?.events ?? [];
  const nowParts = copenhagenParts(now);
  const todayUtc = Date.UTC(Number(nowParts.year), Number(nowParts.month) - 1, Number(nowParts.day));
  const currentHour = Number(nowParts.hour);

  const types = [
    { label: "Rest/Mad", color: "#22c55e", keys: ["rest", "madaffald", "mad affald"] },
    { label: "Plast", color: "#a855f7", keys: ["plast"] },
    { label: "Papir/Pap", color: "#38bdf8", keys: ["papir", "pap"] },
  ];

  let nearestDays: number | null = null;
  const matchedLabels: string[] = [];
  const matchedColors: string[] = [];

  for (const event of events) {
    const p = copenhagenParts(new Date(event.start));
    const eventUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
    const diffDays = Math.round((eventUtc - todayUtc) / 86_400_000);
    if (diffDays < 0 || diffDays > 30) continue;

    const norm = normalizeDa(event.title);
    const hit = types.filter((t) => t.keys.some((k) => norm.includes(k)));
    if (!hit.length) continue;

    if (nearestDays === null || diffDays < nearestDays) {
      nearestDays = diffDays;
      matchedLabels.length = 0;
      matchedColors.length = 0;
    }
    if (diffDays === nearestDays) {
      for (const h of hit) {
        if (!matchedLabels.includes(h.label)) {
          matchedLabels.push(h.label);
          matchedColors.push(h.color);
        }
      }
    }
  }

  if (nearestDays === null) {
    return {
      stage: "away",
      fractionsLabel: "Ingen planlagt tømning",
      whenLabel: "Vejen er fri",
      badgeColors: ["#22c55e"],
    };
  }

  const fractions = matchedLabels.join(" + ");
  if (nearestDays === 0 && currentHour < 13) {
    return {
      stage: "pickup_morning",
      fractionsLabel: fractions,
      whenLabel: "Tømmes i dag!",
      badgeColors: matchedColors,
    };
  }
  if (nearestDays === 1 && currentHour >= 14) {
    return {
      stage: "day_before",
      fractionsLabel: fractions,
      whenLabel: "I morgen · sæt spanden ud",
      badgeColors: matchedColors,
    };
  }
  return {
    stage: "away",
    fractionsLabel: fractions,
    whenLabel: nearestDays === 0 ? "Tømt tidligere i dag" : nearestDays === 1 ? "I morgen (ankommer kl. 14)" : `Om ${nearestDays} dage`,
    badgeColors: matchedColors,
  };
}

export function deriveLiveFjordSceneState(input: {
  now: Date;
  prices: EnergyPricesResponse | null;
  usage: ElectricityUsageResponse | null;
  weather: WeatherResponse | null;
  melcloud: { devices: MelCloudDevice[] } | null;
  calendar: CalendarEventsPayload | null;
  settings: SettingsResponse | null;
}): FjordSceneState {
  const { now, prices, usage, weather, melcloud, calendar, settings } = input;
  const priceBands = bandsFrom(
    settings?.settings.energyLowPriceDkk,
    settings?.settings.energyHighPriceDkk,
    DEFAULT_PRICE_BANDS,
  );
  const usageBands = bandsFrom(
    settings?.settings.energyUsageLowKwh,
    settings?.settings.energyUsageHighKwh,
    DEFAULT_USAGE_BANDS,
  );

  const cpNow = copenhagenParts(now);
  const nowMonth = Number(cpNow.month);
  const nowDay = Number(cpNow.day);
  const dayHourFloat = Number(cpNow.hour) + Number(cpNow.minute) / 60;
  const autoSeason = resolveSeasonPlate(nowMonth, nowDay, weather);
  const family = settings?.settings.familyMembers?.length
    ? settings.settings.familyMembers
    : DEFAULT_SCENE_FAMILY;
  const { holidays, birthdayNames } = detectHolidaysAndBirthdays(now, family, calendar);

  const clockTime = new Intl.DateTimeFormat("da-DK", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);
  const clockDate = new Intl.DateTimeFormat("da-DK", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(now);

  // Group 15-min energy price intervals into hourly averages for current hour + next 7 hours
  const byHour = new Map<string, number[]>();
  for (const pt of prices?.data.intervals ?? []) {
    const key = hourBucketKey(new Date(pt.timeUtc));
    const list = byHour.get(key) ?? [];
    list.push(pointPrice(pt));
    byHour.set(key, list);
  }

  const slots: HourlyPriceSlot[] = [];
  for (let offset = 0; offset <= 7; offset += 1) {
    const target = new Date(now.getTime() + offset * 3_600_000);
    const key = hourBucketKey(target);
    const vals = byHour.get(key);
    const avg = vals && vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const hourStr = new Intl.DateTimeFormat("da-DK", { timeZone: TZ, hour: "2-digit" }).format(target);
    slots.push({
      hourLabel: offset === 0 ? `Nu (${hourStr}:00)` : `kl. ${hourStr}`,
      dkkPerKwh: avg,
      band: avg === null ? "low" : bandFor(avg, priceBands),
    });
  }

  // Historic 2-day usage on the 2 headland windmills
  const validDays = (usage?.data.days ?? []).filter((d) => Number.isFinite(d.kwh) && d.kwh >= 0);
  const latestDay = validDays.length >= 1 ? validDays[validDays.length - 1] : null;
  const prevDay = validDays.length >= 2 ? validDays[validDays.length - 2] : null;

  const formatDay = (iso: string) =>
    new Intl.DateTimeFormat("da-DK", { weekday: "short", day: "numeric", month: "short" }).format(
      new Date(`${iso}T12:00:00`),
    );

  const frontWindmill: HistoricWindmill = {
    dateLabel: latestDay ? formatDay(latestDay.date) : "Seneste døgn",
    kwh: latestDay?.kwh ?? null,
    band: latestDay ? bandFor(latestDay.kwh, usageBands) : "low",
    rpm: usageToRpm(latestDay?.kwh ?? null, usageBands),
  };
  const rearWindmill: HistoricWindmill = {
    dateLabel: prevDay ? formatDay(prevDay.date) : "Forrige døgn",
    kwh: prevDay?.kwh ?? null,
    band: prevDay ? bandFor(prevDay.kwh, usageBands) : "low",
    rpm: usageToRpm(prevDay?.kwh ?? null, usageBands),
  };

  // Split-horizon weather: Foreground = current + hours 0..2; Horizon behind lighthouse = hours +3..+6
  const wf = weather?.data ?? null;
  const hourly = wf?.hourly ?? [];
  const nearHours = hourly.slice(0, 3);
  const farHours = hourly.slice(3, 7);

  const baseTemp = wf?.current.temperature ?? 0;
  const nearClassified = [
    classifySymbol(wf?.current.symbol, baseTemp),
    ...nearHours.map((h) => classifySymbol(h.symbol, h.temperature)),
  ].sort((a, b) => severityScore(b) - severityScore(a))[0] ?? { sky: "partly", precip: "none" };

  const farClassified = (farHours.length
    ? farHours.map((h) => classifySymbol(h.symbol, h.temperature))
    : [nearClassified]
  ).sort((a, b) => severityScore(b) - severityScore(a))[0];

  const nearWind = wf?.current.windSpeed ?? nearHours[0]?.windSpeed ?? 3.5;
  const farWind = farHours.length
    ? Math.max(...farHours.map((h) => h.windSpeed ?? nearWind))
    : nearWind;

  // MELCloud heat pump + outdoor temp plaque
  const hp = melcloud?.devices?.[0] ?? null;
  const outdoorTempC = hp?.outdoorTemperature ?? wf?.current.temperature ?? null;
  const outdoorTempLabel =
    outdoorTempC === null ? "—°C" : `${outdoorTempC.toFixed(1).replace(".", ",")}°C`;

  const roomTemp = hp?.roomTemperatureZone1 ?? hp?.roomTemperature ?? null;
  const targetTemp = hp?.setTemperatureZone1 ?? hp?.setTemperature ?? 21;
  const hpStatus = hp ? heatPumpState(hp) : "Ukendt";
  let comfort: HeatComfort = "cozy";
  if (!hp || hp.offline || hp.power === false) comfort = "offline";
  else if (roomTemp !== null && roomTemp < (targetTemp ?? 21) - 1.2) comfort = "cool";
  else if (hpStatus === "Arbejder") comfort = "working";

  const chimneyActive = Boolean(
    hp && !hp.offline && hp.power !== false && (hpStatus === "Arbejder" || hp.forcedHotWaterMode),
  );

  // Guaranteed festive snow flurry on Juleaftensdag (Dec 24) if the real report is just dull grey rain/clouds!
  const isJuleaften = nowMonth === 12 && nowDay === 24;
  const fgPrecip: PrecipKind = isJuleaften && nearClassified.precip !== "snow" ? "snow" : nearClassified.precip;
  const fgSummary =
    isJuleaften && nearClassified.precip !== "snow"
      ? `Hvid jul · ${nearWind.toFixed(1).replace(".", ",")} m/s`
      : danishWeatherSummary(nearClassified.sky, nearClassified.precip, nearWind);

  return {
    sourceMode: "live",
    season: autoSeason,
    dayHourFloat,
    clockTime,
    clockDate,
    outdoorTempLabel,
    outdoorTempC,
    currentPrice: slots[0],
    next7Hours: slots.slice(1, 8),
    frontWindmill,
    rearWindmill,
    foregroundWeather: {
      sky: nearClassified.sky,
      precip: fgPrecip,
      windMs: nearWind,
      summaryLabel: fgSummary,
    },
    horizonWeather: {
      sky: farClassified.sky,
      precip: farClassified.precip,
      windMs: farWind,
      summaryLabel: danishWeatherSummary(farClassified.sky, farClassified.precip, farWind),
    },
    cottage: {
      comfort,
      chimneyActive,
      roomTempLabel: roomTemp === null ? "—" : `${roomTemp.toFixed(1).replace(".", ",")}°`,
      tankTempLabel:
        hp?.tankTemperature === null || hp?.tankTemperature === undefined
          ? "—"
          : `${hp.tankTemperature.toFixed(0)}°`,
      statusLabel: hpStatus,
    },
    waste: deriveWasteState(calendar, now),
    family,
    holidays,
    birthdayNames,
  };
}

export const SANDBOX_PRESETS: Record<string, { label: string; state: Omit<FjordSceneState, "clockTime" | "clockDate" | "family"> }> = {
  calm_winter: {
    label: "Jul & Lillejuleaften · Julemand i skorstenen + sne",
    state: {
      sourceMode: "sandbox",
      season: "winter",
      dayHourFloat: 16.5,
      outdoorTempLabel: "-1,8°C",
      outdoorTempC: -1.8,
      currentPrice: { hourLabel: "Nu (16:00)", dkkPerKwh: 0.74, band: "low" },
      next7Hours: [
        { hourLabel: "kl. 17", dkkPerKwh: 3.42, band: "high" },
        { hourLabel: "kl. 18", dkkPerKwh: 3.85, band: "high" },
        { hourLabel: "kl. 19", dkkPerKwh: 2.64, band: "high" },
        { hourLabel: "kl. 20", dkkPerKwh: 1.55, band: "medium" },
        { hourLabel: "kl. 21", dkkPerKwh: 0.91, band: "low" },
        { hourLabel: "kl. 22", dkkPerKwh: 0.78, band: "low" },
        { hourLabel: "kl. 23", dkkPerKwh: 0.62, band: "low" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 26.4, band: "medium", rpm: 8.6 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 16.2, band: "low", rpm: 4.8 },
      foregroundWeather: { sky: "partly", precip: "none", windMs: 3.4, summaryLabel: "Juleskumring ved huset · 3,4 m/s" },
      horizonWeather: { sky: "overcast", precip: "snow", windMs: 8.5, summaryLabel: "Snefront ude over fjorden (+3..6t)" },
      cottage: { comfort: "working", chimneyActive: true, roomTempLabel: "21,4°", tankTempLabel: "53°", statusLabel: "Arbejder" },
      waste: { stage: "day_before", fractionsLabel: "Plast + Rest/Mad", whenLabel: "I morgen · sæt spanden ud!", badgeColors: ["#a855f7", "#22c55e"] },
      holidays: ["jul", "santa_chimney"],
      birthdayNames: [],
    },
  },
  birthday_summer: {
    label: "Fødselsdag & Sankt Hans · Dannebrog + bål ved fjorden",
    state: {
      sourceMode: "sandbox",
      season: "summer",
      dayHourFloat: 21.2,
      outdoorTempLabel: "+18,4°C",
      outdoorTempC: 18.4,
      currentPrice: { hourLabel: "Nu (21:00)", dkkPerKwh: 0.45, band: "low" },
      next7Hours: [
        { hourLabel: "kl. 22", dkkPerKwh: 0.38, band: "low" },
        { hourLabel: "kl. 23", dkkPerKwh: 0.31, band: "low" },
        { hourLabel: "kl. 00", dkkPerKwh: 0.29, band: "low" },
        { hourLabel: "kl. 01", dkkPerKwh: 0.33, band: "low" },
        { hourLabel: "kl. 02", dkkPerKwh: 0.40, band: "low" },
        { hourLabel: "kl. 03", dkkPerKwh: 0.65, band: "low" },
        { hourLabel: "kl. 04", dkkPerKwh: 1.25, band: "medium" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 11.4, band: "low", rpm: 3.6 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 12.8, band: "low", rpm: 4.0 },
      foregroundWeather: { sky: "clear", precip: "none", windMs: 3.1, summaryLabel: "Lun sommeraften · 3,1 m/s" },
      horizonWeather: { sky: "partly", precip: "none", windMs: 2.8, summaryLabel: "Stille lyse nætter (+3..6t)" },
      cottage: { comfort: "cozy", chimneyActive: false, roomTempLabel: "21,8°", tankTempLabel: "50°", statusLabel: "Sommer-hvile" },
      waste: { stage: "away", fractionsLabel: "Rest/Mad", whenLabel: "Om 4 dage · vejen er fri", badgeColors: ["#22c55e"] },
      holidays: ["birthday", "sankthans"],
      birthdayNames: ["Fødselar i huset"],
    },
  },
  rainy_danish_winter: {
    label: "Dansk gråvejrs-vinter · Regn & ingen sne",
    state: {
      sourceMode: "sandbox",
      season: "winter_dry",
      dayHourFloat: 15.5,
      outdoorTempLabel: "+4,8°C",
      outdoorTempC: 4.8,
      currentPrice: { hourLabel: "Nu (15:00)", dkkPerKwh: 1.42, band: "medium" },
      next7Hours: [
        { hourLabel: "kl. 16", dkkPerKwh: 1.95, band: "medium" },
        { hourLabel: "kl. 17", dkkPerKwh: 3.18, band: "high" },
        { hourLabel: "kl. 18", dkkPerKwh: 3.45, band: "high" },
        { hourLabel: "kl. 19", dkkPerKwh: 2.30, band: "high" },
        { hourLabel: "kl. 20", dkkPerKwh: 1.40, band: "medium" },
        { hourLabel: "kl. 21", dkkPerKwh: 0.88, band: "low" },
        { hourLabel: "kl. 22", dkkPerKwh: 0.72, band: "low" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 24.2, band: "medium", rpm: 7.9 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 21.6, band: "medium", rpm: 6.8 },
      foregroundWeather: { sky: "overcast", precip: "rain", windMs: 7.8, summaryLabel: "Tykke skyer & regn · 7,8 m/s" },
      horizonWeather: { sky: "overcast", precip: "rain", windMs: 8.6, summaryLabel: "Mere regn over fjorden (+3..6t)" },
      cottage: { comfort: "working", chimneyActive: true, roomTempLabel: "21,3°", tankTempLabel: "52°", statusLabel: "Arbejder" },
      waste: { stage: "away", fractionsLabel: "Rest/Mad", whenLabel: "Om 3 dage", badgeColors: ["#22c55e"] },
      holidays: ["jul"],
      birthdayNames: [],
    },
  },
  nytaar_fireworks: {
    label: "Nytårsaften · Fyrværkeri over Kattegat!",
    state: {
      sourceMode: "sandbox",
      season: "winter_dry",
      dayHourFloat: 23.9,
      outdoorTempLabel: "-0,5°C",
      outdoorTempC: -0.5,
      currentPrice: { hourLabel: "Nu (23:00)", dkkPerKwh: 0.88, band: "low" },
      next7Hours: [
        { hourLabel: "kl. 00", dkkPerKwh: 0.72, band: "low" },
        { hourLabel: "kl. 01", dkkPerKwh: 0.55, band: "low" },
        { hourLabel: "kl. 02", dkkPerKwh: 0.48, band: "low" },
        { hourLabel: "kl. 03", dkkPerKwh: 0.44, band: "low" },
        { hourLabel: "kl. 04", dkkPerKwh: 0.52, band: "low" },
        { hourLabel: "kl. 05", dkkPerKwh: 0.85, band: "low" },
        { hourLabel: "kl. 06", dkkPerKwh: 1.32, band: "medium" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 29.5, band: "medium", rpm: 9.8 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 24.0, band: "medium", rpm: 7.9 },
      foregroundWeather: { sky: "clear", precip: "none", windMs: 4.0, summaryLabel: "Klar nytårsnat · 4,0 m/s" },
      horizonWeather: { sky: "clear", precip: "none", windMs: 4.5, summaryLabel: "Stjerneklar nat (+3..6t)" },
      cottage: { comfort: "working", chimneyActive: true, roomTempLabel: "22,0°", tankTempLabel: "54°", statusLabel: "Festvarme" },
      waste: { stage: "away", fractionsLabel: "Flasker & Pap", whenLabel: "Om 2 dage", badgeColors: ["#22c55e"] },
      holidays: ["nytaar"],
      birthdayNames: [],
    },
  },
  spring_easter: {
    label: "Forår & Påske · Påskekyllinger ved lågen + majbrise",
    state: {
      sourceMode: "sandbox",
      season: "spring",
      dayHourFloat: 11.5,
      outdoorTempLabel: "+12,3°C",
      outdoorTempC: 12.3,
      currentPrice: { hourLabel: "Nu (11:00)", dkkPerKwh: 1.18, band: "medium" },
      next7Hours: [
        { hourLabel: "kl. 12", dkkPerKwh: 0.92, band: "low" },
        { hourLabel: "kl. 13", dkkPerKwh: 0.65, band: "low" },
        { hourLabel: "kl. 14", dkkPerKwh: 0.58, band: "low" },
        { hourLabel: "kl. 15", dkkPerKwh: 0.94, band: "low" },
        { hourLabel: "kl. 16", dkkPerKwh: 1.68, band: "medium" },
        { hourLabel: "kl. 17", dkkPerKwh: 2.55, band: "high" },
        { hourLabel: "kl. 18", dkkPerKwh: 2.75, band: "high" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 16.8, band: "low", rpm: 4.9 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 22.4, band: "medium", rpm: 7.1 },
      foregroundWeather: { sky: "partly", precip: "none", windMs: 5.2, summaryLabel: "Sol & forårsbrise · 5,2 m/s" },
      horizonWeather: { sky: "overcast", precip: "rain", windMs: 7.4, summaryLabel: "Forårsbyge ude over fjorden (+3..6t)" },
      cottage: { comfort: "cozy", chimneyActive: false, roomTempLabel: "20,9°", tankTempLabel: "51°", statusLabel: "Hviler" },
      waste: { stage: "away", fractionsLabel: "Plast", whenLabel: "Om 3 dage", badgeColors: ["#a855f7"] },
      holidays: ["paaske"],
      birthdayNames: [],
    },
  },
  autumn_gale: {
    label: "Efterår · Rød spidstime + kuling + tømning ved lågen",
    state: {
      sourceMode: "sandbox",
      season: "autumn",
      dayHourFloat: 8.2,
      outdoorTempLabel: "+8,4°C",
      outdoorTempC: 8.4,
      currentPrice: { hourLabel: "Nu (08:00)", dkkPerKwh: 4.18, band: "high" },
      next7Hours: [
        { hourLabel: "kl. 09", dkkPerKwh: 3.85, band: "high" },
        { hourLabel: "kl. 10", dkkPerKwh: 2.92, band: "high" },
        { hourLabel: "kl. 11", dkkPerKwh: 1.88, band: "medium" },
        { hourLabel: "kl. 12", dkkPerKwh: 1.24, band: "medium" },
        { hourLabel: "kl. 13", dkkPerKwh: 0.78, band: "low" },
        { hourLabel: "kl. 14", dkkPerKwh: 0.54, band: "low" },
        { hourLabel: "kl. 15", dkkPerKwh: 0.62, band: "low" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 36.8, band: "high", rpm: 13.5 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 29.1, band: "medium", rpm: 9.8 },
      foregroundWeather: { sky: "storm", precip: "rain", windMs: 12.6, summaryLabel: "Regn & kuling · 12,6 m/s" },
      horizonWeather: { sky: "clear", precip: "none", windMs: 5.0, summaryLabel: "Opklaring på vej (+3..6t)" },
      cottage: { comfort: "working", chimneyActive: true, roomTempLabel: "21,1°", tankTempLabel: "52°", statusLabel: "Arbejder" },
      waste: { stage: "pickup_morning", fractionsLabel: "Papir/Pap", whenLabel: "Tømmes her til morgen!", badgeColors: ["#38bdf8"] },
      holidays: [],
      birthdayNames: [],
    },
  },
};
