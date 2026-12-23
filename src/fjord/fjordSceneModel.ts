import { bandFor, bandsFrom, DEFAULT_PRICE_BANDS, DEFAULT_USAGE_BANDS } from "../data/api-types";
import type {
  Bands,
  ElectricityUsageResponse,
  EnergyPricePoint,
  EnergyPricesResponse,
  SettingsResponse,
  WeatherResponse,
} from "../data/api-types";
import { heatPumpState } from "../MelCloudPage";
import type { MelCloudDevice } from "../MelCloudPage";

export type FjordSeason = "winter" | "spring" | "summer" | "autumn";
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
  clockTime: string;
  clockDate: string;
  outdoorTempLabel: string;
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
};

export type CalendarEventsPayload = {
  events: Array<{ id: string; title: string; start: string; allDay: boolean }>;
};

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

function seasonForMonth(month1To12: number): FjordSeason {
  if (month1To12 >= 3 && month1To12 <= 5) return "spring";
  if (month1To12 >= 6 && month1To12 <= 8) return "summer";
  if (month1To12 >= 9 && month1To12 <= 11) return "autumn";
  return "winter";
}

export const SEASON_LABELS_DA: Record<FjordSeason, string> = {
  spring: "Forår",
  summer: "Sommer",
  autumn: "Efterår",
  winter: "Vinter",
};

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

  const nowMonth = Number(copenhagenParts(now).month);
  const autoSeason = seasonForMonth(nowMonth);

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

  return {
    sourceMode: "live",
    season: autoSeason,
    clockTime,
    clockDate,
    outdoorTempLabel,
    currentPrice: slots[0],
    next7Hours: slots.slice(1, 8),
    frontWindmill,
    rearWindmill,
    foregroundWeather: {
      sky: nearClassified.sky,
      precip: nearClassified.precip,
      windMs: nearWind,
      summaryLabel: danishWeatherSummary(nearClassified.sky, nearClassified.precip, nearWind),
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
  };
}

export const SANDBOX_PRESETS: Record<string, { label: string; state: Omit<FjordSceneState, "clockTime" | "clockDate"> }> = {
  calm_winter: {
    label: "Vinter · Grøn nu → rød kl. 17 + sne på vej",
    state: {
      sourceMode: "sandbox",
      season: "winter",
      outdoorTempLabel: "-1,8°C",
      currentPrice: { hourLabel: "Nu (14:00)", dkkPerKwh: 0.74, band: "low" },
      next7Hours: [
        { hourLabel: "kl. 15", dkkPerKwh: 0.82, band: "low" },
        { hourLabel: "kl. 16", dkkPerKwh: 1.48, band: "medium" },
        { hourLabel: "kl. 17", dkkPerKwh: 3.42, band: "high" },
        { hourLabel: "kl. 18", dkkPerKwh: 3.85, band: "high" },
        { hourLabel: "kl. 19", dkkPerKwh: 2.64, band: "high" },
        { hourLabel: "kl. 20", dkkPerKwh: 1.55, band: "medium" },
        { hourLabel: "kl. 21", dkkPerKwh: 0.91, band: "low" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 26.4, band: "medium", rpm: 8.6 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 16.2, band: "low", rpm: 4.8 },
      foregroundWeather: { sky: "partly", precip: "none", windMs: 3.4, summaryLabel: "Klart ved huset · 3,4 m/s" },
      horizonWeather: { sky: "overcast", precip: "snow", windMs: 8.5, summaryLabel: "Snefront ude over fjorden (+3..6t)" },
      cottage: { comfort: "working", chimneyActive: true, roomTempLabel: "21,4°", tankTempLabel: "53°", statusLabel: "Arbejder" },
      waste: { stage: "day_before", fractionsLabel: "Plast + Rest/Mad", whenLabel: "I morgen · sæt spanden ud!", badgeColors: ["#a855f7", "#22c55e"] },
    },
  },
  peak_gale: {
    label: "Efterår · Rød spidstime + regn/kuling + tømning ved lågen",
    state: {
      sourceMode: "sandbox",
      season: "autumn",
      outdoorTempLabel: "+8,4°C",
      currentPrice: { hourLabel: "Nu (17:00)", dkkPerKwh: 4.18, band: "high" },
      next7Hours: [
        { hourLabel: "kl. 18", dkkPerKwh: 4.45, band: "high" },
        { hourLabel: "kl. 19", dkkPerKwh: 3.12, band: "high" },
        { hourLabel: "kl. 20", dkkPerKwh: 1.88, band: "medium" },
        { hourLabel: "kl. 21", dkkPerKwh: 1.24, band: "medium" },
        { hourLabel: "kl. 22", dkkPerKwh: 0.78, band: "low" },
        { hourLabel: "kl. 23", dkkPerKwh: 0.54, band: "low" },
        { hourLabel: "kl. 00", dkkPerKwh: 0.42, band: "low" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 36.8, band: "high", rpm: 13.5 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 29.1, band: "medium", rpm: 9.8 },
      foregroundWeather: { sky: "storm", precip: "rain", windMs: 12.6, summaryLabel: "Regn & kuling · 12,6 m/s" },
      horizonWeather: { sky: "clear", precip: "none", windMs: 5.0, summaryLabel: "Opklaring på vej (+3..6t)" },
      cottage: { comfort: "cozy", chimneyActive: false, roomTempLabel: "21,1°", tankTempLabel: "49°", statusLabel: "Hviler" },
      waste: { stage: "pickup_morning", fractionsLabel: "Papir/Pap", whenLabel: "Tømmes her til morgen!", badgeColors: ["#38bdf8"] },
    },
  },
  free_wind_night: {
    label: "Sommer · Lyse nætter · billig strøm + stille fjord",
    state: {
      sourceMode: "sandbox",
      season: "summer",
      outdoorTempLabel: "+17,6°C",
      currentPrice: { hourLabel: "Nu (22:00)", dkkPerKwh: 0.31, band: "low" },
      next7Hours: [
        { hourLabel: "kl. 23", dkkPerKwh: 0.28, band: "low" },
        { hourLabel: "kl. 00", dkkPerKwh: 0.33, band: "low" },
        { hourLabel: "kl. 01", dkkPerKwh: 0.42, band: "low" },
        { hourLabel: "kl. 02", dkkPerKwh: 0.48, band: "low" },
        { hourLabel: "kl. 03", dkkPerKwh: 0.65, band: "low" },
        { hourLabel: "kl. 04", dkkPerKwh: 1.25, band: "medium" },
        { hourLabel: "kl. 05", dkkPerKwh: 1.60, band: "medium" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 11.4, band: "low", rpm: 3.6 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 12.8, band: "low", rpm: 4.0 },
      foregroundWeather: { sky: "clear", precip: "none", windMs: 2.1, summaryLabel: "Lun sommeraften · 2,1 m/s" },
      horizonWeather: { sky: "partly", precip: "none", windMs: 2.8, summaryLabel: "Stille lyse nætter (+3..6t)" },
      cottage: { comfort: "cozy", chimneyActive: false, roomTempLabel: "21,8°", tankTempLabel: "50°", statusLabel: "Sommer-hvile" },
      waste: { stage: "away", fractionsLabel: "Rest/Mad", whenLabel: "Om 4 dage · vejen er fri", badgeColors: ["#22c55e"] },
    },
  },
  spring_breeze: {
    label: "Forår · Frisk majbrise + skraldebil på vej",
    state: {
      sourceMode: "sandbox",
      season: "spring",
      outdoorTempLabel: "+12,3°C",
      currentPrice: { hourLabel: "Nu (15:00)", dkkPerKwh: 1.18, band: "medium" },
      next7Hours: [
        { hourLabel: "kl. 16", dkkPerKwh: 1.45, band: "medium" },
        { hourLabel: "kl. 17", dkkPerKwh: 2.38, band: "high" },
        { hourLabel: "kl. 18", dkkPerKwh: 2.62, band: "high" },
        { hourLabel: "kl. 19", dkkPerKwh: 1.74, band: "medium" },
        { hourLabel: "kl. 20", dkkPerKwh: 0.94, band: "low" },
        { hourLabel: "kl. 21", dkkPerKwh: 0.68, band: "low" },
        { hourLabel: "kl. 22", dkkPerKwh: 0.55, band: "low" },
      ],
      frontWindmill: { dateLabel: "I går", kwh: 16.8, band: "low", rpm: 4.9 },
      rearWindmill: { dateLabel: "Forgårs", kwh: 22.4, band: "medium", rpm: 7.1 },
      foregroundWeather: { sky: "partly", precip: "none", windMs: 5.2, summaryLabel: "Frisk forårsbrise · 5,2 m/s" },
      horizonWeather: { sky: "overcast", precip: "rain", windMs: 7.4, summaryLabel: "Forårsbyge ude over fjorden (+3..6t)" },
      cottage: { comfort: "cozy", chimneyActive: false, roomTempLabel: "20,9°", tankTempLabel: "51°", statusLabel: "Hviler" },
      waste: { stage: "day_before", fractionsLabel: "Plast + Papir/Pap", whenLabel: "I morgen · sæt spanden ud!", badgeColors: ["#a855f7", "#38bdf8"] },
    },
  },
};
