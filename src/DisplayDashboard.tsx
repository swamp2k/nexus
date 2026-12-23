import { useEffect, useState } from "react";
import { unavailableWidgetDefinition } from "./widgets/unavailableWidget";
import WidgetCard from "./dashboard/WidgetCard";
import { effectiveRows } from "./dashboard/layoutEditing";
import type { LayoutItem } from "./dashboard/layoutEditing";
import { resolveDashboardRefreshClass } from "./data/dashboardRefresh";
import { useSettings } from "./data/settings";
import FjordCottageScene from "./fjord/FjordCottageScene";
import { widgetDefinitionById } from "./widgets/widgetCatalog";
import { widgetRefreshGroup } from "./widgets/widgetRegistry";

type DisplayDashboardModel = {
  id: string;
  name: string;
  theme: "light" | "dark" | "system";
  layout: LayoutItem[];
};

type Props = {
  dashboard: DisplayDashboardModel;
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
};

const TIME_FORMATTER = new Intl.DateTimeFormat("da-DK", { hour: "2-digit", minute: "2-digit" });
const DATE_FORMATTER = new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long" });

/**
 * Paired kiosk view. No app chrome, no drill-down links, fills the screen:
 * the grid uses stable row units and only scrolls
 * when the layout genuinely cannot fit.
 */
export default function DisplayDashboard({ dashboard, theme, onThemeChange }: Props) {
  const { data: refreshSettings } = useSettings();
  const [now, setNow] = useState(() => new Date());
  const [mode, setMode] = useState<"cards" | "fjord">(() => {
    const queryView = new URLSearchParams(window.location.search).get("view");
    if (queryView === "fjord") return "fjord";
    if (queryView === "cards") return "cards";
    return localStorage.getItem(`nexus-display-mode:${dashboard.id}`) === "fjord" ? "fjord" : "cards";
  });

  function switchMode(next: "cards" | "fjord") {
    setMode(next);
    localStorage.setItem(`nexus-display-mode:${dashboard.id}`, next);
  }

  useEffect(() => {
    if (dashboard.theme === "light" || dashboard.theme === "dark") onThemeChange(dashboard.theme);
  }, [dashboard.id, dashboard.theme, onThemeChange]);

  useEffect(() => {
    let interval: number | undefined;
    const updateClock = () => setNow(new Date());
    const msUntilNextMinute = 60_000 - (Date.now() % 60_000) + 50;
    const timeout = window.setTimeout(() => {
      updateClock();
      interval = window.setInterval(updateClock, 60_000);
    }, msUntilNextMinute);

    return () => {
      window.clearTimeout(timeout);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, []);

  if (mode === "fjord") {
    return <FjordCottageScene onFlipToClassic={() => switchMode("cards")} />;
  }

  return <div className="display-dashboard-shell">
    <header className="display-dashboard-header">
      <div className="display-dashboard-title"><span className="display-brand">NEXUS</span><h1>{dashboard.name}</h1></div>
      <div className="display-dashboard-header-actions">
        <div className="display-clock"><strong>{TIME_FORMATTER.format(now)}</strong><span>{DATE_FORMATTER.format(now)}</span></div>
        <button className="theme-toggle display-theme-toggle" type="button" onClick={() => switchMode("fjord")} aria-label="Åbn levende Fjord-landsby" title="Skift til levende Fjord-landsby">🏡</button>
        <button className="theme-toggle display-theme-toggle" type="button" onClick={() => onThemeChange(theme === "light" ? "dark" : "light")} aria-label="Skift tema">{theme === "light" ? "☾" : "☀"}</button>
      </div>
    </header>

    {dashboard.layout.length === 0 ? <div className="home-empty"><strong>Displayet er tomt.</strong><span>Tilføj widgets fra Displays i Nexus.</span></div> :
      <main className="home-widget-grid display-dashboard-grid">
        {dashboard.layout.map((item) => {
          const widget = widgetDefinitionById(item.type ?? item.id) ?? unavailableWidgetDefinition(item.type ?? item.id);
          const Widget = widget.component;
          const refreshClass = resolveDashboardRefreshClass(widgetRefreshGroup(widget), refreshSettings);
          return <WidgetCard key={item.id} id={item.id} title={widget.resolveTitle?.(item.config) ?? widget.title} size={item.size} rows={effectiveRows(item, widget)} refreshClass={refreshClass}><Widget config={item.config} /></WidgetCard>;
        })}
      </main>}
  </div>;
}
