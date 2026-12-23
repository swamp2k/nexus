import { getAuthenticatedUser } from "../auth/session";
import { GRID_PROVIDERS, normalizeGridProvider, type GridProviderKey } from "../sources/energy-tariffs";

const DEFAULT_LOW_PRICE_DKK = 1;
const DEFAULT_HIGH_PRICE_DKK = 2;
const DEFAULT_LOW_USAGE_KWH = 20;
const DEFAULT_HIGH_USAGE_KWH = 30;
const DEFAULT_DASHBOARD_REFRESH_SECONDS = 300;

type RefreshClass = "live" | "standard" | "slow" | "event";
type FamilyRole = "adult1" | "adult2" | "child";

export type FamilyMemberSetting = {
  role: FamilyRole;
  name: string;
  birthdayDdMm: string;
  coatColor: string;
};

const DEFAULT_FAMILY_MEMBERS: FamilyMemberSetting[] = [
  { role: "adult1", name: "Voksen 1", birthdayDdMm: "", coatColor: "#b45309" },
  { role: "adult2", name: "Voksen 2", birthdayDdMm: "", coatColor: "#1d4ed8" },
  { role: "child", name: "Barn", birthdayDdMm: "", coatColor: "#dc2626" },
];

export function cleanFamilyMembers(value: unknown): FamilyMemberSetting[] {
  let source = value;
  if (typeof value === "string") {
    try { source = JSON.parse(value); } catch { return DEFAULT_FAMILY_MEMBERS; }
  }
  if (!Array.isArray(source)) return DEFAULT_FAMILY_MEMBERS;
  const roles: FamilyRole[] = ["adult1", "adult2", "child"];
  return roles.map((role, index) => {
    const raw = (source.find((entry) => entry && typeof entry === "object" && (entry as Record<string, unknown>).role === role)
      ?? source[index]) as Record<string, unknown> | undefined;
    const fallback = DEFAULT_FAMILY_MEMBERS[index];
    const name = typeof raw?.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 40) : fallback.name;
    const rawDate = typeof raw?.birthdayDdMm === "string" ? raw.birthdayDdMm.trim() : "";
    const dateMatch = rawDate.match(/^(\d{1,2})[-./](\d{1,2})$/);
    let birthdayDdMm = "";
    if (dateMatch) {
      const dd = Number(dateMatch[1]);
      const mm = Number(dateMatch[2]);
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        birthdayDdMm = `${String(dd).padStart(2, "0")}-${String(mm).padStart(2, "0")}`;
      }
    }
    const rawColor = typeof raw?.coatColor === "string" ? raw.coatColor.trim() : "";
    const coatColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toLowerCase() : fallback.coatColor;
    return { role, name, birthdayDdMm, coatColor };
  });
}

type SettingsRow = {
  weatherLabel: string | null;
  weatherLat: number | null;
  weatherLon: number | null;
  energyPriceArea: "DK1" | "DK2" | null;
  energyGridProvider: GridProviderKey | null;
  energySupplierMarkupOere: number | null;
  energyLowPriceDkk: number | null;
  energyHighPriceDkk: number | null;
  energyUsageLowKwh: number | null;
  energyUsageHighKwh: number | null;
  dashboardRefreshSeconds: number | null;
  dashboardRefreshClasses: Record<string, RefreshClass>;
  familyMembers: FamilyMemberSetting[];
  updatedAt: string | null;
};

type SettingsDbRow = Omit<SettingsRow, "dashboardRefreshClasses" | "familyMembers"> & {
  dashboardRefreshClasses: string | null;
  familyMembersJson?: string | null;
};

type SettingsBody = {
  weatherLabel?: unknown;
  weatherLat?: unknown;
  weatherLon?: unknown;
  energyPriceArea?: unknown;
  energyGridProvider?: unknown;
  energySupplierMarkupOere?: unknown;
  energyLowPriceDkk?: unknown;
  energyHighPriceDkk?: unknown;
  energyUsageLowKwh?: unknown;
  energyUsageHighKwh?: unknown;
  dashboardRefreshSeconds?: unknown;
  dashboardRefreshClasses?: unknown;
  familyMembers?: unknown;
};

type SettingsEnv = Env & {
  WEATHER_LABEL?: string;
  WEATHER_LAT?: string;
  WEATHER_LON?: string;
  ENERGY_PRICE_AREA?: string;
  ENERGY_GRID_PROVIDER?: string;
  ENERGY_SUPPLIER_MARKUP_OERE?: string;
};

function json(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store");
  return Response.json(body, { ...init, headers });
}

function cleanLabel(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  const label = value.trim();
  if (!label) return null;
  return label.slice(0, 80);
}

function cleanCoordinate(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return Math.round(parsed * 100000) / 100000;
}

function cleanPriceArea(value: unknown): "DK1" | "DK2" {
  return String(value ?? "DK1").toUpperCase() === "DK2" ? "DK2" : "DK1";
}

function cleanMarkup(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 500) return 0;
  return Math.round(parsed * 1000) / 1000;
}

function cleanPriceBand(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 20) return fallback;
  return Math.round(parsed * 100) / 100;
}

function cleanUsageBand(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 500) return fallback;
  return Math.round(parsed * 10) / 10;
}

function cleanDashboardRefresh(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 30 || parsed > 3600) return DEFAULT_DASHBOARD_REFRESH_SECONDS;
  return Math.round(parsed);
}

function isRefreshClass(value: unknown): value is RefreshClass {
  return value === "live" || value === "standard" || value === "slow" || value === "event";
}

function cleanRefreshClasses(value: unknown): Record<string, RefreshClass> {
  let source = value;
  if (typeof value === "string") {
    try { source = JSON.parse(value); } catch { return {}; }
  }
  if (!source || typeof source !== "object" || Array.isArray(source)) return {};
  const output: Record<string, RefreshClass> = {};
  for (const [rawKey, rawValue] of Object.entries(source as Record<string, unknown>)) {
    const key = rawKey.trim().slice(0, 80);
    if (key && isRefreshClass(rawValue)) output[key] = rawValue;
  }
  return output;
}

function fallbackSettings(env: SettingsEnv): SettingsRow {
  return {
    weatherLabel: String(env.WEATHER_LABEL ?? "Hjem").trim() || "Hjem",
    weatherLat: cleanCoordinate(env.WEATHER_LAT, -90, 90),
    weatherLon: cleanCoordinate(env.WEATHER_LON, -180, 180),
    energyPriceArea: cleanPriceArea(env.ENERGY_PRICE_AREA),
    energyGridProvider: normalizeGridProvider(env.ENERGY_GRID_PROVIDER),
    energySupplierMarkupOere: cleanMarkup(env.ENERGY_SUPPLIER_MARKUP_OERE),
    energyLowPriceDkk: DEFAULT_LOW_PRICE_DKK,
    energyHighPriceDkk: DEFAULT_HIGH_PRICE_DKK,
    energyUsageLowKwh: DEFAULT_LOW_USAGE_KWH,
    energyUsageHighKwh: DEFAULT_HIGH_USAGE_KWH,
    dashboardRefreshSeconds: DEFAULT_DASHBOARD_REFRESH_SECONDS,
    dashboardRefreshClasses: {},
    familyMembers: DEFAULT_FAMILY_MEMBERS,
    updatedAt: null,
  };
}

async function readSettings(env: SettingsEnv, userId: string): Promise<SettingsRow> {
  try {
    let row: SettingsDbRow | null = null;
    try {
      row = await env.DB.prepare(
        `SELECT weather_label AS weatherLabel,
                weather_lat AS weatherLat,
                weather_lon AS weatherLon,
                energy_price_area AS energyPriceArea,
                energy_grid_provider AS energyGridProvider,
                energy_supplier_markup_oere AS energySupplierMarkupOere,
                energy_low_price_dkk AS energyLowPriceDkk,
                energy_high_price_dkk AS energyHighPriceDkk,
                energy_usage_low_kwh AS energyUsageLowKwh,
                energy_usage_high_kwh AS energyUsageHighKwh,
                dashboard_refresh_seconds AS dashboardRefreshSeconds,
                dashboard_refresh_classes AS dashboardRefreshClasses,
                family_members_json AS familyMembersJson,
                updated_at AS updatedAt
         FROM user_settings
         WHERE user_id = ?`,
      ).bind(userId).first<SettingsDbRow>();
    } catch {
      row = await env.DB.prepare(
        `SELECT weather_label AS weatherLabel,
                weather_lat AS weatherLat,
                weather_lon AS weatherLon,
                energy_price_area AS energyPriceArea,
                energy_grid_provider AS energyGridProvider,
                energy_supplier_markup_oere AS energySupplierMarkupOere,
                energy_low_price_dkk AS energyLowPriceDkk,
                energy_high_price_dkk AS energyHighPriceDkk,
                energy_usage_low_kwh AS energyUsageLowKwh,
                energy_usage_high_kwh AS energyUsageHighKwh,
                dashboard_refresh_seconds AS dashboardRefreshSeconds,
                dashboard_refresh_classes AS dashboardRefreshClasses,
                updated_at AS updatedAt
         FROM user_settings
         WHERE user_id = ?`,
      ).bind(userId).first<SettingsDbRow>();
    }

    if (!row) return fallbackSettings(env);
    return {
      ...row,
      energyPriceArea: cleanPriceArea(row.energyPriceArea ?? env.ENERGY_PRICE_AREA),
      energyGridProvider: normalizeGridProvider(row.energyGridProvider ?? env.ENERGY_GRID_PROVIDER),
      energySupplierMarkupOere: cleanMarkup(row.energySupplierMarkupOere ?? env.ENERGY_SUPPLIER_MARKUP_OERE),
      energyLowPriceDkk: cleanPriceBand(row.energyLowPriceDkk, DEFAULT_LOW_PRICE_DKK),
      energyHighPriceDkk: cleanPriceBand(row.energyHighPriceDkk, DEFAULT_HIGH_PRICE_DKK),
      energyUsageLowKwh: cleanUsageBand(row.energyUsageLowKwh, DEFAULT_LOW_USAGE_KWH),
      energyUsageHighKwh: cleanUsageBand(row.energyUsageHighKwh, DEFAULT_HIGH_USAGE_KWH),
      dashboardRefreshSeconds: cleanDashboardRefresh(row.dashboardRefreshSeconds),
      dashboardRefreshClasses: cleanRefreshClasses(row.dashboardRefreshClasses),
      familyMembers: cleanFamilyMembers(row.familyMembersJson),
    };
  } catch {
    return fallbackSettings(env);
  }
}

export async function handleSettingsRoute(request: Request, env: SettingsEnv): Promise<Response | null> {
  const pathname = new URL(request.url).pathname;
  if (pathname !== "/api/settings") return null;

  const user = await getAuthenticatedUser(request, env.DB);
  if (!user) return json({ error: "unauthorized" }, { status: 401 });

  if (request.method === "GET") {
    return json({
      settings: await readSettings(env, user.id),
      options: {
        gridProviders: Object.entries(GRID_PROVIDERS).map(([key, provider]) => ({ key, label: provider.label })),
      },
    });
  }

  if (request.method !== "PUT") {
    return json({ error: "method_not_allowed" }, { status: 405 });
  }

  let body: SettingsBody;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, { status: 400 });
  }

  const current = await readSettings(env, user.id);
  const weatherLabel = cleanLabel(body.weatherLabel);
  const weatherLat = cleanCoordinate(body.weatherLat, -90, 90);
  const weatherLon = cleanCoordinate(body.weatherLon, -180, 180);
  const energyPriceArea = cleanPriceArea(body.energyPriceArea);
  const energyGridProvider = normalizeGridProvider(typeof body.energyGridProvider === "string" ? body.energyGridProvider : null);
  const energySupplierMarkupOere = cleanMarkup(body.energySupplierMarkupOere);
  const energyLowPriceDkk = cleanPriceBand(body.energyLowPriceDkk, DEFAULT_LOW_PRICE_DKK);
  const energyHighPriceDkk = cleanPriceBand(body.energyHighPriceDkk, DEFAULT_HIGH_PRICE_DKK);
  const energyUsageLowKwh = cleanUsageBand(body.energyUsageLowKwh, DEFAULT_LOW_USAGE_KWH);
  const energyUsageHighKwh = cleanUsageBand(body.energyUsageHighKwh, DEFAULT_HIGH_USAGE_KWH);
  const dashboardRefreshSeconds = body.dashboardRefreshSeconds === undefined
    ? cleanDashboardRefresh(current.dashboardRefreshSeconds)
    : cleanDashboardRefresh(body.dashboardRefreshSeconds);
  const dashboardRefreshClasses = body.dashboardRefreshClasses === undefined
    ? current.dashboardRefreshClasses
    : cleanRefreshClasses(body.dashboardRefreshClasses);
  const familyMembers = body.familyMembers === undefined
    ? current.familyMembers
    : cleanFamilyMembers(body.familyMembers);

  if (weatherLat === null || weatherLon === null) {
    return json({ error: "invalid_weather_location" }, { status: 400 });
  }
  if (!energyGridProvider) {
    return json({ error: "invalid_energy_grid_provider" }, { status: 400 });
  }
  if (energyLowPriceDkk >= energyHighPriceDkk) {
    return json({ error: "invalid_energy_price_bands" }, { status: 400 });
  }
  if (energyUsageLowKwh >= energyUsageHighKwh) {
    return json({ error: "invalid_energy_usage_bands" }, { status: 400 });
  }

  const updatedAt = new Date().toISOString();
  try {
    await env.DB.prepare(
      `INSERT INTO user_settings (
         user_id, weather_label, weather_lat, weather_lon,
         energy_price_area, energy_grid_provider, energy_supplier_markup_oere,
         energy_low_price_dkk, energy_high_price_dkk, energy_usage_low_kwh, energy_usage_high_kwh,
         dashboard_refresh_seconds, dashboard_refresh_classes, family_members_json, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         weather_label = excluded.weather_label,
         weather_lat = excluded.weather_lat,
         weather_lon = excluded.weather_lon,
         energy_price_area = excluded.energy_price_area,
         energy_grid_provider = excluded.energy_grid_provider,
         energy_supplier_markup_oere = excluded.energy_supplier_markup_oere,
         energy_low_price_dkk = excluded.energy_low_price_dkk,
         energy_high_price_dkk = excluded.energy_high_price_dkk,
         energy_usage_low_kwh = excluded.energy_usage_low_kwh,
         energy_usage_high_kwh = excluded.energy_usage_high_kwh,
         dashboard_refresh_seconds = excluded.dashboard_refresh_seconds,
         dashboard_refresh_classes = excluded.dashboard_refresh_classes,
         family_members_json = excluded.family_members_json,
         updated_at = excluded.updated_at`,
    ).bind(
      user.id,
      weatherLabel ?? "Hjem",
      weatherLat,
      weatherLon,
      energyPriceArea,
      energyGridProvider,
      energySupplierMarkupOere,
      energyLowPriceDkk,
      energyHighPriceDkk,
      energyUsageLowKwh,
      energyUsageHighKwh,
      dashboardRefreshSeconds,
      JSON.stringify(dashboardRefreshClasses),
      JSON.stringify(familyMembers),
      updatedAt,
    ).run();
  } catch {
    await env.DB.prepare(
      `INSERT INTO user_settings (
         user_id, weather_label, weather_lat, weather_lon,
         energy_price_area, energy_grid_provider, energy_supplier_markup_oere,
         energy_low_price_dkk, energy_high_price_dkk, energy_usage_low_kwh, energy_usage_high_kwh,
         dashboard_refresh_seconds, dashboard_refresh_classes, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         weather_label = excluded.weather_label,
         weather_lat = excluded.weather_lat,
         weather_lon = excluded.weather_lon,
         energy_price_area = excluded.energy_price_area,
         energy_grid_provider = excluded.energy_grid_provider,
         energy_supplier_markup_oere = excluded.energy_supplier_markup_oere,
         energy_low_price_dkk = excluded.energy_low_price_dkk,
         energy_high_price_dkk = excluded.energy_high_price_dkk,
         energy_usage_low_kwh = excluded.energy_usage_low_kwh,
         energy_usage_high_kwh = excluded.energy_usage_high_kwh,
         dashboard_refresh_seconds = excluded.dashboard_refresh_seconds,
         dashboard_refresh_classes = excluded.dashboard_refresh_classes,
         updated_at = excluded.updated_at`,
    ).bind(
      user.id,
      weatherLabel ?? "Hjem",
      weatherLat,
      weatherLon,
      energyPriceArea,
      energyGridProvider,
      energySupplierMarkupOere,
      energyLowPriceDkk,
      energyHighPriceDkk,
      energyUsageLowKwh,
      energyUsageHighKwh,
      dashboardRefreshSeconds,
      JSON.stringify(dashboardRefreshClasses),
      updatedAt,
    ).run();
  }

  return json({
    settings: {
      weatherLabel: weatherLabel ?? "Hjem",
      weatherLat,
      weatherLon,
      energyPriceArea,
      energyGridProvider,
      energySupplierMarkupOere,
      energyLowPriceDkk,
      energyHighPriceDkk,
      energyUsageLowKwh,
      energyUsageHighKwh,
      dashboardRefreshSeconds,
      dashboardRefreshClasses,
      familyMembers,
      updatedAt,
    },
  });
}
