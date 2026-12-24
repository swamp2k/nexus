import type { FamilyMemberSetting, FamilyRole } from "../data/api-types";
import type { DanishHoliday } from "./fjordSceneModel";

export type FjordSpriteBank = {
  santa?: HTMLImageElement;
  sleigh?: HTMLImageElement;
  snowman?: HTMLImageElement;
  adult1?: HTMLImageElement;
  adult2?: HTMLImageElement;
  child?: HTMLImageElement;
};

const P = 3;

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function spriteForRole(bank: FjordSpriteBank | undefined, role: FamilyRole): { img?: HTMLImageElement; naturalFacing: 1 | -1 } {
  if (role === "adult1") return { img: bank?.adult1, naturalFacing: 1 };
  if (role === "adult2") return { img: bank?.adult2, naturalFacing: -1 };
  return { img: bank?.child, naturalFacing: -1 };
}

/**
 * Draw one of the 3 family residents using the 32-bit Amiga pixel sprite (with gentle walk bob & props).
 * Anchor `(x, y)` is ground-center between the character's boots.
 */
export function drawPixelResident(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    member: FamilyMemberSetting;
    facing: 1 | -1;
    walkPhase: number;
    carrying?: "none" | "logs" | "flag" | "mug";
    waving?: boolean;
    winterHat?: boolean;
    sprites?: FjordSpriteBank;
  },
) {
  const { x, y, member, facing, walkPhase, carrying = "none", sprites } = opts;
  const isChild = member.role === "child";
  const targetH = isChild ? 56 : 74;
  const { img, naturalFacing } = spriteForRole(sprites, member.role);

  const bob = walkPhase === 0 ? 0 : Math.abs(Math.cos(walkPhase)) * 3.2;
  const tilt = walkPhase === 0 ? 0 : Math.sin(walkPhase) * 0.055;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));

  // Soft ground shadow
  ctx.fillStyle = "rgba(15, 23, 42, 0.38)";
  ctx.beginPath();
  ctx.ellipse(0, 1, isChild ? 14 : 17, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -Math.round(bob));
  ctx.rotate(tilt);

  if (img && img.complete && img.naturalWidth > 0) {
    const scale = targetH / img.naturalHeight;
    const drawW = Math.round(img.naturalWidth * scale);
    const drawH = Math.round(targetH);
    ctx.save();
    if (facing !== naturalFacing) ctx.scale(-1, 1);
    ctx.drawImage(img, Math.round(-drawW / 2), -drawH, drawW, drawH);
    ctx.restore();
  } else {
    // Minimal fallback while PNG loads
    px(ctx, -9, -targetH + 10, 18, targetH - 10, member.coatColor || "#b45309");
  }

  // Carried props layered cleanly in front of the character
  ctx.scale(facing, 1);
  if (carrying === "logs") {
    px(ctx, 3, -34, 16, 6, "#451a03");
    px(ctx, 5, -39, 15, 6, "#78350f");
    px(ctx, 16, -33, 4, 5, "#d97706");
  } else if (carrying === "flag") {
    px(ctx, 9, -targetH - 12, 3, 38, "#e2e8f0");
    px(ctx, 12, -targetH - 12, 18, 13, "#dc2626");
    px(ctx, 17, -targetH - 12, 3, 13, "#ffffff");
    px(ctx, 12, -targetH - 7, 18, 3, "#ffffff");
  } else if (carrying === "mug") {
    px(ctx, 8, -34, 7, 8, "#f8fafc");
    px(ctx, 10, -40, 3, 4, "rgba(255,255,255,0.65)");
  }

  ctx.restore();
}

export function drawWindowResidentSilhouette(
  ctx: CanvasRenderingContext2D,
  winX: number,
  winY: number,
  tSec: number,
  isNisse = false,
) {
  const sway = Math.round(Math.sin(tSec * 0.9) * 2);
  ctx.save();
  if (isNisse) {
    px(ctx, winX - 6 + sway, winY + 2, 12, 10, "rgba(69, 26, 3, 0.68)");
    px(ctx, winX - 7 + sway, winY - 8, 14, 10, "#dc2626");
    px(ctx, winX + 4 + sway, winY - 12, 5, 5, "#f8fafc");
  } else {
    ctx.fillStyle = "rgba(69, 26, 3, 0.56)";
    ctx.fillRect(winX - 7 + sway, winY + 2, 14, 13);
    ctx.fillRect(winX - 5 + sway, winY - 8, 10, 10);
  }
  ctx.restore();
}

/**
 * Fat Guy Stuck Upside-Down in the Brick Chimney (Dec 23–26)!
 * Uses the rich 32-bit Amiga `santa-chimney.png` sprite clipped right at the brick chimney mouth (y=203).
 */
export function drawSantaInChimney(ctx: CanvasRenderingContext2D, tSec: number, sprites?: FjordSpriteBank): boolean {
  const cycle = tSec % 36;
  if (cycle > 26) return false;
  const pop = cycle < 1.8 ? cycle / 1.8 : cycle > 24.2 ? (26 - cycle) / 1.8 : 1;
  const sinkOffset = Math.round((1 - pop) * 34);
  const wiggleAngle = Math.sin(tSec * 6.2) * 0.06;

  ctx.save();
  // Clip directly at the top brick lip of the cottage chimney (x: 770..890, y: 110..203)
  ctx.beginPath();
  ctx.rect(770, 110, 125, 93);
  ctx.clip();

  const img = sprites?.santa;
  if (img && img.complete && img.naturalWidth > 0) {
    const sw = 68;
    const sh = Math.round(sw * (img.naturalHeight / img.naturalWidth));
    ctx.translate(829, 204 + sinkOffset);
    ctx.rotate(wiggleAngle);
    ctx.drawImage(img, Math.round(-sw * 0.44), -sh + 5, sw, sh);
  } else {
    const cx = 827;
    const cy = 202 + sinkOffset;
    px(ctx, cx - 16, cy - 16, 28, 16, "#dc2626");
    px(ctx, cx - 14, cy - 34, 10, 18, "#18181b");
    px(ctx, cx + 2, cy - 34, 10, 18, "#18181b");
  }

  ctx.restore();
  return true;
}

/**
 * Reindeer Sleigh streaking high across the fjord twilight sky during Jul.
 */
export function drawReindeerSleigh(ctx: CanvasRenderingContext2D, tSec: number, sprites?: FjordSpriteBank) {
  const cycle = tSec % 46;
  if (cycle > 13) return;
  const p = cycle / 13;
  const sx = Math.round(700 - p * 780);
  const sy = Math.round(48 + Math.sin(p * Math.PI * 2) * 14);

  const img = sprites?.sleigh;
  ctx.save();
  if (img && img.complete && img.naturalWidth > 0) {
    const sw = 112;
    const sh = Math.round(sw * (img.naturalHeight / img.naturalWidth));
    ctx.globalAlpha = 0.88;
    ctx.drawImage(img, sx, sy, sw, sh);
    // Tiny glowing red Rudolph nose beacon
    ctx.globalCompositeOperation = "screen";
    const rg = ctx.createRadialGradient(sx + 4, sy + sh * 0.43, 1, sx + 4, sy + sh * 0.43, 12);
    rg.addColorStop(0, "#ffffff");
    rg.addColorStop(0.35, "rgba(239, 68, 68, 0.9)");
    rg.addColorStop(1, "rgba(239, 68, 68, 0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(sx + 4, sy + sh * 0.43, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawJulelysGarland(ctx: CanvasRenderingContext2D, tSec: number) {
  const bulbs: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= 11; i += 1) {
    const t = i / 11;
    if (t > 0.34 && t < 0.56) continue;
    bulbs.push({ x: 588 + t * 322, y: 435 + t * 18 + Math.sin(i * 1.4) * 2 });
  }
  for (let j = 0; j <= 10; j += 1) {
    const t = j / 10;
    bulbs.push({ x: 952 + t * 340, y: 470 + t * 19 });
  }

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  bulbs.forEach((b, idx) => {
    const twinkle = 0.65 + 0.35 * Math.sin(tSec * 2.8 + idx * 1.9);
    const isWarmRed = idx % 4 === 2;
    const rgb = isWarmRed ? "248, 113, 113" : "254, 240, 138";
    const g = ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, 11);
    g.addColorStop(0, `rgba(255, 255, 255, ${0.9 * twinkle})`);
    g.addColorStop(0.4, `rgba(${rgb}, ${0.65 * twinkle})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 11, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

export function drawDannebrogFlagpole(ctx: CanvasRenderingContext2D, tSec: number, windMs: number) {
  const poleX = 548;
  const baseY = 588;
  const topY = 352;

  px(ctx, poleX - 3, topY, 6, baseY - topY, "#cbd5e1");
  px(ctx, poleX - 2, topY, 3, baseY - topY, "#f8fafc");
  px(ctx, poleX - 5, topY - 7, 10, 7, "#fbbf24");

  const slices = 6;
  const sliceW = 12;
  const flagH = 45;
  const amp = Math.min(7, 2 + windMs * 0.45);

  for (let i = 0; i < slices; i += 1) {
    const sx = poleX + 3 + i * sliceW;
    const waveY = Math.round(Math.sin(tSec * (2.5 + windMs * 0.25) - i * 0.75) * amp * ((i + 1) / slices));
    const sy = topY + 6 + waveY;

    px(ctx, sx, sy, sliceW + 1, flagH, i % 2 === 0 ? "#dc2626" : "#b91c1c");
    px(ctx, sx, sy + 19, sliceW + 1, 7, "#f8fafc");
    if (i === 1) {
      px(ctx, sx + 2, sy, 8, flagH, "#f8fafc");
    }
  }
}

export function drawHolidayExtras(
  ctx: CanvasRenderingContext2D,
  holidays: ReadonlyArray<DanishHoliday>,
  tSec: number,
) {
  if (holidays.includes("nytaar")) {
    const bursts = [
      { cx: 195, cy: 92, period: 3.4, offset: 0, rgb: [250, 204, 21] },
      { cx: 435, cy: 118, period: 4.1, offset: 1.3, rgb: [244, 63, 94] },
      { cx: 555, cy: 78, period: 3.8, offset: 2.4, rgb: [56, 189, 248] },
    ];
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const b of bursts) {
      const local = (tSec + b.offset) % b.period;
      if (local > 2.0) continue;
      const p = local / 2.0;
      const radius = 8 + p * 68;
      const alpha = Math.max(0, 1 - p);
      for (let ray = 0; ray < 12; ray += 1) {
        const a = (ray * Math.PI * 2) / 12;
        const rx = Math.round(b.cx + Math.cos(a) * radius);
        const ry = Math.round(b.cy + Math.sin(a) * radius + p * p * 18);
        ctx.fillStyle = `rgba(${b.rgb[0]}, ${b.rgb[1]}, ${b.rgb[2]}, ${alpha.toFixed(2)})`;
        ctx.fillRect(rx - 3, ry - 3, 6, 6);
        if (b.cx < 500) {
          ctx.fillStyle = `rgba(${b.rgb[0]}, ${b.rgb[1]}, ${b.rgb[2]}, ${(alpha * 0.35).toFixed(2)})`;
          ctx.fillRect(rx - 3, 435 + Math.round(Math.sin(ray + tSec) * 14), 8, 3);
        }
      }
    }
    ctx.restore();
  }

  if (holidays.includes("sankthans")) {
    const bx = 118;
    const by = 496;
    px(ctx, bx - 22, by - 6, 44, 8, "#451a03");
    px(ctx, bx - 16, by - 12, 32, 8, "#78350f");
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const fg = ctx.createRadialGradient(bx, by - 22, 4, bx, by - 22, 68);
    fg.addColorStop(0, "rgba(254, 240, 138, 0.95)");
    fg.addColorStop(0.45, "rgba(249, 115, 22, 0.55)");
    fg.addColorStop(1, "rgba(239, 68, 68, 0)");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(bx, by - 22, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const f1 = Math.round(Math.sin(tSec * 9) * 5);
    const f2 = Math.round(Math.cos(tSec * 11) * 4);
    px(ctx, bx - 14, by - 28 + f2, 28, 18, "#ea580c");
    px(ctx, bx - 9, by - 40 + f1, 18, 24, "#facc15");
    px(ctx, bx - 4, by - 46 - f2, 9, 14, "#fef9c3");
  }

  if (holidays.includes("paaske")) {
    for (let c = 0; c < 3; c += 1) {
      const cx = 545 + c * 22 + Math.round(Math.sin(tSec * 2 + c * 2) * 3);
      const cy = 626 + (c % 2) * 8;
      const peck = Math.sin(tSec * 6 + c * 3) > 0.5 ? 2 : 0;
      px(ctx, cx, cy, 9, 8, "#fde047");
      px(ctx, cx + 6, cy - 3 + peck, 6, 6, "#facc15");
      px(ctx, cx + 12, cy - 1 + peck, 3, 2, "#f97316");
    }
  }

  if (holidays.includes("fastelavn")) {
    const swing = Math.round(Math.sin(tSec * 2.2) * 4);
    const tx = 954 + swing;
    const ty = 505;
    px(ctx, 954, 470, 2, 35, "#cbd5e1");
    px(ctx, tx - 11, ty, 22, 28, "#b45309");
    px(ctx, tx - 12, ty + 5, 24, 3, "#1e293b");
    px(ctx, tx - 12, ty + 20, 24, 3, "#1e293b");
    px(ctx, tx - 4, ty + 10, 8, 7, "#09090b");
  }
}

/**
 * Cozy Winter Snowman standing clearly inside the right front lawn (`x=812, y=604` — well clear of the gate & stone wall!).
 */
export const YARD_SNOWMAN_POS = { x: 812, y: 604 } as const;

export function drawYardSnowman(ctx: CanvasRenderingContext2D, sprites?: FjordSpriteBank) {
  const sx = YARD_SNOWMAN_POS.x;
  const sy = YARD_SNOWMAN_POS.y;
  ctx.fillStyle = "rgba(15, 23, 42, 0.3)";
  ctx.beginPath();
  ctx.ellipse(sx, sy - 1, 20, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  const img = sprites?.snowman;
  if (img && img.complete && img.naturalWidth > 0) {
    const sh = 62;
    const sw = Math.round(sh * (img.naturalWidth / img.naturalHeight));
    ctx.drawImage(img, Math.round(sx - sw / 2), sy - sh, sw, sh);
  } else {
    px(ctx, sx - 10, sy - 20, 20, 20, "#f8fafc");
    px(ctx, sx - 7, sy - 34, 14, 14, "#ffffff");
  }
}
