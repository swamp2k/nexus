import { useEffect, useMemo, useState } from "react";
import { invalidateSettings } from "./data/settings";
import CalendarSourceSettings from "./CalendarSourceSettings";
import EloverblikSettings from "./EloverblikSettings";
import GarminImportSettings from "./GarminImportSettings";
import IntegrationSettings from "./IntegrationSettings";
import MenuSettings from "./MenuSettings";
import MelCloudSettings from "./MelCloudSettings";
import PrivateeringSettings from "./PrivateeringSettings";
import ProjectMapSettings from "./ProjectMapSettings";
import UnraidSettings from "./UnraidSettings";
import UsersSettings from "./UsersSettings";
import WellbeingMetricSettings from "./WellbeingMetricSettings";
import { defaultRefreshClassForGroup, REFRESH_CLASS_LABELS } from "./data/dashboardRefresh";
import type { RefreshClass } from "./data/dashboardRefresh";
import type { FamilyMemberSetting, FamilyRole } from "./data/api-types";
import { DEFAULT_INTEGRATIONS, fetchIntegrations, widgetIntegrationEnabled } from "./data/integrations";
import type { IntegrationMap } from "./data/integrations";
import { widgetRefreshGroup } from './widgets/widgetRegistry';
import { widgetRegistry } from './widgets/widgetRegistry';
import { pcWatchWidgetDefinitions } from './widgets/pcwatchWidgets';

type GridProviderOption = { key: string; label: string };
type SettingsResponse = {
  settings: {
    weatherLabel: string | null;
    weatherLat: number | null;
    weatherLon: number | null;
    energyPriceArea: "DK1" | "DK2" | null;
    energyGridProvider: string | null;
    energySupplierMarkupOere: number | null;
    energyLowPriceDkk: number | null;
    energyHighPriceDkk: number | null;
    energyUsageLowKwh: number | null;
    energyUsageHighKwh: number | null;
    dashboardRefreshSeconds: number | null;
    dashboardRefreshClasses: Record<string, RefreshClass> | null;
    familyMembers?: FamilyMemberSetting[] | null;
    updatedAt: string | null;
  };
  options?: { gridProviders?: GridProviderOption[] };
};

const DEFAULT_FAMILY_ROWS: FamilyMemberSetting[] = [
  { role: "adult1", name: "Voksen 1", birthdayDdMm: "", coatColor: "#b45309" },
  { role: "adult2", name: "Voksen 2", birthdayDdMm: "", coatColor: "#1d4ed8" },
  { role: "child", name: "Barn", birthdayDdMm: "", coatColor: "#dc2626" },
];

const FAMILY_ROLE_LABEL: Record<FamilyRole, string> = {
  adult1: "Voksen 1",
  adult2: "Voksen 2",
  child: "Barn",
};

type SaveState = "idle" | "saving" | "saved" | "error";
type LocateState = "idle" | "locating" | "error";

const REFRESH_CLASSES: RefreshClass[] = ["live", "standard", "slow", "event"];

async function responseError(response: Response): Promise<string> {
  try {
    const body = await response.json() as { error?: string; detail?: string };
    return body.detail ?? body.error ?? `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

export default function SettingsPage() {
  const [label, setLabel] = useState("Hjem");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [energyPriceArea, setEnergyPriceArea] = useState<"DK1" | "DK2">("DK1");
  const [energyGridProvider, setEnergyGridProvider] = useState("Konstant");
  const [energySupplierMarkupOere, setEnergySupplierMarkupOere] = useState("0");
  const [energyLowPriceDkk, setEnergyLowPriceDkk] = useState("1");
  const [energyHighPriceDkk, setEnergyHighPriceDkk] = useState("2");
  const [energyUsageLowKwh, setEnergyUsageLowKwh] = useState("20");
  const [energyUsageHighKwh, setEnergyUsageHighKwh] = useState("30");
  const [dashboardRefreshClasses, setDashboardRefreshClasses] = useState<Record<string, RefreshClass>>({});
  const [familyMembers, setFamilyMembers] = useState<FamilyMemberSetting[]>(DEFAULT_FAMILY_ROWS);
  const [gridProviders, setGridProviders] = useState<GridProviderOption[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationMap>(DEFAULT_INTEGRATIONS);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [locateState, setLocateState] = useState<LocateState>("idle");

  useEffect(() => {
    void fetch("/api/settings", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<SettingsResponse>;
      })
      .then(({ settings, options }) => {
        setLabel(settings.weatherLabel || "Hjem");
        setLatitude(settings.weatherLat === null ? "" : String(settings.weatherLat));
        setLongitude(settings.weatherLon === null ? "" : String(settings.weatherLon));
        setEnergyPriceArea(settings.energyPriceArea === "DK2" ? "DK2" : "DK1");
        setEnergyGridProvider(settings.energyGridProvider || "Konstant");
        setEnergySupplierMarkupOere(String(settings.energySupplierMarkupOere ?? 0));
        setEnergyLowPriceDkk(String(settings.energyLowPriceDkk ?? 1));
        setEnergyHighPriceDkk(String(settings.energyHighPriceDkk ?? 2));
        setEnergyUsageLowKwh(String(settings.energyUsageLowKwh ?? 20));
        setEnergyUsageHighKwh(String(settings.energyUsageHighKwh ?? 30));
        setDashboardRefreshClasses(settings.dashboardRefreshClasses ?? {});
        if (settings.familyMembers?.length === 3) setFamilyMembers(settings.familyMembers);
        setGridProviders(options?.gridProviders ?? []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void fetchIntegrations().then(setIntegrations).catch(() => setIntegrations(DEFAULT_INTEGRATIONS));
    function changedIntegrations(event: Event) {
      const next = (event as CustomEvent<IntegrationMap>).detail;
      if (next) setIntegrations({ ...DEFAULT_INTEGRATIONS, ...next });
    }
    window.addEventListener("nexus-integrations-changed", changedIntegrations);
    return () => window.removeEventListener("nexus-integrations-changed", changedIntegrations);
  }, []);

  const refreshGroups = useMemo(() => [...new Set(
    [...widgetRegistry, ...pcWatchWidgetDefinitions].filter((widget) => widgetIntegrationEnabled(widget, integrations)).map(widgetRefreshGroup),
  )], [integrations]);

  function changed() { setSaveState("idle"); setSaveError(null); }

  function setRefreshClass(group: string, refreshClass: RefreshClass) {
    setDashboardRefreshClasses((current) => {
      const next = { ...current };
      if (refreshClass === defaultRefreshClassForGroup(group)) delete next[group];
      else next[group] = refreshClass;
      return next;
    });
    changed();
  }

  function updateFamilyRow(role: FamilyRole, patch: Partial<FamilyMemberSetting>) {
    setFamilyMembers((rows) => rows.map((row) => (row.role === role ? { ...row, ...patch } : row)));
    changed();
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) { setLocateState("error"); return; }
    setLocateState("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(5));
        setLongitude(position.coords.longitude.toFixed(5));
        setLocateState("idle");
        changed();
      },
      () => setLocateState("error"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60 * 1000 },
    );
  }

  async function save() {
    const lowBand = Number(energyLowPriceDkk);
    const highBand = Number(energyHighPriceDkk);
    const lowUsage = Number(energyUsageLowKwh);
    const highUsage = Number(energyUsageHighKwh);
    if (!Number.isFinite(lowBand) || !Number.isFinite(highBand) || lowBand < 0 || highBand <= lowBand) {
      setSaveError("Grænsen for høj pris skal være større end grænsen for lav pris.");
      setSaveState("error");
      return;
    }
    if (!Number.isFinite(lowUsage) || !Number.isFinite(highUsage) || lowUsage < 0 || highUsage <= lowUsage) {
      setSaveError("Grænsen for højt forbrug skal være større end grænsen for lavt forbrug.");
      setSaveState("error");
      return;
    }
    setSaveError(null);
    setSaveState("saving");
    try {
      const response = await fetch("/api/settings", {
        method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weatherLabel: label, weatherLat: Number(latitude), weatherLon: Number(longitude), energyPriceArea, energyGridProvider, energySupplierMarkupOere: Number(energySupplierMarkupOere), energyLowPriceDkk: lowBand, energyHighPriceDkk: highBand, energyUsageLowKwh: lowUsage, energyUsageHighKwh: highUsage, dashboardRefreshClasses, familyMembers }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      invalidateSettings();
      const { settings } = await response.json() as SettingsResponse;
      setLabel(settings.weatherLabel || "Hjem"); setLatitude(String(settings.weatherLat)); setLongitude(String(settings.weatherLon));
      setEnergyPriceArea(settings.energyPriceArea === "DK2" ? "DK2" : "DK1"); setEnergyGridProvider(settings.energyGridProvider || "Konstant");
      setEnergySupplierMarkupOere(String(settings.energySupplierMarkupOere ?? 0)); setEnergyLowPriceDkk(String(settings.energyLowPriceDkk ?? 1)); setEnergyHighPriceDkk(String(settings.energyHighPriceDkk ?? 2)); setEnergyUsageLowKwh(String(settings.energyUsageLowKwh ?? 20)); setEnergyUsageHighKwh(String(settings.energyUsageHighKwh ?? 30)); setDashboardRefreshClasses(settings.dashboardRefreshClasses ?? {}); if (settings.familyMembers?.length === 3) setFamilyMembers(settings.familyMembers); setSaveState("saved");
    } catch (error) { setSaveError(error instanceof Error ? error.message : "Ukendt fejl"); setSaveState("error"); }
  }

  return <section className="settings-page" aria-labelledby="settings-heading">
    <details className="settings-card settings-collapsible"><summary className="settings-card-heading"><div><p className="section-label">Personligt</p><h2 id="settings-heading">Lokation</h2></div><span className="settings-icon" aria-hidden="true">⌖</span></summary>{loading ? <p className="settings-loading">Henter indstillinger…</p> : <div className="settings-form"><label><span>Navn på stedet</span><input value={label} onChange={(event) => { setLabel(event.target.value); changed(); }} placeholder="Hjem" maxLength={80} /></label><div className="settings-location-actions"><button className="primary-action" type="button" onClick={useCurrentLocation} disabled={locateState === "locating"}>{locateState === "locating" ? "Finder placering…" : "Brug min aktuelle placering"}</button><span>Browseren spørger om tilladelse til lokation.</span></div><details className="settings-advanced"><summary>Avanceret: koordinater</summary><div className="settings-coordinate-grid"><label><span>Breddegrad</span><input inputMode="decimal" value={latitude} onChange={(event) => { setLatitude(event.target.value); changed(); }} /></label><label><span>Længdegrad</span><input inputMode="decimal" value={longitude} onChange={(event) => { setLongitude(event.target.value); changed(); }} /></label></div></details>{locateState === "error" && <p className="settings-feedback error">Placeringen kunne ikke læses fra browseren.</p>}</div>}</details>

    <details className="settings-card settings-collapsible"><summary className="settings-card-heading"><div><p className="section-label">Adgang</p><h2>Brugere</h2></div><span className="settings-icon" aria-hidden="true">♙</span></summary><UsersSettings /></details>

    <details className="settings-card settings-collapsible settings-component-wrapper"><summary className="settings-card-heading"><div><p className="section-label">Personligt</p><h2>Menu og kategorier</h2></div><span className="settings-icon" aria-hidden="true">☰</span></summary><MenuSettings /></details>
    <details className="settings-card settings-collapsible"><summary className="settings-card-heading"><div><p className="section-label">Personligt</p><h2>Integrationer og moduler</h2></div><span className="settings-icon" aria-hidden="true">◈</span></summary><IntegrationSettings /></details>

    <details className="settings-card settings-collapsible"><summary className="settings-card-heading"><div><p className="section-label">Fjordhytten · Display</p><h2>Familie og fødselsdage</h2></div><span className="settings-icon" aria-hidden="true">🏡</span></summary>{loading ? <p className="settings-loading">Henter indstillinger…</p> : <div className="settings-form"><p className="settings-help">De 3 beboere i Fjordhytten på parrede displays. På fødselsdage (DD-MM) og ved fødselsdage i dine iCal-kalendere hejses Dannebrog automatisk ved lågen.</p><div className="settings-family-grid">{familyMembers.map((member) => <div className="settings-family-row" key={member.role}><label><span>{FAMILY_ROLE_LABEL[member.role]} · Navn</span><input value={member.name} maxLength={40} onChange={(e) => updateFamilyRow(member.role, { name: e.target.value })} placeholder={FAMILY_ROLE_LABEL[member.role]} /></label><label><span>Fødselsdag (DD-MM)</span><input value={member.birthdayDdMm} maxLength={5} placeholder="24-12" onChange={(e) => updateFamilyRow(member.role, { birthdayDdMm: e.target.value })} /></label><label><span>Jakkefarve</span><input type="color" value={member.coatColor} onChange={(e) => updateFamilyRow(member.role, { coatColor: e.target.value })} /></label></div>)}</div></div>}</details>

    <details className="settings-card settings-collapsible"><summary className="settings-card-heading"><div><p className="section-label">Dashboard</p><h2>Widget-opdatering</h2></div><span className="settings-icon" aria-hidden="true">↻</span></summary>{loading ? <p className="settings-loading">Henter indstillinger…</p> : <div className="settings-form"><p className="settings-help">Hver widgetgruppe har én opdateringsklasse. Polling kører kun mens browserfanen er synlig.</p><div className="settings-coordinate-grid">{refreshGroups.map((group) => { const defaultClass = defaultRefreshClassForGroup(group); const value = dashboardRefreshClasses[group] ?? defaultClass; return <label key={group}><span>{group}</span><select value={value} onChange={(event) => setRefreshClass(group, event.target.value as RefreshClass)}>{REFRESH_CLASSES.map((refreshClass) => <option value={refreshClass} key={refreshClass}>{REFRESH_CLASS_LABELS[refreshClass]}</option>)}</select><small>Standard: {REFRESH_CLASS_LABELS[defaultClass]}</small></label>; })}</div><p className="settings-help"><strong>Live</strong> = 1 min · <strong>Normal</strong> = 5 min · <strong>Langsom</strong> = 30 min · <strong>Ved åbning / event</strong> = ingen periodisk polling.</p></div>}</details>

    {integrations.electricity && <details className="settings-card settings-collapsible"><summary className="settings-card-heading"><div><p className="section-label">Strøm</p><h2>Elpris og forbrug</h2></div><span className="settings-icon" aria-hidden="true">ϟ</span></summary>{loading ? <p className="settings-loading">Henter indstillinger…</p> : <div className="settings-form"><div className="settings-choice-grid" role="radiogroup" aria-label="Elprisområde"><button className={`settings-choice ${energyPriceArea === "DK1" ? "active" : ""}`} type="button" onClick={() => { setEnergyPriceArea("DK1"); changed(); }}><strong>DK1</strong><span>Vestdanmark · Jylland og Fyn</span></button><button className={`settings-choice ${energyPriceArea === "DK2" ? "active" : ""}`} type="button" onClick={() => { setEnergyPriceArea("DK2"); changed(); }}><strong>DK2</strong><span>Østdanmark · Sjælland og Bornholm</span></button></div><label><span>Netselskab</span><select value={energyGridProvider} onChange={(event) => { setEnergyGridProvider(event.target.value); changed(); }}>{(gridProviders.length ? gridProviders : [{ key: "Konstant", label: "Konstant" }]).map((provider) => <option key={provider.key} value={provider.key}>{provider.label}</option>)}</select></label><label><span>Elselskabets tillæg · øre/kWh ekskl. moms</span><input inputMode="decimal" type="number" min="0" max="500" step="0.01" value={energySupplierMarkupOere} onChange={(event) => { setEnergySupplierMarkupOere(event.target.value); changed(); }} /></label><div className="settings-coordinate-grid"><label><span>Lav pris · op til kr/kWh</span><input inputMode="decimal" type="number" min="0" max="20" step="0.05" value={energyLowPriceDkk} onChange={(event) => { setEnergyLowPriceDkk(event.target.value); changed(); }} /></label><label><span>Høj pris · fra kr/kWh</span><input inputMode="decimal" type="number" min="0" max="20" step="0.05" value={energyHighPriceDkk} onChange={(event) => { setEnergyHighPriceDkk(event.target.value); changed(); }} /></label></div><div className="energy-band-preview" aria-label="Farvegrænser for elpris"><span className="low">Lav ≤ {energyLowPriceDkk || "—"} kr</span><span className="medium">Middel</span><span className="high">Høj ≥ {energyHighPriceDkk || "—"} kr</span></div><p className="settings-help">Farvegrænserne bruges på elprissøjlerne på både Strøm-siden og displays. Faste abonnementer fordeles ikke ind i timeprisen.</p><div className="settings-coordinate-grid"><label><span>Lavt forbrug · op til kWh/døgn</span><input inputMode="decimal" type="number" min="0" max="500" step="0.5" value={energyUsageLowKwh} onChange={(event) => { setEnergyUsageLowKwh(event.target.value); changed(); }} /></label><label><span>Højt forbrug · fra kWh/døgn</span><input inputMode="decimal" type="number" min="0" max="500" step="0.5" value={energyUsageHighKwh} onChange={(event) => { setEnergyUsageHighKwh(event.target.value); changed(); }} /></label></div><div className="energy-band-preview" aria-label="Farvegrænser for elforbrug"><span className="low">Lav ≤ {energyUsageLowKwh || "—"} kWh</span><span className="medium">Middel</span><span className="high">Høj ≥ {energyUsageHighKwh || "—"} kWh</span></div><p className="settings-help">Forbrugsgrænserne farver Eloverblik-søjlerne grøn, orange og rød på Hjem, Strøm-siden og displays.</p></div>}</details>}

    <details className="settings-card settings-collapsible settings-component-wrapper"><summary className="settings-card-heading"><div><p className="section-label">System</p><h2>Project Map · GitHub + Cloudflare</h2></div><span className="settings-icon" aria-hidden="true">⌘</span></summary><ProjectMapSettings /></details>
    {integrations.electricity && <details className="settings-card settings-collapsible settings-component-wrapper"><summary className="settings-card-heading"><div><p className="section-label">Datakilde</p><h2>Eloverblik</h2></div><span className="settings-icon" aria-hidden="true">ϟ</span></summary><EloverblikSettings /></details>}
    {integrations.unraid && <details className="settings-card settings-collapsible settings-component-wrapper"><summary className="settings-card-heading"><div><p className="section-label">Datakilde</p><h2>UnraidWatch</h2></div><span className="settings-icon" aria-hidden="true">▤</span></summary><UnraidSettings /></details>}
    {integrations.privateering && <details className="settings-card settings-collapsible settings-component-wrapper"><summary className="settings-card-heading"><div><p className="section-label">Datakilde</p><h2>Privateering · ingest-token</h2></div><span className="settings-icon" aria-hidden="true">⚑</span></summary><PrivateeringSettings /></details>}
    {integrations.calendar && <details className="settings-card settings-collapsible settings-component-wrapper"><summary className="settings-card-heading"><div><p className="section-label">Datakilde</p><h2>Kalender · iCal</h2></div><span className="settings-icon" aria-hidden="true">▦</span></summary><CalendarSourceSettings /></details>}
    {integrations.melcloud && <details className="settings-card settings-collapsible settings-component-wrapper"><summary className="settings-card-heading"><div><p className="section-label">Datakilde</p><h2>MELCloud</h2></div><span className="settings-icon" aria-hidden="true">◫</span></summary><MelCloudSettings /></details>}
    {integrations.wellbeing && <WellbeingMetricSettings />}
    {integrations.garmin && <details className="settings-card settings-collapsible settings-component-wrapper"><summary className="settings-card-heading"><div><p className="section-label">Datakilde</p><h2>Garmin</h2></div><span className="settings-icon" aria-hidden="true">⌖</span></summary><GarminImportSettings /></details>}
    {!loading && <div className="settings-save-bar"><div>{saveState === "saved" && <p className="settings-feedback success">Indstillingerne er gemt.</p>}{saveState === "error" && <p className="settings-feedback error">Indstillingerne kunne ikke gemmes: {saveError ?? "ukendt fejl"}.</p>}</div><button className="primary-action" type="button" onClick={() => void save()} disabled={saveState === "saving" || !latitude || !longitude}>{saveState === "saving" ? "Gemmer…" : "Gem indstillinger"}</button></div>}
  </section>;
}
