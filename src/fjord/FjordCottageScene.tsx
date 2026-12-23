import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { useDashboardJson } from "../data/dashboardRefresh";
import { useSettings } from "../data/settings";
import type {
  ElectricityUsageResponse,
  EnergyPricesResponse,
  WeatherResponse,
} from "../data/api-types";
import type { MelCloudDevice } from "../MelCloudPage";
import {
  describeSlot,
  deriveLiveFjordSceneState,
  SANDBOX_PRESETS,
  SEASON_LABELS_DA,
} from "./fjordSceneModel";
import type {
  CalendarEventsPayload,
  FjordSceneState,
  FjordSeason,
  PriceBand,
} from "./fjordSceneModel";

const SEASON_PLATES: Record<FjordSeason, string> = {
  spring: "/scenes/fjord-cottage/spring-base.jpg",
  summer: "/scenes/fjord-cottage/summer-base.jpg",
  autumn: "/scenes/fjord-cottage/autumn-base.jpg",
  winter: "/scenes/fjord-cottage/winter-base.jpg",
};

const ALL_SEASONS: ReadonlyArray<FjordSeason> = ["spring", "summer", "autumn", "winter"];

const SCENE_W = 1344;
const SCENE_H = 756;

const WOODSHED_HOOKS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 985, y: 493 },
  { x: 1031, y: 496 },
  { x: 1078, y: 499 },
  { x: 1126, y: 502 },
  { x: 1173, y: 505 },
  { x: 1218, y: 508 },
  { x: 1264, y: 511 },
];

const BAND_RGB: Record<PriceBand, { core: string; glow: string; rgb: [number, number, number]; da: string }> = {
  low: { core: "#86efac", glow: "#22c55e", rgb: [34, 197, 94], da: "Grøn" },
  medium: { core: "#fef08a", glow: "#f59e0b", rgb: [245, 158, 11], da: "Gul" },
  high: { core: "#fecaca", glow: "#ef4444", rgb: [239, 68, 68], da: "Rød" },
};

type PeekBubble = {
  id: string;
  xPct: number;
  yPct: number;
  title: string;
  lines: string[];
};

type Props = {
  onFlipToClassic?: () => void;
};

type Particle = { x: number; y: number; speed: number; size: number; drift: number };
type SmokePuff = { age: number; maxAge: number; seed: number };

function createParticles(count: number): Particle[] {
  const out: Particle[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      x: Math.random() * SCENE_W,
      y: Math.random() * SCENE_H,
      speed: 0.65 + Math.random() * 0.9,
      size: Math.random() > 0.45 ? 4 : 3,
      drift: (Math.random() - 0.5) * 0.6,
    });
  }
  return out;
}

function drawPixelRotor(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  bladeLength: number,
  angleRad: number,
  band: PriceBand,
) {
  const tip = BAND_RGB[band];
  ctx.save();
  ctx.translate(cx, cy);

  for (let b = 0; b < 3; b += 1) {
    const a = angleRad + (b * Math.PI * 2) / 3;
    ctx.save();
    ctx.rotate(a);

    // Pixelated tapered white blade with subtle slate outline
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-3, -bladeLength - 1, 7, bladeLength + 2);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(-2, -bladeLength, 5, bladeLength);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(-1, -bladeLength, 2, Math.round(bladeLength * 0.8));

    // Glowing beacon tip indicating that day's usage band
    const tipY = -bladeLength + 3;
    const grad = ctx.createRadialGradient(0, tipY, 1, 0, tipY, 14);
    grad.addColorStop(0, `rgba(${tip.rgb[0]}, ${tip.rgb[1]}, ${tip.rgb[2]}, 0.9)`);
    grad.addColorStop(1, `rgba(${tip.rgb[0]}, ${tip.rgb[1]}, ${tip.rgb[2]}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, tipY, 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = tip.core;
    ctx.fillRect(-2, tipY - 3, 5, 6);
    ctx.restore();
  }

  // Hub cap
  ctx.fillStyle = "#334155";
  ctx.fillRect(-5, -5, 10, 10);
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(-3, -3, 6, 6);
  ctx.restore();
}

export default function FjordCottageScene({ onFlipToClassic }: Props) {
  const prices = useDashboardJson<EnergyPricesResponse>("/api/sources/energy/prices");
  const usage = useDashboardJson<ElectricityUsageResponse>("/api/sources/energy/usage");
  const weather = useDashboardJson<WeatherResponse>("/api/sources/weather");
  const melcloud = useDashboardJson<{ devices: MelCloudDevice[] }>("/api/melcloud/devices");
  const calendar = useDashboardJson<CalendarEventsPayload>("/api/calendar/events?days=30");
  const { data: settings } = useSettings();

  const [now, setNow] = useState(() => new Date());
  const [presetKey, setPresetKey] = useState<string | null>(null);
  const [seasonOverride, setSeasonOverride] = useState<FjordSeason | null>(null);
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [peek, setPeek] = useState<PeekBubble | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seasonImgsRef = useRef<Partial<Record<FjordSeason, HTMLImageElement>>>({});
  const truckImgRef = useRef<HTMLImageElement | null>(null);
  const stateRef = useRef<FjordSceneState | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!peek) return;
    const t = window.setTimeout(() => setPeek(null), 5800);
    return () => window.clearTimeout(t);
  }, [peek]);

  const liveState = useMemo(
    () =>
      deriveLiveFjordSceneState({
        now,
        prices: prices.data ?? null,
        usage: usage.data ?? null,
        weather: weather.data ?? null,
        melcloud: melcloud.data ?? null,
        calendar: calendar.data ?? null,
        settings: settings ?? null,
      }),
    [now, prices.data, usage.data, weather.data, melcloud.data, calendar.data, settings],
  );

  const sceneState: FjordSceneState = useMemo(() => {
    const base =
      presetKey && SANDBOX_PRESETS[presetKey]
        ? {
            ...SANDBOX_PRESETS[presetKey].state,
            clockTime: liveState.clockTime,
            clockDate: liveState.clockDate,
          }
        : liveState;
    return seasonOverride ? { ...base, season: seasonOverride } : base;
  }, [presetKey, seasonOverride, liveState]);

  stateRef.current = sceneState;

  useEffect(() => {
    for (const season of ALL_SEASONS) {
      const img = new Image();
      img.src = SEASON_PLATES[season];
      img.onload = () => {
        seasonImgsRef.current[season] = img;
      };
    }
    const truck = new Image();
    truck.src = "/scenes/fjord-cottage/garbage-truck.png";
    truck.onload = () => {
      truckImgRef.current = truck;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const horizonParticles = createParticles(55);
    const fgParticles = createParticles(120);
    const smokePuffs: SmokePuff[] = [
      { age: 0.1, maxAge: 4.5, seed: 0.2 },
      { age: 1.6, maxAge: 4.5, seed: 0.7 },
      { age: 3.1, maxAge: 4.5, seed: 1.3 },
    ];

    let frontAngle = 0.4;
    let rearAngle = 1.9;
    let lastTs = performance.now();
    let rafId = 0;

    const render = (ts: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const tSec = ts / 1000;
      const st = stateRef.current;

      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, SCENE_W, SCENE_H);

      const activePlate = st ? seasonImgsRef.current[st.season] ?? seasonImgsRef.current.winter : seasonImgsRef.current.winter;
      if (activePlate) {
        ctx.drawImage(activePlate, 0, 0, SCENE_W, SCENE_H);
      } else {
        ctx.fillStyle = "#172038";
        ctx.fillRect(0, 0, SCENE_W, SCENE_H);
      }

      if (!st) {
        rafId = window.requestAnimationFrame(render);
        return;
      }

      // 1. SPLIT-HORIZON WEATHER (+3..+6h) out behind the lighthouse & fjord horizon (left sky x: 0..640, y: 0..380)
      if (st.horizonWeather.sky === "overcast" || st.horizonWeather.sky === "storm") {
        const horizonGrad = ctx.createRadialGradient(260, 120, 40, 290, 160, 520);
        const alpha = st.horizonWeather.sky === "storm" ? 0.46 : 0.28;
        horizonGrad.addColorStop(0, `rgba(15, 23, 42, ${alpha})`);
        horizonGrad.addColorStop(0.58, `rgba(30, 41, 59, ${alpha * 0.55})`);
        horizonGrad.addColorStop(1, "rgba(30, 41, 59, 0)");
        ctx.fillStyle = horizonGrad;
        ctx.fillRect(0, 0, 820, 410);

        // Rolling dithered pixel cloud silhouettes drifting in from Kattegat
        ctx.fillStyle = st.horizonWeather.sky === "storm" ? "rgba(15, 23, 42, 0.46)" : "rgba(51, 65, 85, 0.34)";
        for (let c = 0; c < 4; c += 1) {
          const cx = ((c * 175 + tSec * (6 + st.horizonWeather.windMs)) % 620) - 90;
          const cy = 58 + c * 42;
          ctx.fillRect(Math.round(cx), cy, 118, 12);
          ctx.fillRect(Math.round(cx + 22), cy - 8, 72, 10);
        }
      } else if (st.horizonWeather.sky === "clear") {
        const clearGlow = ctx.createRadialGradient(340, 260, 15, 340, 260, 310);
        clearGlow.addColorStop(0, "rgba(253, 224, 71, 0.16)");
        clearGlow.addColorStop(1, "rgba(253, 224, 71, 0)");
        ctx.fillStyle = clearGlow;
        ctx.fillRect(0, 30, 720, 360);
      }

      // Distant precipitation streaks over fjord (+3..+6h)
      if (st.horizonWeather.precip !== "none") {
        for (const p of horizonParticles) {
          p.y += (st.horizonWeather.precip === "rain" ? 190 : 42) * p.speed * dt;
          p.x += (st.horizonWeather.windMs * 3.2 + p.drift * 12) * dt;
          if (p.y > 375) {
            p.y = 10;
            p.x = Math.random() * 590;
          }
          if (p.x > 600) p.x = 0;
          if (p.x < 600 && p.y < 375) {
            if (st.horizonWeather.precip === "rain") {
              ctx.fillStyle = "rgba(147, 197, 253, 0.42)";
              ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 9);
            } else {
              ctx.fillStyle = "rgba(241, 245, 249, 0.55)";
              ctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 3);
            }
          }
        }
      }

      // 2. FJORD WATER SHIMMER, WHITECAPS & LIGHTHOUSE REFLECTION (x: 40..560, y: 382..500)
      const beamBand = BAND_RGB[st.currentPrice.band];
      const windWave = Math.max(1, st.foregroundWeather.windMs);
      for (let row = 0; row < 15; row += 1) {
        const wy = 388 + row * 7;
        const maxX = 520 - row * 11;
        const minX = 48 + row * 4;
        const shimmerX = minX + ((Math.sin(tSec * (0.9 + windWave * 0.14) + row * 1.3) + 1) * 0.5) * (maxX - minX - 40);

        // Lighthouse reflection column in the fjord beneath x=278
        const reflJitter = Math.round(Math.sin(tSec * 3.1 + row * 0.9) * (3 + windWave * 0.7));
        ctx.fillStyle = `rgba(${beamBand.rgb[0]}, ${beamBand.rgb[1]}, ${beamBand.rgb[2]}, ${0.26 - row * 0.013})`;
        ctx.fillRect(262 + reflJitter, wy, 32 - row, 3);

        // Wind-driven wave ripples / whitecaps when wind >= 7 m/s
        ctx.fillStyle = windWave >= 8 ? "rgba(226, 232, 240, 0.48)" : "rgba(148, 163, 184, 0.24)";
        ctx.fillRect(Math.round(shimmerX), wy, windWave >= 8 ? 26 : 16, 2);
      }

      // 3. TWO HISTORIC USAGE WINDMILLS ON HEADLAND
      // Rear mill (2 days ago): hub at (360, 232), blade length 42px
      // Front mill (latest day): hub at (143, 162), blade length 74px
      rearAngle += ((st.rearWindmill.rpm * Math.PI * 2) / 60) * dt;
      frontAngle += ((st.frontWindmill.rpm * Math.PI * 2) / 60) * dt;
      drawPixelRotor(ctx, 360, 232, 43, rearAngle, st.rearWindmill.band);
      drawPixelRotor(ctx, 143, 162, 74, frontAngle, st.frontWindmill.band);

      // 4. LIGHTHOUSE HERE-AND-NOW PRICE BEAM (cupola center at 278, 158)
      const sweepPitch = Math.sin(tSec * 0.75) * 18;
      const pulse = 0.88 + Math.sin(tSec * 2.1) * 0.12;
      ctx.save();
      ctx.globalCompositeOperation = "screen";

      const beamEndX = 1120;
      const beamCenterY = 136 + sweepPitch;
      const beamGrad = ctx.createLinearGradient(278, 158, beamEndX, beamCenterY);
      beamGrad.addColorStop(0, `rgba(${beamBand.rgb[0]}, ${beamBand.rgb[1]}, ${beamBand.rgb[2]}, ${0.62 * pulse})`);
      beamGrad.addColorStop(0.35, `rgba(${beamBand.rgb[0]}, ${beamBand.rgb[1]}, ${beamBand.rgb[2]}, ${0.24 * pulse})`);
      beamGrad.addColorStop(0.75, `rgba(${beamBand.rgb[0]}, ${beamBand.rgb[1]}, ${beamBand.rgb[2]}, ${0.07 * pulse})`);
      beamGrad.addColorStop(1, `rgba(${beamBand.rgb[0]}, ${beamBand.rgb[1]}, ${beamBand.rgb[2]}, 0)`);

      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(283, 152);
      ctx.lineTo(beamEndX, beamCenterY - 92);
      ctx.lineTo(beamEndX, beamCenterY + 92);
      ctx.lineTo(283, 165);
      ctx.closePath();
      ctx.fill();

      // Cupola lantern core & halo
      const cupolaGlow = ctx.createRadialGradient(278, 158, 2, 278, 158, 42);
      cupolaGlow.addColorStop(0, "#ffffff");
      cupolaGlow.addColorStop(0.25, beamBand.core);
      cupolaGlow.addColorStop(0.6, `rgba(${beamBand.rgb[0]}, ${beamBand.rgb[1]}, ${beamBand.rgb[2]}, 0.55)`);
      cupolaGlow.addColorStop(1, `rgba(${beamBand.rgb[0]}, ${beamBand.rgb[1]}, ${beamBand.rgb[2]}, 0)`);
      ctx.fillStyle = cupolaGlow;
      ctx.beginPath();
      ctx.arc(278, 158, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 5. COTTAGE HEAT-PUMP COMFORT GLOW & CHIMNEY SMOKE
      // Windows: dormer (734, 412), upper gable (1032, 355), 4 ground windows (638,480), (677,480), (795,484), (848,487)
      const windows = [
        { x: 734, y: 412, r: 30 },
        { x: 1032, y: 355, r: 44 },
        { x: 638, y: 480, r: 34 },
        { x: 677, y: 480, r: 34 },
        { x: 795, y: 484, r: 38 },
        { x: 848, y: 487, r: 40 },
      ];
      ctx.save();
      if (st.cottage.comfort === "working" || st.cottage.comfort === "cozy") {
        ctx.globalCompositeOperation = "screen";
        const warmAlpha = st.cottage.comfort === "working" ? 0.42 + Math.sin(tSec * 2.4) * 0.06 : 0.22;
        for (const win of windows) {
          const wg = ctx.createRadialGradient(win.x, win.y, 2, win.x, win.y, win.r * 1.5);
          wg.addColorStop(0, `rgba(254, 240, 138, ${warmAlpha})`);
          wg.addColorStop(0.55, `rgba(245, 158, 11, ${warmAlpha * 0.55})`);
          wg.addColorStop(1, "rgba(245, 158, 11, 0)");
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.arc(win.x, win.y, win.r * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Cool / offline slate-blue tint over cottage walls & windows
        ctx.fillStyle = st.cottage.comfort === "cool" ? "rgba(56, 189, 248, 0.22)" : "rgba(15, 23, 42, 0.38)";
        for (const win of windows) {
          ctx.beginPath();
          ctx.arc(win.x, win.y, win.r * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Chimney smoke puffs from (828, 200) when heat pump or hot-water tank is actively working
      if (st.cottage.chimneyActive) {
        for (const puff of smokePuffs) {
          puff.age += dt;
          if (puff.age > puff.maxAge) puff.age -= puff.maxAge;
          const p = puff.age / puff.maxAge;
          const px = Math.round((828 + p * (26 + st.foregroundWeather.windMs * 5.2) + Math.sin(tSec * 1.6 + puff.seed * 5) * 6) / 3) * 3;
          const py = Math.round((198 - p * 102) / 3) * 3;
          const r = Math.round(7 + p * 14);
          const alpha = Math.sin(p * Math.PI) * 0.42;
          ctx.fillStyle = `rgba(214, 224, 238, ${alpha.toFixed(3)})`;
          ctx.fillRect(px - r, py - Math.round(r * 0.5), r * 2, r);
          ctx.fillRect(px - Math.round(r * 0.65), py - Math.round(r * 0.85), Math.round(r * 1.3), Math.round(r * 1.6));
          ctx.fillStyle = `rgba(241, 245, 249, ${(alpha * 0.7).toFixed(3)})`;
          ctx.fillRect(px - Math.round(r * 0.5), py - Math.round(r * 0.65), r, Math.round(r * 0.7));
        }
      }

      // 6. 7 WOODSHED STORM LANTERNS = NEXT 7 HOURS ELECTRICITY PRICES (+1h .. +7h)
      WOODSHED_HOOKS.forEach((hook, idx) => {
        const slot = st.next7Hours[idx] ?? { hourLabel: `+${idx + 1}t`, dkkPerKwh: null, band: "low" as PriceBand };
        const palette = BAND_RGB[slot.band];
        const flicker = 0.92 + Math.sin(tSec * 3.3 + idx * 1.7) * 0.08;
        const lx = hook.x;
        const ly = hook.y + 13;

        // Iron lantern cap, side struts & base hanging from hook
        ctx.fillStyle = "#181310";
        ctx.fillRect(lx - 6, ly - 10, 12, 3);
        ctx.fillRect(lx - 4, ly - 12, 8, 2);
        ctx.fillRect(lx - 7, ly + 7, 14, 3);
        ctx.fillRect(lx - 6, ly - 7, 2, 14);
        ctx.fillRect(lx + 4, ly - 7, 2, 14);

        // Additive lantern glow + colored pool on the snow below each bay!
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 36);
        lg.addColorStop(0, "#ffffff");
        lg.addColorStop(0.22, palette.core);
        lg.addColorStop(0.55, `rgba(${palette.rgb[0]}, ${palette.rgb[1]}, ${palette.rgb[2]}, ${0.58 * flicker})`);
        lg.addColorStop(1, `rgba(${palette.rgb[0]}, ${palette.rgb[1]}, ${palette.rgb[2]}, 0)`);
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, 36, 0, Math.PI * 2);
        ctx.fill();

        // Ground pool right in front of this bay (brighter on winter snow, softer on grass/heather)
        const groundY = 636 + idx * 5;
        const groundX = lx - 18;
        const groundBoost = st.season === "winter" ? 0.44 : 0.28;
        const sg = ctx.createRadialGradient(groundX, groundY, 3, groundX, groundY, 44);
        sg.addColorStop(0, `rgba(${palette.rgb[0]}, ${palette.rgb[1]}, ${palette.rgb[2]}, ${groundBoost * flicker})`);
        sg.addColorStop(1, `rgba(${palette.rgb[0]}, ${palette.rgb[1]}, ${palette.rgb[2]}, 0)`);
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(groundX, groundY, 44, 17, 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Crisp glowing glass core inside lantern cage
        ctx.fillStyle = palette.core;
        ctx.fillRect(lx - 4, ly - 6, 8, 12);
      });

      // 7. GARBAGE TRUCK CHOREOGRAPHY (Empty -> 14:00 Day Before w. blinking beacon -> At Gate on Pickup Morning)
      if (st.waste.stage !== "away" && truckImgRef.current) {
        const isMorning = st.waste.stage === "pickup_morning";
        const tx = isMorning ? 205 : 68;
        const ty = isMorning ? 488 : 446;
        const tw = isMorning ? 275 : 220;
        const th = Math.round(tw * (493 / 713));

        // Ground shadow on snow/cobblestones
        ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
        ctx.beginPath();
        ctx.ellipse(tx + tw * 0.5, ty + th * 0.86, tw * 0.44, th * 0.16, 0.16, 0, Math.PI * 2);
        ctx.fill();

        // Warm headlight cones down the cobblestone lane on pickup morning
        if (isMorning) {
          ctx.save();
          ctx.globalCompositeOperation = "screen";
          const hg = ctx.createLinearGradient(tx + tw * 0.85, ty + th * 0.78, tx + tw + 160, ty + th + 65);
          hg.addColorStop(0, "rgba(254, 240, 138, 0.48)");
          hg.addColorStop(1, "rgba(254, 240, 138, 0)");
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.moveTo(tx + tw * 0.78, ty + th * 0.82);
          ctx.lineTo(tx + tw + 185, ty + th + 20);
          ctx.lineTo(tx + tw + 125, ty + th + 95);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        ctx.drawImage(truckImgRef.current, tx, ty, tw, th);

        // Subtle pixel wheelie bins waiting right by the wooden garden gate (x: 500..540, y: 582) with colored fraction lids!
        st.waste.badgeColors.slice(0, 2).forEach((col, bIdx) => {
          const binX = 486 + bIdx * 24;
          const binY = 582 + bIdx * 5;
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(binX - 1, binY - 1, 20, 34);
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(binX + 1, binY + 4, 16, 27);
          ctx.fillStyle = "#334155";
          ctx.fillRect(binX + 3, binY + 6, 4, 23);
          // Fraction-colored lid
          ctx.fillStyle = col;
          ctx.fillRect(binX - 1, binY, 20, 5);
        });

        // Blinking amber roof beacon (~1.2 Hz)
        const beaconOn = Math.sin(tSec * Math.PI * 2.4) > -0.15;
        if (beaconOn) {
          const bx = tx + tw * 0.848;
          const by = ty + th * 0.215;
          ctx.save();
          ctx.globalCompositeOperation = "screen";
          const bg = ctx.createRadialGradient(bx, by, 2, bx, by, 38);
          bg.addColorStop(0, "#ffffff");
          bg.addColorStop(0.3, "rgba(251, 191, 36, 0.92)");
          bg.addColorStop(1, "rgba(245, 158, 11, 0)");
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(bx, by, 38, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 8. FOREGROUND WEATHER (NOW + NEXT 2H) ACROSS COTTAGE & LANE
      if (st.foregroundWeather.precip !== "none") {
        const isRain = st.foregroundWeather.precip === "rain";
        for (const p of fgParticles) {
          p.y += (isRain ? 460 : 76) * p.speed * dt;
          p.x += (st.foregroundWeather.windMs * 9 + Math.sin(tSec + p.y * 0.02) * 14 + p.drift * 25) * dt;
          if (p.y > SCENE_H) {
            p.y = -8;
            p.x = Math.random() * SCENE_W;
          }
          if (p.x > SCENE_W) p.x -= SCENE_W;
          if (p.x < 0) p.x += SCENE_W;

          if (isRain) {
            ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
            ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 14);
          } else {
            ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
            ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
          }
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  function handleSceneTap(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const xPct = ((event.clientX - rect.left) / rect.width) * 100;
    const yPct = ((event.clientY - rect.top) / rect.height) * 100;
    const sx = (xPct / 100) * SCENE_W;
    const sy = (yPct / 100) * SCENE_H;

    // 1. Woodshed 7 hourly lanterns (x: 945..1315, y: 440..665)
    if (sx >= 945 && sx <= 1320 && sy >= 435 && sy <= 675) {
      let bestIdx = 0;
      let bestDist = Infinity;
      WOODSHED_HOOKS.forEach((h, idx) => {
        const d = Math.abs(sx - h.x);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      const slot = sceneState.next7Hours[bestIdx];
      setPeek({
        id: `lantern-${bestIdx}`,
        xPct: Math.min(84, Math.max(58, (WOODSHED_HOOKS[bestIdx].x / SCENE_W) * 100)),
        yPct: 58,
        title: `Brændeskur · Lygte #${bestIdx + 1} (${BAND_RGB[slot.band].da})`,
        lines: [
          describeSlot(slot),
          `Næste 7 timer: ${sceneState.next7Hours.map((s) => (s.dkkPerKwh === null ? "—" : s.dkkPerKwh.toFixed(2).replace(".", ","))).join(" · ")} kr`,
        ],
      });
      return;
    }

    // 2. Garbage truck on lane (when present)
    if (sceneState.waste.stage !== "away" && sx >= 55 && sx <= 505 && sy >= 435 && sy <= 715) {
      setPeek({
        id: "truck",
        xPct: sceneState.waste.stage === "pickup_morning" ? 26 : 16,
        yPct: 60,
        title: `Renovation · ${sceneState.waste.fractionsLabel}`,
        lines: [sceneState.waste.whenLabel],
      });
      return;
    }

    // 3. Lighthouse (current hour price)
    if (sx >= 225 && sx <= 335 && sy >= 85 && sy <= 345) {
      setPeek({
        id: "lighthouse",
        xPct: 24,
        yPct: 20,
        title: `Fyrtårnet · Strømpris lige nu (${BAND_RGB[sceneState.currentPrice.band].da})`,
        lines: [describeSlot(sceneState.currentPrice)],
      });
      return;
    }

    // 4. Front & rear historic windmills
    if (sx >= 65 && sx <= 220 && sy >= 80 && sy <= 355) {
      const kwh = sceneState.frontWindmill.kwh;
      setPeek({
        id: "front-mill",
        xPct: 14,
        yPct: 22,
        title: `Forreste mølle · Elforbrug (${sceneState.frontWindmill.dateLabel})`,
        lines: [
          kwh === null ? "Ingen Eloverblik-data endnu" : `${kwh.toFixed(1).replace(".", ",")} kWh (${BAND_RGB[sceneState.frontWindmill.band].da})`,
        ],
      });
      return;
    }
    if (sx >= 325 && sx <= 415 && sy >= 175 && sy <= 355) {
      const kwh = sceneState.rearWindmill.kwh;
      setPeek({
        id: "rear-mill",
        xPct: 28,
        yPct: 28,
        title: `Bageste mølle · Elforbrug (${sceneState.rearWindmill.dateLabel})`,
        lines: [
          kwh === null ? "Ingen Eloverblik-data endnu" : `${kwh.toFixed(1).replace(".", ",")} kWh (${BAND_RGB[sceneState.rearWindmill.band].da})`,
        ],
      });
      return;
    }

    // 5. Cottage & Chimney (MELCloud heat pump)
    if (sx >= 575 && sx <= 945 && sy >= 195 && sy <= 610) {
      setPeek({
        id: "cottage",
        xPct: 58,
        yPct: 40,
        title: `Varmepumpe · ${sceneState.cottage.statusLabel}`,
        lines: [
          `Stue: ${sceneState.cottage.roomTempLabel} · Varmtvandstank: ${sceneState.cottage.tankTempLabel}`,
          `Ude: ${sceneState.outdoorTempLabel}`,
        ],
      });
      return;
    }

    // 6. Sky / Fjord water (Split-horizon weather)
    if (sy <= 505) {
      setPeek({
        id: "weather",
        xPct: Math.min(76, Math.max(22, xPct)),
        yPct: Math.min(52, Math.max(16, yPct)),
        title: "Vejrudsigt · Delt horisont",
        lines: [
          `Ved huset (0–2t): ${sceneState.foregroundWeather.summaryLabel}`,
          `Ude over fjorden (+3–6t): ${sceneState.horizonWeather.summaryLabel}`,
        ],
      });
      return;
    }

    setPeek(null);
  }

  return (
    <div className="fjord-scene-shell">
      <div className="fjord-scene-stage" onClick={handleSceneTap} role="application" aria-label="Levende Fjord-display">
        <canvas ref={canvasRef} width={SCENE_W} height={SCENE_H} className="fjord-scene-canvas" />

        {/* Top-Right Wooden Pixel Plaque: Outdoor Temp + Time (tapping flips to classic numbers view if provided) */}
        <div
          className="fjord-plaque"
          onClick={(e) => {
            e.stopPropagation();
            if (onFlipToClassic) onFlipToClassic();
            else {
              setPeek({
                id: "plaque",
                xPct: 82,
                yPct: 16,
                title: `Køkken · ${sceneState.clockDate}`,
                lines: [`Udetemperatur (varmepumpe): ${sceneState.outdoorTempLabel}`],
              });
            }
          }}
          title={onFlipToClassic ? "Tryk for klassisk tal-dashboard" : "Udetemperatur og tid"}
        >
          <span className="fjord-plaque-temp">{sceneState.outdoorTempLabel}</span>
          <span className="fjord-plaque-sep" aria-hidden="true">·</span>
          <span className="fjord-plaque-time">{sceneState.clockTime}</span>
        </div>

        {/* Tap-to-peek 90s wooden pixel tooltip */}
        {peek && (
          <div
            className="fjord-peek"
            style={{ left: `${peek.xPct}%`, top: `${peek.yPct}%` }}
            onClick={(e) => {
              e.stopPropagation();
              setPeek(null);
            }}
          >
            <strong>{peek.title}</strong>
            {peek.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        )}

        {/* Discreet bottom-left prototype sandbox trigger so you can test weather/truck/prices/seasons right on the iPad */}
        <div className="fjord-controls" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`fjord-pill-btn ${presetKey || seasonOverride ? "fjord-pill-btn--active" : ""}`}
            onClick={() => setSandboxOpen((open) => !open)}
          >
            {presetKey || seasonOverride ? `Demo · ${SEASON_LABELS_DA[sceneState.season]}` : "✦ Test scenarier"}
          </button>
          {onFlipToClassic && (
            <button type="button" className="fjord-pill-btn" onClick={onFlipToClassic}>
              Vis tal-kort
            </button>
          )}
        </div>

        {sandboxOpen && (
          <div className="fjord-sandbox-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="fjord-sandbox-header">
              <strong>Afprøv Fjord-scenarier</strong>
              <button type="button" onClick={() => setSandboxOpen(false)} aria-label="Luk">✕</button>
            </div>
            <div className="fjord-season-chips" role="group" aria-label="Vælg årstid">
              <button
                type="button"
                className={seasonOverride === null ? "active" : ""}
                onClick={() => setSeasonOverride(null)}
              >
                Auto
              </button>
              {ALL_SEASONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={seasonOverride === s ? "active" : ""}
                  onClick={() => setSeasonOverride(s)}
                >
                  {SEASON_LABELS_DA[s]}
                </button>
              ))}
            </div>
            <div className="fjord-sandbox-list">
              <button
                type="button"
                className={presetKey === null ? "active" : ""}
                onClick={() => {
                  setPresetKey(null);
                  setSeasonOverride(null);
                }}
              >
                Live Nexus-data ({SEASON_LABELS_DA[liveState.season]} · Strøm, Vejr, MELCloud & Affald)
              </button>
              {Object.entries(SANDBOX_PRESETS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  className={presetKey === key ? "active" : ""}
                  onClick={() => {
                    setPresetKey(key);
                    setSeasonOverride(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <small>Tryk på fyrtårnet, de 7 lygter, møllerne, huset, skraldebilen eller fjorden for at smugkigge på tallene.</small>
          </div>
        )}
      </div>
    </div>
  );
}
