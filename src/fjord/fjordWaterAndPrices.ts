import type { HourlyPriceSlot, WaveMode } from "./fjordSceneModel";

const LEFT_FJORD_POLYGON: ReadonlyArray<[number, number]> = [
  [0, 422],
  [120, 421],
  [280, 417],
  [380, 405],
  [446, 401],
  [460, 401],
  [502, 401],
  [605, 386],
  [596, 425],
  [580, 470],
  [485, 488],
  [350, 496],
  [215, 498],
  [120, 478],
  [0, 463],
];

const RIGHT_FJORD_POLYGON: ReadonlyArray<[number, number]> = [
  [1098, 362],
  [1344, 362],
  [1344, 432],
  [1156, 430],
];

const HEADLAND_ROCK_SHORE: ReadonlyArray<[number, number]> = [
  [24, 421],
  [84, 420],
  [146, 420],
  [210, 419],
  [272, 416],
  [334, 409],
  [396, 403],
  [474, 399], // little offshore skerry rock!
];

function clipFjordWater(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  LEFT_FJORD_POLYGON.forEach(([x, y], idx) => {
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();

  RIGHT_FJORD_POLYGON.forEach(([x, y], idx) => {
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
}

/**
 * Draw an organic undulating pixel wave train (never a straight ruler bar!) with dark shadow trough + highlighted crest.
 */
function drawUndulatingWaveTrain(
  ctx: CanvasRenderingContext2D,
  startX: number,
  baseY: number,
  length: number,
  waveAmp: number,
  phase: number,
  troughColor: string,
  ridgeColor: string,
) {
  const step = 4;
  for (let dx = 0; dx < length; dx += step) {
    const u = dx / length;
    const taper = Math.sin(u * Math.PI); // tapers smoothly at both ends!
    const curveY = Math.round(Math.sin(u * Math.PI * 2.2 + phase) * waveAmp * taper);
    const thick = taper > 0.45 ? 3 : 2;
    ctx.fillStyle = troughColor;
    ctx.fillRect(Math.round(startX + dx), Math.round(baseY + curveY + 2), step, thick);
    ctx.fillStyle = ridgeColor;
    ctx.fillRect(Math.round(startX + dx), Math.round(baseY + curveY), step, 2);
  }
}

/**
 * Draw a breaking Amiga pixel whitecap crest (curved stepped foam cap + trailing turquoise wash + spindrift).
 */
function drawBreakingWhitecap(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  width: number,
  life: number, // 0..1
  isGale: boolean,
) {
  const alpha = Math.sin(life * Math.PI);
  if (alpha <= 0.06 || width < 8) return;

  const half = Math.round(width / 2);
  const step = 3;

  // 1. Sub-surface icy turquoise aerated foam trail behind the crest
  ctx.fillStyle = `rgba(125, 211, 252, ${(alpha * 0.45).toFixed(2)})`;
  for (let dx = -half; dx <= half; dx += step) {
    const u = (dx + half) / width;
    const arch = Math.round(Math.sin(u * Math.PI) * (isGale ? 4 : 2.5));
    const trailH = Math.max(2, Math.round(Math.sin(u * Math.PI) * (isGale ? 5 : 3)));
    ctx.fillRect(cx + dx, cy - arch + 2, step, trailH);
  }

  // 2. Crisp bright foaming white ridge arching up in the middle
  ctx.fillStyle = `rgba(248, 250, 252, ${(alpha * 0.95).toFixed(2)})`;
  for (let dx = -half + 2; dx <= half - 2; dx += step) {
    const u = (dx + half) / width;
    const arch = Math.round(Math.sin(u * Math.PI) * (isGale ? 5 : 3));
    const crestH = u > 0.3 && u < 0.75 ? (isGale ? 3 : 2) : 2;
    ctx.fillRect(cx + dx, cy - arch, step, crestH);
  }

  // 3. Tumbling lip & wind-blown spray droplets on Gale!
  if (isGale) {
    const drift = Math.round(life * 14);
    ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.9).toFixed(2)})`;
    ctx.fillRect(cx + 2 + Math.round(drift * 0.3), cy - 7, 5, 2);
    ctx.fillRect(cx + half + 3 + drift, cy - 4, 3, 2);
    ctx.fillRect(cx + half + 9 + drift, cy - 2, 2, 2);
  }
}

/**
 * 4-Stage 1990s Amiga Pixel Fjord Water Engine:
 * - `calm`:   Mirror-still base reflection with subtle 1px slow breathing light shimmer.
 * - `breeze`: Real 2px pixel-scanline sine displacement of the water & lighthouse reflection + curved dark/light swell trains.
 * - `fresh`:  Stronger multi-harmonic water scanline warp + rolling swells + rhythmic curved shoreline surf + foaming whitecaps.
 * - `gale`:   Full choppy Kattegat! Fractured reflections, deep storm swells, arched foaming whitecaps (skumtoppe) & crashing rock spray.
 */
export function drawFjordWaterWaves(
  ctx: CanvasRenderingContext2D,
  sourcePlate: HTMLImageElement | null | undefined,
  mode: WaveMode,
  beamRgb: [number, number, number],
  tSec: number,
) {
  ctx.save();
  clipFjordWater(ctx);

  // 1. Scanline Pixel Displacement of the painted fjord water (softly feathered near top horizon y=386..406 so zero hard seams!)
  if (sourcePlate && sourcePlate.complete && sourcePlate.naturalWidth > 0 && mode !== "calm") {
    const stripH = 2;
    const amp = mode === "breeze" ? 2.6 : mode === "fresh" ? 5.6 : 9.5;
    const speed = mode === "breeze" ? 2.4 : mode === "fresh" ? 4.0 : 6.2;
    const freq = mode === "breeze" ? 0.24 : mode === "fresh" ? 0.33 : 0.44;

    for (let y = 362; y < 500; y += stripH) {
      const leftFeather = Math.max(0, Math.min(1, (y - 388) / 24));
      const rightFeather = Math.max(0, Math.min(1, (y - 364) / 20));
      const waveVal = Math.sin(y * freq - tSec * speed) + 0.45 * Math.cos(y * (freq * 1.7) + tSec * (speed * 1.3));

      if (leftFeather > 0.02) {
        const dxL = Math.round(waveVal * amp * leftFeather);
        const syL =
          mode === "gale"
            ? Math.max(388, Math.min(496, y + Math.round(Math.sin(y * 0.65 + tSec * 6.5) * 2.5 * leftFeather)))
            : y;
        ctx.drawImage(sourcePlate, 0, syL, 610, stripH, dxL, y, 610, stripH);
      }

      if (y <= 434 && rightFeather > 0.02) {
        const dxR = Math.round(waveVal * amp * 0.75 * rightFeather);
        ctx.drawImage(sourcePlate, 1094, y, 250, stripH, 1094 + dxR, y, 250, stripH);
      }
    }

    // Feathered gradient storm-water darkening (transparent at horizon y=386 -> deeper slate in foreground!)
    if (mode === "fresh" || mode === "gale") {
      const wg = ctx.createLinearGradient(0, 386, 0, 496);
      wg.addColorStop(0, "rgba(13, 27, 46, 0)");
      wg.addColorStop(0.35, mode === "gale" ? "rgba(13, 27, 46, 0.24)" : "rgba(15, 32, 54, 0.12)");
      wg.addColorStop(1, mode === "gale" ? "rgba(10, 22, 39, 0.42)" : "rgba(15, 32, 54, 0.22)");
      ctx.fillStyle = wg;
      ctx.fillRect(0, 386, 615, 114);
    }
  }

  // 2. Colored Lighthouse Reflection Shimmer Column
  const reflRows = mode === "calm" ? 12 : 16;
  for (let r = 0; r < reflRows; r += 1) {
    const wy = 420 + r * 4.5;
    const spread = mode === "calm" ? 1.5 : mode === "breeze" ? 5 : mode === "fresh" ? 11 : 19;
    const spd = mode === "calm" ? 1.4 : mode === "breeze" ? 2.8 : mode === "fresh" ? 4.8 : 7.4;
    const jitter = Math.round(Math.sin(tSec * spd + r * 1.15) * spread);
    const barW = Math.max(7, (mode === "gale" ? 20 : 28) - r);
    const alpha = (mode === "calm" ? 0.24 : 0.3) * (1 - r / (reflRows + 2));
    ctx.fillStyle = `rgba(${beamRgb[0]}, ${beamRgb[1]}, ${beamRgb[2]}, ${alpha.toFixed(3)})`;
    ctx.fillRect(Math.round(264 + jitter), Math.round(wy), barW, 2);
  }

  if (mode === "calm") {
    for (let g = 0; g < 5; g += 1) {
      const gx = 120 + g * 82;
      const gy = 428 + (g % 3) * 18;
      const pulse = (Math.sin(tSec * 1.2 + g * 1.7) + 1) * 0.5;
      if (pulse > 0.35) {
        ctx.fillStyle = `rgba(186, 230, 253, ${((pulse - 0.35) * 0.28).toFixed(2)})`;
        ctx.fillRect(gx, gy, 12, 2);
      }
    }
    ctx.restore();
    return;
  }

  // 3. Curved Undulating Swell Trains & Breaking Whitecaps
  const waveCount = mode === "breeze" ? 12 : mode === "fresh" ? 20 : 30;
  const marchSpeed = mode === "breeze" ? 16 : mode === "fresh" ? 32 : 52;
  const curveAmp = mode === "breeze" ? 1.8 : mode === "fresh" ? 3.2 : 4.8;

  for (let i = 0; i < waveCount; i += 1) {
    const seed = (i * 0.6180339) % 1;
    const rawP = ((i / waveCount) + (tSec * marchSpeed) / 520) % 1;
    const p = rawP * rawP; // perspective foreshortening
    const wy = Math.round(396 + p * 98);
    const waveLen = Math.round(28 + p * (mode === "gale" ? 76 : 52));
    const travelX = Math.round(((seed * 590 + tSec * marchSpeed * (0.55 + p * 0.75)) % 650) - 45);

    const troughCol = mode === "gale" ? "rgba(7, 15, 30, 0.72)" : "rgba(14, 27, 48, 0.48)";
    const ridgeCol = mode === "breeze" ? "rgba(148, 188, 224, 0.34)" : "rgba(168, 210, 245, 0.48)";

    drawUndulatingWaveTrain(ctx, travelX, wy, waveLen, curveAmp * (0.4 + p * 0.7), tSec * 2.4 + i, troughCol, ridgeCol);

    // Right fjord gentle curved swells
    if (i % 2 === 0) {
      const ry = Math.round(368 + p * 60);
      const rx = 1100 + Math.round((seed * 240 + tSec * marchSpeed * 0.65) % 240);
      drawUndulatingWaveTrain(ctx, rx, ry, Math.round(waveLen * 0.65), curveAmp * 0.6, tSec * 2 + i, troughCol, ridgeCol);
    }

    // Breaking Whitecaps (`fresh` and `gale`)!
    if ((mode === "fresh" || mode === "gale") && wy > 404) {
      const period = mode === "gale" ? 2.3 : 3.2;
      const dur = mode === "gale" ? 1.55 : 1.05;
      const local = (tSec + i * 0.83) % period;
      if (local < dur) {
        const life = local / dur;
        const foamW = Math.round((mode === "gale" ? 30 : 18) * (0.45 + p * 0.75));
        drawBreakingWhitecap(ctx, travelX + Math.round(waveLen * 0.48), wy - 1, foamW, life, mode === "gale");
      }
    }
  }

  // 4. Curved Shoreline Surf & Crashing Rock Spray along Headland & Skerry (`fresh` & `gale`)
  if (mode === "fresh" || mode === "gale") {
    HEADLAND_ROCK_SHORE.forEach(([rx, ry], idx) => {
      const surge = (Math.sin(tSec * (mode === "gale" ? 3.5 : 2.1) - idx * 0.9) + 1) * 0.5;
      const foamW = Math.round((mode === "gale" ? 42 : 26) * (0.45 + surge * 0.55));
      // Scalloped pixel foam hugging the uneven rocks
      for (let dx = -Math.round(foamW / 2); dx <= Math.round(foamW / 2); dx += 3) {
        const u = (dx + foamW / 2) / Math.max(1, foamW);
        const curve = Math.round(Math.sin(u * Math.PI * 2 + idx) * 1.6);
        ctx.fillStyle = `rgba(226, 242, 254, ${((0.3 + surge * 0.58) * Math.sin(u * Math.PI)).toFixed(2)})`;
        ctx.fillRect(rx + dx, ry + curve, 3, mode === "gale" ? 3 : 2);
      }

      if (mode === "gale" && surge > 0.66) {
        const sp = (surge - 0.66) / 0.34;
        ctx.fillStyle = `rgba(255, 255, 255, ${((1 - sp * 0.5) * 0.92).toFixed(2)})`;
        ctx.fillRect(rx - 7, ry - Math.round(3 + sp * 11), 4, 3);
        ctx.fillRect(rx + 2, ry - Math.round(5 + sp * 15), 3, 4);
        ctx.fillRect(rx + 10, ry - Math.round(2 + sp * 9), 3, 3);
      }
    });
  }

  ctx.restore();
}

function formatOneDecimalKr(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toFixed(1).replace(".", ",");
}

function extractShortHour(hourLabel: string): string {
  const m = hourLabel.match(/(\d{1,2})/);
  return m ? m[1].padStart(2, "0") : hourLabel;
}

/**
 * Wife-Approved Diegetic Woodshed Price & Hour Plaques!
 * Uses exact 2D perspective shear matching the woodshed's architectural vanishing lines:
 * - Upper timber beam slope: dy/dx = +19 / 348 (~+0.055)
 * - Base wood-stack sill slope: dy/dx = +34 / 348 (~+0.098)
 * And zero redundant colored bars — pure rustic chalk-on-slate & carved wood!
 */
export function drawWoodshedPricePlaques(
  ctx: CanvasRenderingContext2D,
  hooks: ReadonlyArray<{ x: number; y: number }>,
  next7Hours: ReadonlyArray<HourlyPriceSlot>,
  currentPrice: HourlyPriceSlot,
) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // A. Lighthouse "right now" weathered wood/slate sign at base of lighthouse (pure chalk/wood, no extra LED dot)
  const curText = `NU ${formatOneDecimalKr(currentPrice.dkkPerKwh)}`;
  const lhx = 276;
  const lhy = 338;
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(lhx - 34, lhy - 11, 70, 24);
  ctx.fillStyle = "#1f1610";
  ctx.fillRect(lhx - 35, lhy - 13, 70, 24);
  ctx.strokeStyle = "#8c6239";
  ctx.lineWidth = 2;
  ctx.strokeRect(lhx - 34, lhy - 12, 68, 22);

  ctx.font = '900 13.5px ui-monospace, "Courier New", monospace';
  ctx.fillStyle = "#fef3c7";
  ctx.fillText(curText, lhx, lhy);

  // B. 7 Woodshed Bays: Perspective-sheared hour tags on upper beam + chalk-slate plaques sitting flush along the wood-stack base!
  const beamShearY = 0.056;  // exact slope of upper timber beam
  const sillShearY = 0.098;  // exact slope of bottom log sill (574 -> 604 across 7 bays)

  hooks.forEach((hook, idx) => {
    const slot = next7Hours[idx];
    if (!slot) return;
    const hourDigits = extractShortHour(slot.hourLabel);
    const priceDigits = formatOneDecimalKr(slot.dkkPerKwh);

    const cx = hook.x - 1;
    // Slight foreshortening on bays closer to the cottage corner (left) vs foreground gable (right)
    const perspScale = 0.94 + (idx / 6) * 0.08;

    // 1) Carved wooden hour tag sheared flush onto the upper timber header beam
    const beamY = 456 + (cx - 984) * beamShearY;
    ctx.save();
    ctx.translate(cx, beamY);
    ctx.transform(perspScale, beamShearY * perspScale, 0, perspScale, 0, 0);

    ctx.fillStyle = "rgba(26, 17, 11, 0.9)";
    ctx.fillRect(-14, -8.5, 28, 17);
    ctx.strokeStyle = "rgba(154, 107, 59, 0.72)";
    ctx.lineWidth = 1.3;
    ctx.strokeRect(-13.5, -8, 27, 16);

    ctx.font = '800 12.5px ui-monospace, "Courier New", monospace';
    ctx.fillStyle = "#f3e3c8";
    ctx.fillText(hourDigits, 0, 0.5);
    ctx.restore();

    // 2) Clean Chalk-Slate Price Plaque sheared flush onto the bottom of each firewood stack (no colored bar!)
    const stackY = 577 + (cx - 984) * sillShearY;
    const pw = 38;
    const ph = 24;

    ctx.save();
    ctx.translate(cx, stackY);
    ctx.transform(perspScale, sillShearY * perspScale, 0, perspScale, 0, 0);

    // Subtle shadow against logs
    ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
    ctx.fillRect(-pw / 2 + 2, -ph / 2 + 2, pw, ph);

    // Dark slate body + warm weathered wood border + tiny brass nail
    ctx.fillStyle = "#181b22";
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    ctx.strokeStyle = "#855e3b";
    ctx.lineWidth = 1.8;
    ctx.strokeRect(-pw / 2 + 0.5, -ph / 2 + 0.5, pw - 1, ph - 1);

    ctx.fillStyle = "#d4a373";
    ctx.fillRect(-1, -ph / 2 + 2, 2, 2);

    // Pure warm chalk digits sheared in perspective with the shed!
    ctx.font = '900 15.5px ui-monospace, "Courier New", monospace';
    ctx.fillStyle = "#f8f4e6";
    ctx.fillText(priceDigits, 0, 1);
    ctx.restore();
  });

  ctx.restore();
}
