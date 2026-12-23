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
  DEFAULT_SCENE_FAMILY,
  describeSlot,
  deriveLiveFjordSceneState,
  SANDBOX_PRESETS,
  SEASON_LABELS_DA,
  VIGNETTE_LABELS_DA,
  WAVE_MODE_LABELS_DA,
  waveModeForWind,
} from "./fjordSceneModel";
import type {
  CalendarEventsPayload,
  DanishHoliday,
  FjordSceneState,
  FjordSeason,
  PriceBand,
  VignetteKind,
  WaveMode,
} from "./fjordSceneModel";
import { drawFjordWaterWaves, drawWoodshedPricePlaques } from "./fjordWaterAndPrices";
import {
  drawDannebrogFlagpole,
  drawHolidayExtras,
  drawJulelysGarland,
  drawPixelResident,
  drawReindeerSleigh,
  drawSantaInChimney,
  drawWindowResidentSilhouette,
  drawYardSnowman,
} from "./fjordSprites";
import type { FjordSpriteBank } from "./fjordSprites";

const SCENE_W = 1344;
const SCENE_H = 756;

const SEASON_PLATES: Record<FjordSeason, string> = {
  spring: "/scenes/fjord-cottage/spring-base.jpg",
  summer: "/scenes/fjord-cottage/summer-base.jpg",
  autumn: "/scenes/fjord-cottage/autumn-base.jpg",
  winter_dry: "/scenes/fjord-cottage/winter-dry-base.jpg",
  winter: "/scenes/fjord-cottage/winter-base.jpg",
};

const ALL_SEASONS: ReadonlyArray<FjordSeason> = ["spring", "summer", "autumn", "winter_dry", "winter"];
const ALL_WAVE_MODES: ReadonlyArray<WaveMode> = ["calm", "breeze", "fresh", "gale"];
const ALL_VIGNETTES: ReadonlyArray<VignetteKind> = [
  "firewood_run",
  "bin_duty",
  "fjord_stroll",
  "snowman_play",
  "birthday_flag",
];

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
type ActiveVignette = { kind: VignetteKind; elapsed: number; duration: number };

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

function chooseNaturalVignette(st: FjordSceneState): VignetteKind {
  if (st.holidays.includes("birthday")) return "birthday_flag";
  if (st.waste.stage === "day_before") return "bin_duty";
  if (st.currentPrice.band === "high" || st.next7Hours.slice(0, 2).some((h) => h.band === "high")) {
    return "firewood_run";
  }
  if (st.season === "winter" && (st.outdoorTempC === null || st.outdoorTempC <= 2)) {
    return "snowman_play";
  }
  return "fjord_stroll";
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

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-3, -bladeLength - 1, 7, bladeLength + 2);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(-2, -bladeLength, 5, bladeLength);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(-1, -bladeLength, 2, Math.round(bladeLength * 0.8));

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

  ctx.fillStyle = "#334155";
  ctx.fillRect(-5, -5, 10, 10);
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(-3, -3, 6, 6);
  ctx.restore();
}

/**
 * Gentle 24-hour sky rhythm tint so midday brightens and deep night settles into calm dark indigo.
 * The base plates are painted at twilight (~16:30 winter / ~21:30 summer), so twilight needs ~0 tint.
 */
function apply24HourSkyWash(ctx: CanvasRenderingContext2D, hourFloat: number, season: FjordSeason) {
  // Deep night: 22:30 -> 05:30
  let nightStrength = 0;
  if (hourFloat >= 22 || hourFloat < 5.5) {
    if (hourFloat >= 22) nightStrength = Math.min(1, (hourFloat - 22) / 1.5);
    else if (hourFloat < 4) nightStrength = 1;
    else nightStrength = Math.max(0, (5.5 - hourFloat) / 1.5);
  }
  if (season === "summer") nightStrength *= 0.45; // Danish "lyse nætter" stay luminous!

  if (nightStrength > 0.02) {
    ctx.save();
    ctx.fillStyle = `rgba(6, 11, 28, ${(nightStrength * 0.34).toFixed(3)})`;
    ctx.fillRect(0, 0, SCENE_W, SCENE_H);
    // Crisp pixel stars twinkling in upper sky at night
    ctx.fillStyle = `rgba(254, 249, 195, ${(nightStrength * 0.75).toFixed(2)})`;
    const stars = [
      [88, 42], [192, 28], [342, 54], [468, 36], [595, 64], [732, 34], [912, 52], [1105, 40],
    ];
    for (const [sx, sy] of stars) {
      ctx.fillRect(sx, sy, 3, 3);
    }
    ctx.restore();
    return;
  }

  // Crisp Nordic daylight lift: 09:00 -> 15:30
  if (hourFloat >= 8.5 && hourFloat <= 16.5) {
    const mid = 12.5;
    const dist = Math.abs(hourFloat - mid) / 4;
    const dayBoost = Math.max(0, 1 - dist) * 0.14;
    if (dayBoost > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const dg = ctx.createLinearGradient(0, 0, 0, 520);
      dg.addColorStop(0, `rgba(186, 230, 253, ${dayBoost.toFixed(3)})`);
      dg.addColorStop(1, `rgba(254, 243, 199, ${(dayBoost * 0.45).toFixed(3)})`);
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, SCENE_W, SCENE_H);
      ctx.restore();
    }
  }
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
  const [waveOverride, setWaveOverride] = useState<WaveMode | null>(null);
  const [holidayOverride, setHolidayOverride] = useState<DanishHoliday | null>(null);
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [peek, setPeek] = useState<PeekBubble | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seasonImgsRef = useRef<Partial<Record<FjordSeason, HTMLImageElement>>>({});
  const truckImgRef = useRef<HTMLImageElement | null>(null);
  const spriteBankRef = useRef<FjordSpriteBank>({});
  const stateRef = useRef<FjordSceneState | null>(null);
  const waveOverrideRef = useRef<WaveMode | null>(null);
  const vignetteRef = useRef<ActiveVignette | null>(null);
  const santaVisibleRef = useRef(false);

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
    const base: FjordSceneState =
      presetKey && SANDBOX_PRESETS[presetKey]
        ? {
            ...SANDBOX_PRESETS[presetKey].state,
            clockTime: liveState.clockTime,
            clockDate: liveState.clockDate,
            family: liveState.family,
          }
        : liveState;
    const withSeason = seasonOverride ? { ...base, season: seasonOverride } : base;
    if (!holidayOverride) return withSeason;
    const mergedHolidays = Array.from(
      new Set<DanishHoliday>([
        ...withSeason.holidays,
        holidayOverride,
        ...(holidayOverride === "santa_chimney" ? (["jul"] as DanishHoliday[]) : []),
      ]),
    );
    const bNames =
      holidayOverride === "birthday" && withSeason.birthdayNames.length === 0
        ? [withSeason.family[2]?.name || "Fødselar"]
        : withSeason.birthdayNames;
    return { ...withSeason, holidays: mergedHolidays, birthdayNames: bNames };
  }, [presetKey, seasonOverride, holidayOverride, liveState]);

  stateRef.current = sceneState;
  waveOverrideRef.current = waveOverride;

  function triggerVignette(kind: VignetteKind) {
    vignetteRef.current = { kind, elapsed: 0, duration: 22 };
  }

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
    const spriteFiles: Array<[keyof FjordSpriteBank, string]> = [
      ["santa", "/scenes/fjord-cottage/santa-chimney.png"],
      ["sleigh", "/scenes/fjord-cottage/reindeer-sleigh.png"],
      ["snowman", "/scenes/fjord-cottage/snowman.png"],
      ["adult1", "/scenes/fjord-cottage/adult-1.png"],
      ["adult2", "/scenes/fjord-cottage/adult-2.png"],
      ["child", "/scenes/fjord-cottage/child.png"],
    ];
    for (const [key, url] of spriteFiles) {
      const im = new Image();
      im.src = url;
      im.onload = () => {
        spriteBankRef.current[key] = im;
      };
    }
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

    // Gentle 2.4-second cross-fade tracker between seasonal plates
    let displayedSeason: FjordSeason = stateRef.current?.season ?? "winter";
    let previousSeason: FjordSeason | null = null;
    let fadeProgress = 1;
    let nextAutoVignetteCountdown = 14; // First surprise vignette 14s after opening, then every ~150s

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

      // Gentle 2.4s seasonal plate cross-fade
      if (st && st.season !== displayedSeason) {
        previousSeason = displayedSeason;
        displayedSeason = st.season;
        fadeProgress = 0;
      }
      if (fadeProgress < 1) {
        fadeProgress = Math.min(1, fadeProgress + dt / 2.4);
      }

      const targetPlate = seasonImgsRef.current[displayedSeason] ?? seasonImgsRef.current.winter;
      const prevPlate = previousSeason ? seasonImgsRef.current[previousSeason] : null;

      if (prevPlate && targetPlate && fadeProgress < 1) {
        ctx.globalAlpha = 1;
        ctx.drawImage(prevPlate, 0, 0, SCENE_W, SCENE_H);
        // Smooth cubic ease-in-out cross-fade
        const eased = fadeProgress < 0.5 ? 2 * fadeProgress * fadeProgress : 1 - Math.pow(-2 * fadeProgress + 2, 2) / 2;
        ctx.globalAlpha = eased;
        ctx.drawImage(targetPlate, 0, 0, SCENE_W, SCENE_H);
        ctx.globalAlpha = 1;
      } else if (targetPlate) {
        ctx.drawImage(targetPlate, 0, 0, SCENE_W, SCENE_H);
      } else {
        ctx.fillStyle = "#172038";
        ctx.fillRect(0, 0, SCENE_W, SCENE_H);
      }

      if (!st) {
        rafId = window.requestAnimationFrame(render);
        return;
      }

      // Gentle 24-hour sky rhythm wash
      apply24HourSkyWash(ctx, st.dayHourFloat, st.season);

      // 1. SPLIT-HORIZON WEATHER (+3..+6h) behind the lighthouse
      if (st.horizonWeather.sky === "overcast" || st.horizonWeather.sky === "storm") {
        const horizonGrad = ctx.createRadialGradient(260, 120, 40, 290, 160, 520);
        const alpha = st.horizonWeather.sky === "storm" ? 0.46 : 0.28;
        horizonGrad.addColorStop(0, `rgba(15, 23, 42, ${alpha})`);
        horizonGrad.addColorStop(0.58, `rgba(30, 41, 59, ${alpha * 0.55})`);
        horizonGrad.addColorStop(1, "rgba(30, 41, 59, 0)");
        ctx.fillStyle = horizonGrad;
        ctx.fillRect(0, 0, 820, 410);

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
            ctx.fillStyle =
              st.horizonWeather.precip === "rain" ? "rgba(147, 197, 253, 0.42)" : "rgba(241, 245, 249, 0.55)";
            ctx.fillRect(
              Math.round(p.x),
              Math.round(p.y),
              st.horizonWeather.precip === "rain" ? 2 : 3,
              st.horizonWeather.precip === "rain" ? 9 : 3,
            );
          }
        }
      }

      // Reindeer sleigh high in the twilight sky during Jul!
      if (st.holidays.includes("jul")) {
        drawReindeerSleigh(ctx, tSec, spriteBankRef.current);
      }

      // 2. 4-STAGE AMIGA PIXEL FJORD WATER ENGINE (Calm / Breeze / Fresh / Gale)
      const beamBand = BAND_RGB[st.currentPrice.band];
      const effectiveWaveMode = waveOverrideRef.current ?? waveModeForWind(st.foregroundWeather.windMs);
      drawFjordWaterWaves(ctx, targetPlate, effectiveWaveMode, beamBand.rgb, tSec);

      // 3. HISTORIC USAGE WINDMILLS
      rearAngle += ((st.rearWindmill.rpm * Math.PI * 2) / 60) * dt;
      frontAngle += ((st.frontWindmill.rpm * Math.PI * 2) / 60) * dt;
      drawPixelRotor(ctx, 360, 232, 43, rearAngle, st.rearWindmill.band);
      drawPixelRotor(ctx, 143, 162, 74, frontAngle, st.frontWindmill.band);

      // 4. LIGHTHOUSE HERE-AND-NOW PRICE BEAM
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

      // 5. COTTAGE COMFORT GLOW, SUBTLE INDOOR FAMILY PRESENCE & SANTA / CHIMNEY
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
        ctx.fillStyle = st.cottage.comfort === "cool" ? "rgba(56, 189, 248, 0.22)" : "rgba(15, 23, 42, 0.38)";
        for (const win of windows) {
          ctx.beginPath();
          ctx.arc(win.x, win.y, win.r * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Always somebody subtly visible inside the cozy living-room window (switches window gently over the day)
      const activeWinIdx = Math.floor(tSec / 45) % 2 === 0 ? 4 : 2;
      drawWindowResidentSilhouette(ctx, windows[activeWinIdx].x, windows[activeWinIdx].y + 8, tSec, false);
      // During Jul, a tiny julenisse peeks out of the upper hayloft gable window!
      if (st.holidays.includes("jul")) {
        drawWindowResidentSilhouette(ctx, 1032, 360, tSec + 1.5, true);
        drawJulelysGarland(ctx, tSec);
      }

      // Fat Guy in Chimney (Dec 23–26) vs normal chimney smoke!
      let santaStuckNow = false;
      if (st.holidays.includes("santa_chimney")) {
        santaStuckNow = drawSantaInChimney(ctx, tSec, spriteBankRef.current);
      }
      santaVisibleRef.current = santaStuckNow;

      if (st.cottage.chimneyActive && !santaStuckNow) {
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

      // 6. 7 WOODSHED STORM LANTERNS = NEXT 7 HOURS ELECTRICITY PRICES
      WOODSHED_HOOKS.forEach((hook, idx) => {
        const slot = st.next7Hours[idx] ?? { hourLabel: `+${idx + 1}t`, dkkPerKwh: null, band: "low" as PriceBand };
        const palette = BAND_RGB[slot.band];
        const flicker = 0.92 + Math.sin(tSec * 3.3 + idx * 1.7) * 0.08;
        const lx = hook.x;
        const ly = hook.y + 13;

        ctx.fillStyle = "#181310";
        ctx.fillRect(lx - 6, ly - 10, 12, 3);
        ctx.fillRect(lx - 4, ly - 12, 8, 2);
        ctx.fillRect(lx - 7, ly + 7, 14, 3);
        ctx.fillRect(lx - 6, ly - 7, 2, 14);
        ctx.fillRect(lx + 4, ly - 7, 2, 14);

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

        ctx.fillStyle = palette.core;
        ctx.fillRect(lx - 4, ly - 6, 8, 12);
      });

      // 6b. WIFE-APPROVED DIEGETIC HOUR & 1-DECIMAL KR CHALK PLAQUES ON WOODSHED + LIGHTHOUSE!
      drawWoodshedPricePlaques(ctx, WOODSHED_HOOKS, st.next7Hours, st.currentPrice);

      // 7. HOLIDAY EXTRAS, WINTER SNOWMAN (only when snow is actually on the ground!) & BIRTHDAY DANNEBROG FLAGPOLE
      if (st.season === "winter") {
        drawYardSnowman(ctx, spriteBankRef.current);
      }
      if (st.holidays.includes("birthday")) {
        drawDannebrogFlagpole(ctx, tSec, st.foregroundWeather.windMs);
      }
      drawHolidayExtras(ctx, st.holidays, tSec);

      // 8. FAMILY OF 3 — AMBIENT PRESENCE + JOHNNY CASTAWAY DATA-DRIVEN VIGNETTES!
      const fam = st.family.length >= 3 ? st.family : DEFAULT_SCENE_FAMILY;
      const isCold = st.season === "winter" || st.season === "winter_dry" || (st.outdoorTempC !== null && st.outdoorTempC < 5);

      if (!vignetteRef.current) {
        nextAutoVignetteCountdown -= dt;
        if (nextAutoVignetteCountdown <= 0) {
          vignetteRef.current = { kind: chooseNaturalVignette(st), elapsed: 0, duration: 22 };
          nextAutoVignetteCountdown = 135 + Math.random() * 65;
        }
      }

      if (vignetteRef.current) {
        const vig = vignetteRef.current;
        vig.elapsed += dt;
        const p = Math.min(1, vig.elapsed / vig.duration);
        const doorX = 735;
        const doorY = 566;

        if (vig.kind === "firewood_run") {
          // Adult 1 walks from front door (735,566) -> woodshed bay #2 (1020,624), loads logs, walks home!
          let x = doorX;
          let y = doorY;
          let facing: 1 | -1 = 1;
          let walk = 0;
          let carrying: "none" | "logs" = "none";
          if (p < 0.36) {
            const t = p / 0.36;
            x = doorX + (1020 - doorX) * t;
            y = doorY + (624 - doorY) * t;
            facing = 1;
            walk = tSec * 8;
          } else if (p < 0.62) {
            x = 1020;
            y = 624;
            facing = 1;
            walk = Math.sin(tSec * 5) * 0.4;
            carrying = p > 0.48 ? "logs" : "none";
          } else {
            const t = (p - 0.62) / 0.38;
            x = 1020 + (doorX - 1020) * t;
            y = 624 + (doorY - 624) * t;
            facing = -1;
            walk = tSec * 7.5;
            carrying = "logs";
          }
          drawPixelResident(ctx, { x, y, member: fam[0], facing, walkPhase: walk, carrying, winterHat: isCold, sprites: spriteBankRef.current });
        } else if (vig.kind === "bin_duty") {
          // Adult 2 walks from door (735,566) -> garden gate bins (525,605), pauses waving at truck, walks back
          let x = doorX;
          let y = doorY;
          let facing: 1 | -1 = -1;
          let walk = 0;
          let waving = false;
          if (p < 0.38) {
            const t = p / 0.38;
            x = doorX + (528 - doorX) * t;
            y = doorY + (604 - doorY) * t;
            facing = -1;
            walk = tSec * 8;
          } else if (p < 0.64) {
            x = 528;
            y = 604;
            facing = -1;
            waving = true;
            walk = tSec * 3;
          } else {
            const t = (p - 0.64) / 0.36;
            x = 528 + (doorX - 528) * t;
            y = 604 + (doorY - 604) * t;
            facing = 1;
            walk = tSec * 8;
          }
          drawPixelResident(ctx, { x, y, member: fam[1], facing, walkPhase: walk, waving, winterHat: isCold, sprites: spriteBankRef.current });
        } else if (vig.kind === "snowman_play") {
          // Child runs out to yard snowman (622, 602), hops & waves!
          let x = doorX;
          let y = doorY;
          let facing: 1 | -1 = -1;
          let walk = 0;
          let waving = false;
          if (p < 0.25) {
            const t = p / 0.25;
            x = doorX + (642 - doorX) * t;
            y = doorY + (602 - doorY) * t;
            facing = -1;
            walk = tSec * 10;
          } else if (p < 0.78) {
            x = 642 + Math.sin(tSec * 2.2) * 8;
            y = 602;
            facing = -1;
            waving = true;
            walk = tSec * 6;
          } else {
            const t = (p - 0.78) / 0.22;
            x = 642 + (doorX - 642) * t;
            y = 602 + (doorY - 602) * t;
            facing = 1;
            walk = tSec * 10;
          }
          drawPixelResident(ctx, { x, y, member: fam[2], facing, walkPhase: walk, waving, winterHat: true, sprites: spriteBankRef.current });
        } else if (vig.kind === "birthday_flag") {
          // All 3 family members gather by the Dannebrog flagpole waving handheld flags!
          const fadeWalk = p < 0.2 ? p / 0.2 : p > 0.82 ? (1 - p) / 0.18 : 1;
          fam.forEach((m, idx) => {
            const targetX = 576 + idx * 38;
            const targetY = 596 + idx * 6;
            const x = doorX + (targetX - doorX) * fadeWalk;
            const y = doorY + (targetY - doorY) * fadeWalk;
            drawPixelResident(ctx, {
              x,
              y,
              member: m,
              facing: fadeWalk < 1 && p > 0.82 ? 1 : -1,
              walkPhase: fadeWalk < 1 ? tSec * 8 + idx : tSec * 3 + idx,
              carrying: "flag",
              waving: fadeWalk === 1,
              winterHat: isCold,
              sprites: spriteBankRef.current,
            });
          });
        } else {
          // fjord_stroll: All 3 stroll down the cobblestone lane overlook (350..420, 560) admiring the lighthouse
          const walkOut = p < 0.3 ? p / 0.3 : p > 0.72 ? (1 - p) / 0.28 : 1;
          fam.forEach((m, idx) => {
            const targetX = 368 + idx * 36;
            const targetY = 556 + idx * 10;
            const x = 515 + (targetX - 515) * walkOut;
            const y = 605 + (targetY - 605) * walkOut;
            drawPixelResident(ctx, {
              x,
              y,
              member: m,
              facing: walkOut < 1 && p > 0.72 ? 1 : -1,
              walkPhase: walkOut < 1 ? tSec * 7.5 + idx : 0,
              carrying: idx === 0 ? "mug" : "none",
              waving: walkOut === 1 && idx === 2,
              winterHat: isCold,
              sprites: spriteBankRef.current,
            });
          });
        }

        if (vig.elapsed >= vig.duration) {
          vignetteRef.current = null;
        }
      } else if (st.foregroundWeather.precip === "none" && st.dayHourFloat >= 7 && st.dayHourFloat <= 22.5) {
        // Subtle calm outdoor presence when no vignette is playing & weather is dry:
        // One resident enjoys a quiet cup of coffee by the front doorstep / garden wall!
        const whoIdx = Math.floor(tSec / 90) % 3;
        drawPixelResident(ctx, {
          x: 696,
          y: 580,
          member: fam[whoIdx],
          facing: -1,
          walkPhase: 0,
          carrying: whoIdx === 2 ? "none" : "mug",
          waving: false,
          winterHat: isCold,
          sprites: spriteBankRef.current,
        });
      }

      // 9. GARBAGE TRUCK CHOREOGRAPHY
      if (st.waste.stage !== "away" && truckImgRef.current) {
        const isMorning = st.waste.stage === "pickup_morning";
        const tx = isMorning ? 205 : 68;
        const ty = isMorning ? 488 : 446;
        const tw = isMorning ? 275 : 220;
        const th = Math.round(tw * (493 / 713));

        ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
        ctx.beginPath();
        ctx.ellipse(tx + tw * 0.5, ty + th * 0.86, tw * 0.44, th * 0.16, 0.16, 0, Math.PI * 2);
        ctx.fill();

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

        st.waste.badgeColors.slice(0, 2).forEach((col, bIdx) => {
          const binX = 486 + bIdx * 24;
          const binY = 582 + bIdx * 5;
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(binX - 1, binY - 1, 20, 34);
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(binX + 1, binY + 4, 16, 27);
          ctx.fillStyle = "#334155";
          ctx.fillRect(binX + 3, binY + 6, 4, 23);
          ctx.fillStyle = col;
          ctx.fillRect(binX - 1, binY, 20, 5);
        });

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

      // 10. FOREGROUND WEATHER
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

          ctx.fillStyle = isRain ? "rgba(186, 230, 253, 0.55)" : "rgba(255, 255, 255, 0.85)";
          ctx.fillRect(Math.round(p.x), Math.round(p.y), isRain ? 2 : p.size, isRain ? 14 : p.size);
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

    // 0. Santa stuck in the chimney! (x: 785..875, y: 125..245)
    if (sceneState.holidays.includes("santa_chimney") && sx >= 780 && sx <= 880 && sy >= 120 && sy <= 255) {
      setPeek({
        id: "santa",
        xPct: 62,
        yPct: 18,
        title: "🎅 Ho-ho-hovsa!!",
        lines: [
          "Julemanden sidder fast i skorstenen!",
          `Varmepumpen holder ${sceneState.cottage.roomTempLabel} i stuen.`,
        ],
      });
      return;
    }

    // 0b. Birthday Dannebrog Flagpole (x: 525..645, y: 340..585)
    if (sceneState.holidays.includes("birthday") && sx >= 525 && sx <= 645 && sy >= 340 && sy <= 585) {
      setPeek({
        id: "birthday",
        xPct: 44,
        yPct: 44,
        title: "🇩🇰 Tillykke med fødselsdagen!",
        lines: [
          sceneState.birthdayNames.join(" & "),
          "Dannebrog er hejst ved fjordhytten hele dagen.",
        ],
      });
      return;
    }

    // 1. Woodshed 7 hourly lanterns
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

    // 2. Garbage truck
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

    // 3. Lighthouse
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

    // 4. Windmills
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

    // 5. Cottage, family & MELCloud
    if (sx >= 575 && sx <= 945 && sy >= 195 && sy <= 625) {
      setPeek({
        id: "cottage",
        xPct: 58,
        yPct: 40,
        title: `Fjordhytten (${sceneState.family.map((f) => f.name).join(", ")})`,
        lines: [
          `Varmepumpe (${sceneState.cottage.statusLabel}): Stue ${sceneState.cottage.roomTempLabel} · Tank ${sceneState.cottage.tankTempLabel}`,
          `Ude: ${sceneState.outdoorTempLabel}`,
        ],
      });
      return;
    }

    // 6. Sky / Fjord water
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
          {sceneState.holidays.includes("birthday") && <span className="fjord-plaque-tag">HURRA</span>}
          {sceneState.holidays.includes("santa_chimney") && <span className="fjord-plaque-tag">JUL</span>}
          <span className="fjord-plaque-temp">{sceneState.outdoorTempLabel}</span>
          <span className="fjord-plaque-sep" aria-hidden="true">·</span>
          <span className="fjord-plaque-time">{sceneState.clockTime}</span>
        </div>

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

        <div className="fjord-controls" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`fjord-pill-btn ${presetKey || seasonOverride || holidayOverride || waveOverride ? "fjord-pill-btn--active" : ""}`}
            onClick={() => setSandboxOpen((open) => !open)}
          >
            {presetKey || seasonOverride || holidayOverride || waveOverride
              ? `Demo · ${SEASON_LABELS_DA[sceneState.season]}${waveOverride ? ` · ${WAVE_MODE_LABELS_DA[waveOverride]}` : ""}`
              : "✦ Scenarier & Easter eggs"}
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
              <strong>Scenarier, Familie &amp; Højtider</strong>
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

            <div className="fjord-season-chips" role="group" aria-label="Vælg bølge-tilstand på fjorden">
              <button
                type="button"
                className={waveOverride === null ? "active" : ""}
                onClick={() => setWaveOverride(null)}
              >
                Auto bølger
              </button>
              {ALL_WAVE_MODES.map((wm) => (
                <button
                  key={wm}
                  type="button"
                  className={waveOverride === wm ? "active" : ""}
                  onClick={() => setWaveOverride(wm)}
                >
                  {WAVE_MODE_LABELS_DA[wm]}
                </button>
              ))}
            </div>

            <div className="fjord-chip-wrap" role="group" aria-label="Højtider og Easter eggs">
              {(
                [
                  [null, "Auto højtid"],
                  ["santa_chimney", "🎅 Julemand"],
                  ["birthday", "🇩🇰 Fødselsdag"],
                  ["nytaar", "🎆 Nytår"],
                  ["sankthans", "🔥 Sankt Hans"],
                  ["paaske", "🐣 Påske"],
                  ["fastelavn", "🐈‍⬛ Fastelavn"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={label}
                  type="button"
                  className={holidayOverride === key ? "active" : ""}
                  onClick={() => setHolidayOverride(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="fjord-chip-wrap" role="group" aria-label="Afspil Johnny Castaway familie-scene">
              {ALL_VIGNETTES.map((v) => (
                <button key={v} type="button" onClick={() => triggerVignette(v)}>
                  ▶ {VIGNETTE_LABELS_DA[v]}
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
                  setWaveOverride(null);
                  setHolidayOverride(null);
                }}
              >
                Live Nexus-data ({SEASON_LABELS_DA[liveState.season]} · i dag)
              </button>
              {Object.entries(SANDBOX_PRESETS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  className={presetKey === key ? "active" : ""}
                  onClick={() => {
                    setPresetKey(key);
                    setSeasonOverride(null);
                    setWaveOverride(null);
                    setHolidayOverride(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <small>Navne, jakkefarver og fødselsdage sættes under Indstillinger → Familie &amp; fødselsdage (samt automatisk fra iCal).</small>
          </div>
        )}
      </div>
    </div>
  );
}
