import type { FamilyMemberSetting } from "../data/api-types";
import type { FjordSceneState, VignetteKind } from "./fjordSceneModel";
import { drawPixelResident, YARD_SNOWMAN_POS } from "./fjordSprites";
import type { FjordSpriteBank } from "./fjordSprites";

export type ActiveCastawayEpisode = {
  kind: VignetteKind;
  elapsed: number;
  duration: number;
  variantSeed: number; // selects e.g. fish vs old boot vs seagull heist!
};

export type FjordWaterCameo = {
  kind: "sailboat" | "seal";
  elapsed: number;
  duration: number;
};

const RIGHT_STONE_WALL_POLYGON: ReadonlyArray<[number, number]> = [
  [616, 596],
  [672, 603],
  [735, 616],
  [805, 632],
  [885, 646],
  [934, 662],
  [934, 756],
  [616, 756],
];

const LEFT_STONE_WALL_POLYGON: ReadonlyArray<[number, number]> = [
  [394, 524],
  [445, 550],
  [538, 574],
  [538, 650],
  [394, 610],
];

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawSpeechTag(ctx: CanvasRenderingContext2D, x: number, y: number, text: string) {
  ctx.save();
  ctx.font = '900 13px ui-monospace, "Courier New", monospace';
  const w = Math.max(46, Math.round(ctx.measureText(text).width + 16));
  const h = 22;
  px(ctx, x - w / 2 + 2, y - h + 2, w, h, "rgba(0,0,0,0.45)");
  px(ctx, x - w / 2, y - h, w, h, "#1e1610");
  ctx.strokeStyle = "#d4a373";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(Math.round(x - w / 2) + 0.5, Math.round(y - h) + 0.5, w - 1, h - 1);
  // Little pointer triangle
  px(ctx, x - 3, y, 6, 4, "#1e1610");
  ctx.fillStyle = "#fef08a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y - h / 2 + 1);
  ctx.restore();
}

/**
 * Re-paint the foreground stone garden wall from the active seasonal base plate *over* anything standing inside the yard
 * so characters and the snowman sit genuinely behind the stone wall in 2.5D LucasArts adventure depth!
 */
export function drawForegroundStoneWallOcclusion(
  ctx: CanvasRenderingContext2D,
  plate: HTMLImageElement | null | undefined,
) {
  if (!plate || !plate.complete || !plate.naturalWidth) return;
  ctx.save();
  ctx.beginPath();
  RIGHT_STONE_WALL_POLYGON.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  LEFT_STONE_WALL_POLYGON.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(plate, 0, 0, 1344, 756);
  ctx.restore();
}

/**
 * Rare Ambient Fjord Water Cameos (Item #10):
 * - A red-sailed wooden Danish Kattegat smakkejolle (with warm cabin lantern at night) gliding slowly across the fjord inlet!
 * - Or a curious fjord seal popping its head up with concentric water ripples!
 */
export function drawFjordWaterCameo(
  ctx: CanvasRenderingContext2D,
  cameo: FjordWaterCameo | null,
  isNight: boolean,
  tSec: number,
) {
  if (!cameo) return;
  const p = Math.min(1, cameo.elapsed / cameo.duration);

  if (cameo.kind === "sailboat") {
    // Glides gently from right behind the cottage corner (x=545) out past the headland skerry (x=155) along y=432
    const bx = Math.round(545 - p * 395);
    const by = Math.round(434 + Math.sin(tSec * 1.8) * 1.8);
    const alpha = p < 0.08 ? p / 0.08 : p > 0.92 ? (1 - p) / 0.08 : 1;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Gentle white V-wake & hull reflection in fjord water
    px(ctx, bx + 18, by + 4, 24, 2, "rgba(226, 242, 254, 0.45)");
    px(ctx, bx - 10, by + 6, 24, 3, "rgba(69, 26, 3, 0.35)");
    px(ctx, bx - 5, by + 10, 14, 7, "rgba(153, 27, 27, 0.25)");

    // Oak clinker hull (smakkejolle)
    px(ctx, bx - 16, by - 3, 34, 6, "#451a03");
    px(ctx, bx - 19, by - 5, 38, 3, "#78350f");
    // Wooden mast
    px(ctx, bx - 1, by - 38, 3, 34, "#d4a373");
    // Classic Danish tanbark / russet-red mainsail + foresail!
    ctx.fillStyle = "#991b1b";
    ctx.beginPath();
    ctx.moveTo(bx + 2, by - 35);
    ctx.lineTo(bx + 18, by - 8);
    ctx.lineTo(bx + 2, by - 7);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#b91c1c";
    ctx.beginPath();
    ctx.moveTo(bx - 2, by - 31);
    ctx.lineTo(bx - 15, by - 8);
    ctx.lineTo(bx - 2, by - 8);
    ctx.closePath();
    ctx.fill();

    // Warm brass mast/cabin lantern at dusk & night
    if (isNight) {
      ctx.globalCompositeOperation = "screen";
      const lg = ctx.createRadialGradient(bx - 4, by - 6, 1, bx - 4, by - 6, 16);
      lg.addColorStop(0, "#ffffff");
      lg.addColorStop(0.35, "rgba(254, 240, 138, 0.9)");
      lg.addColorStop(1, "rgba(245, 158, 11, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(bx - 4, by - 6, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Curious Fjord Seal cameo at (355, 456)!
  const sx = 355;
  const sy = 458;
  const pop = p < 0.2 ? p / 0.2 : p > 0.8 ? (1 - p) / 0.2 : 1;
  const bobY = Math.round((1 - pop) * 14);

  ctx.save();
  // Expanding concentric pixel water rings around seal
  const ringR = 10 + ((tSec * 14) % 24);
  ctx.strokeStyle = `rgba(186, 230, 253, ${(0.55 * (1 - ringR / 36)).toFixed(2)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(sx, sy + 2, ringR, ringR * 0.28, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Clip seal below water line sy + 2
  ctx.beginPath();
  ctx.rect(sx - 30, sy - 35, 60, 37);
  ctx.clip();

  const lookDir = Math.sin(tSec * 1.9) >= 0 ? 1 : -1;
  // Sleek spotted dark-slate harbor seal head & whiskers
  px(ctx, sx - 7, sy - 11 + bobY, 14, 14, "#334155");
  px(ctx, sx - 6, sy - 15 + bobY, 12, 10, "#475569");
  px(ctx, sx + (lookDir > 0 ? 3 : -8), sy - 13 + bobY, 5, 4, "#64748b"); // snout
  px(ctx, sx + (lookDir > 0 ? 7 : -9), sy - 13 + bobY, 2, 2, "#0f172a"); // nose
  px(ctx, sx + (lookDir > 0 ? 1 : -3), sy - 14 + bobY, 2, 2, "#09090b"); // bright dark eye
  ctx.restore();
}

/**
 * Context-aware Weighted Director that picks the next Johnny Castaway episode every ~4–5 minutes!
 */
export function pickNextCastawayEpisode(st: FjordSceneState): VignetteKind {
  const pool: VignetteKind[] = [];

  if (st.holidays.includes("birthday")) {
    pool.push("birthday_flag", "birthday_flag");
  }
  if (st.waste.stage === "day_before") {
    pool.push("bin_duty", "bin_duty");
  }
  if (st.currentPrice.dkkPerKwh !== null && st.currentPrice.dkkPerKwh <= 0.25) {
    pool.push("free_power_jig", "free_power_jig", "free_power_jig");
  }
  if (st.foregroundWeather.precip === "rain") {
    pool.push("paper_boat", "paper_boat", "paper_boat");
  }
  if (st.foregroundWeather.windMs >= 8.5) {
    pool.push("hat_chase", "hat_chase", "kite_flying");
  } else if (st.foregroundWeather.windMs >= 4.2 && st.foregroundWeather.precip === "none") {
    pool.push("kite_flying", "kite_flying");
  }
  if (st.season === "winter") {
    pool.push("snowball_ambush", "snowball_ambush", "snowman_play");
  }
  if (
    (st.dayHourFloat >= 21 || st.dayHourFloat <= 5.2) &&
    st.foregroundWeather.precip === "none" &&
    st.foregroundWeather.sky !== "storm"
  ) {
    pool.push("stargazing", "stargazing");
  }
  if (st.currentPrice.band === "high" || st.next7Hours.slice(0, 2).some((h) => h.band === "high")) {
    pool.push("firewood_run", "firewood_run");
  }
  if (st.foregroundWeather.precip === "none") {
    pool.push("fjord_fishing", "fjord_fishing", "eave_ladder", "fjord_stroll");
  }

  if (pool.length === 0) return "eave_ladder";
  return pool[Math.floor(Math.random() * pool.length)];
}

export function durationForEpisode(kind: VignetteKind): number {
  switch (kind) {
    case "fjord_fishing":
      return 26;
    case "snowball_ambush":
    case "stargazing":
    case "eave_ladder":
      return 24;
    default:
      return 22;
  }
}

type LayerPass = "behind_wall" | "in_front_of_wall";

/**
 * Renders the active Johnny Castaway family episode!
 * Split into `behind_wall` (yard, doorstep, woodshed) and `in_front_of_wall` (cobblestone lane, fjord shore, sky kites)
 * so the stone garden wall occludes the yard naturally.
 */
export function drawCastawayEpisodePass(
  ctx: CanvasRenderingContext2D,
  pass: LayerPass,
  ep: ActiveCastawayEpisode,
  st: FjordSceneState,
  fam: ReadonlyArray<FamilyMemberSetting>,
  isCold: boolean,
  sprites: FjordSpriteBank,
  tSec: number,
) {
  const p = Math.min(1, ep.elapsed / ep.duration);
  const doorX = 724;
  const doorY = 574;
  const gateX = 578;
  const gateY = 632;

  switch (ep.kind) {
    // 1. SNOWBALL AMBUSH BEHIND THE SNOWMAN!
    case "snowball_ambush": {
      if (pass !== "behind_wall") return;
      const snowX = YARD_SNOWMAN_POS.x + 28;
      const snowY = YARD_SNOWMAN_POS.y + 2;

      // Kid ducks/peeks behind snowman, throws at p=0.38..0.52, then hops laughing!
      const kidDuck = p < 0.36 ? 8 : 0;
      drawPixelResident(ctx, {
        x: snowX,
        y: snowY + kidDuck,
        member: fam[2],
        facing: -1,
        walkPhase: p > 0.52 ? tSec * 9 : 0,
        waving: p > 0.5,
        winterHat: true,
        sprites,
      });

      // Adult 1 steps out front door with coffee mug at p=0.15..0.85
      if (p > 0.12 && p < 0.9) {
        const hitJump = p > 0.5 && p < 0.62 ? Math.sin(((p - 0.5) / 0.12) * Math.PI) * 18 : 0;
        const chaseX = p > 0.62 && p < 0.8 ? Math.sin(((p - 0.62) / 0.18) * Math.PI) * 42 : 0;
        drawPixelResident(ctx, {
          x: doorX - 18 + chaseX,
          y: doorY + 8 - hitJump,
          member: fam[0],
          facing: 1,
          walkPhase: chaseX > 2 ? tSec * 10 : 0,
          carrying: p < 0.52 ? "mug" : "none",
          winterHat: true,
          sprites,
        });
        if (p > 0.51 && p < 0.66) {
          drawSpeechTag(ctx, doorX - 16, doorY - 76, "HOV!!");
        }
      }

      // Flying pixel snowball arc (p: 0.38 -> 0.51) + burst splat!
      if (p >= 0.38 && p <= 0.51) {
        const sp = (p - 0.38) / 0.13;
        const bx = snowX - 14 + (doorX - 12 - (snowX - 14)) * sp;
        const by = snowY - 36 + (doorY - 38 - (snowY - 36)) * sp - Math.sin(sp * Math.PI) * 44;
        px(ctx, bx - 4, by - 4, 9, 9, "#ffffff");
        px(ctx, bx - 2, by + 3, 6, 3, "#cbd5e1");
      } else if (p > 0.51 && p < 0.59) {
        const sp = (p - 0.51) / 0.08;
        for (let k = 0; k < 7; k += 1) {
          const a = (k * Math.PI * 2) / 7;
          px(ctx, doorX - 12 + Math.cos(a) * sp * 26, doorY - 38 + Math.sin(a) * sp * 22, 5, 5, "#ffffff");
        }
      }
      return;
    }

    // 2. HAT BLOWN AWAY CHASE IN HIGH WIND!
    case "hat_chase": {
      if (pass !== "behind_wall") return;
      let ax = doorX;
      let ay = doorY + 8;
      let facing: 1 | -1 = 1;
      let walk = 0;

      if (p < 0.2) {
        ax = doorX - 10;
      } else if (p < 0.68) {
        // Sprints right toward woodshed chasing flying hat!
        const sp = (p - 0.2) / 0.48;
        ax = doorX - 10 + sp * 290;
        ay = doorY + 8 + sp * 42;
        facing = 1;
        walk = tSec * 14;
      } else if (p < 0.78) {
        ax = doorX + 280;
        ay = doorY + 50;
        facing = -1;
      } else {
        const sp = (p - 0.78) / 0.22;
        ax = doorX + 280 - sp * 280;
        ay = doorY + 50 - sp * 42;
        facing = -1;
        walk = tSec * 10;
      }

      drawPixelResident(ctx, { x: ax, y: ay, member: fam[1], facing, walkPhase: walk, sprites });

      // Tumble-flying red knit beanie blown ahead in the wind!
      if (p >= 0.16 && p <= 0.7) {
        const hp = (p - 0.16) / 0.54;
        const hx = doorX - 6 + hp * 292;
        const hy =
          doorY - 58 + hp * 104 - Math.abs(Math.sin(hp * Math.PI * 3.5)) * (48 * (1 - hp * 0.55));
        ctx.save();
        ctx.translate(Math.round(hx), Math.round(hy));
        ctx.rotate(tSec * 9);
        px(ctx, -9, -6, 18, 10, "#dc2626");
        px(ctx, -10, 2, 20, 4, "#f8fafc");
        px(ctx, -3, -10, 6, 5, "#f8fafc");
        ctx.restore();
        if (p < 0.36) drawSpeechTag(ctx, ax, ay - 78, "MIN HUE!");
      }
      return;
    }

    // 3. FJORD FISHING (SILVER FISH vs OLD RUBBER BOOT vs SEAGULL HEIST!)
    case "fjord_fishing": {
      if (pass !== "in_front_of_wall") return;
      const shoreX = 432;
      const shoreY = 502;
      const travel = p < 0.2 ? p / 0.2 : p > 0.84 ? (1 - p) / 0.16 : 1;

      const adultX = gateX + (shoreX - gateX) * travel;
      const adultY = gateY + (shoreY - gateY) * travel;
      const kidX = gateX + (shoreX + 34 - gateX) * travel;
      const kidY = gateY + (shoreY + 10 - gateY) * travel;
      const walking = travel < 1;
      const walkDir: 1 | -1 = p > 0.84 ? 1 : -1;

      drawPixelResident(ctx, {
        x: adultX,
        y: adultY,
        member: fam[0],
        facing: walkDir,
        walkPhase: walking ? tSec * 8 : 0,
        winterHat: isCold,
        sprites,
      });
      drawPixelResident(ctx, {
        x: kidX,
        y: kidY,
        member: fam[2],
        facing: walkDir,
        walkPhase: walking ? tSec * 9 + 1 : p > 0.58 ? tSec * 8 : 0,
        winterHat: isCold,
        sprites,
      });

      // Fishing rod, bobber & catch when standing at shore (p: 0.20..0.84)
      if (!walking) {
        const rodTipX = shoreX - 52;
        const rodTipY = shoreY - 68 + (p > 0.52 && p < 0.62 ? Math.sin(tSec * 18) * 4 : 0);
        ctx.strokeStyle = "#a16207";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(shoreX - 8, shoreY - 36);
        ctx.lineTo(rodTipX, rodTipY);
        ctx.stroke();

        const reelUp = p < 0.56 ? 0 : Math.min(1, (p - 0.56) / 0.1);
        const hookX = rodTipX - 6;
        const hookY = Math.round(476 - reelUp * 44);

        // Thin fishing line
        ctx.strokeStyle = "rgba(226, 232, 240, 0.7)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rodTipX, rodTipY);
        ctx.lineTo(hookX, hookY);
        ctx.stroke();

        if (reelUp === 0) {
          // Red/white pixel bobber floating in water
          const bob = Math.round(Math.sin(tSec * (p > 0.48 ? 16 : 3)) * (p > 0.48 ? 4 : 1.5));
          px(ctx, hookX - 3, 474 + bob, 7, 4, "#ef4444");
          px(ctx, hookX - 3, 478 + bob, 7, 3, "#ffffff");
        } else {
          // Outcome 0: Shiny silver fish! Outcome 1: Soggy old boot! Outcome 2: Seagull steals fish!
          const outcome = Math.floor(ep.variantSeed * 3) % 3;
          if (outcome === 1) {
            // Old brown rubber boot dripping water!
            px(ctx, hookX - 6, hookY, 9, 13, "#5c3a21");
            px(ctx, hookX - 11, hookY + 9, 14, 6, "#451a03");
            if (p > 0.64 && p < 0.8) drawSpeechTag(ctx, shoreX + 8, shoreY - 82, "EN STØVLE?!");
          } else {
            const stolen = outcome === 2 && p > 0.68;
            if (!stolen) {
              // Wiggling silver cod/mackerel
              const wig = Math.round(Math.sin(tSec * 16) * 2);
              px(ctx, hookX - 5 + wig, hookY, 10, 16, "#94a3b8");
              px(ctx, hookX - 3 + wig, hookY + 2, 6, 11, "#e2e8f0");
              px(ctx, hookX - 7 + wig, hookY + 14, 14, 4, "#64748b");
              if (outcome === 0 && p > 0.64 && p < 0.8) drawSpeechTag(ctx, kidX, kidY - 68, "AFTENSMAD!");
            }
            if (outcome === 2 && p > 0.6) {
              // Cheeky white pixel seagull swoops across hookX at p=0.68 and flies off with fish!
              const gp = (p - 0.6) / 0.24; // 0..1; hits hook at gp=0.33
              const gx = Math.round(hookX + 160 - gp * 380);
              const gy = Math.round(hookY - 45 + Math.pow(gp - 0.33, 2) * 220);
              const flap = Math.round(Math.sin(tSec * 18) * 7);
              px(ctx, gx - 9, gy, 18, 6, "#f8fafc");
              px(ctx, gx - 12, gy - 2, 5, 3, "#facc15"); // beak
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(gx - 2, gy + 2);
              ctx.lineTo(gx + 6, gy - 8 + flap);
              ctx.stroke();
              if (stolen) {
                px(ctx, gx - 12, gy + 4, 12, 5, "#cbd5e1"); // stolen fish in beak!
                if (p < 0.82) drawSpeechTag(ctx, shoreX, shoreY - 82, "HEY! MÅGE!!");
              }
            }
          }
        }
      }
      return;
    }

    // 4. FREE-ELECTRICITY VICTORY JIG (< 0,25 kr)!
    case "free_power_jig": {
      if (pass !== "behind_wall") return;
      const danceX = 918;
      const danceY = 612;
      const travel = p < 0.2 ? p / 0.2 : p > 0.82 ? (1 - p) / 0.18 : 1;

      const x1 = doorX + (danceX - doorX) * travel;
      const y1 = doorY + (danceY - doorY) * travel;
      const jigHop = travel === 1 ? Math.abs(Math.sin(tSec * 9.5)) * 14 : 0;
      const spinFlip: 1 | -1 = travel === 1 ? (Math.sin(tSec * 4.8) >= 0 ? 1 : -1) : p > 0.82 ? -1 : 1;

      drawPixelResident(ctx, {
        x: x1,
        y: y1 - jigHop,
        member: fam[0],
        facing: spinFlip,
        walkPhase: tSec * 12,
        winterHat: isCold,
        sprites,
      });
      drawPixelResident(ctx, {
        x: doorX + (danceX - 46 - doorX) * travel,
        y: doorY + (danceY - 6 - doorY) * travel - (travel === 1 ? Math.abs(Math.cos(tSec * 9.5)) * 12 : 0),
        member: fam[2],
        facing: 1,
        walkPhase: tSec * 12 + 1,
        winterHat: isCold,
        sprites,
      });

      if (travel === 1) {
        const krStr =
          st.currentPrice.dkkPerKwh !== null
            ? `${st.currentPrice.dkkPerKwh.toFixed(2).replace(".", ",")} kr!!`
            : "GRATIS STRØM!!";
        drawSpeechTag(ctx, danceX - 18, danceY - 94, `⚡ ${krStr}`);
      }
      return;
    }

    // 5. NIGHT STARGAZING TELESCOPE + SHOOTING STAR!
    case "stargazing": {
      if (pass === "in_front_of_wall") {
        // Bright pixel shooting star streaking across upper fjord sky at p=0.45..0.58!
        if (p >= 0.45 && p <= 0.59) {
          const sp = (p - 0.45) / 0.14;
          const sx = Math.round(640 - sp * 340);
          const sy = Math.round(38 + sp * 96);
          ctx.save();
          ctx.strokeStyle = `rgba(254, 249, 195, ${(1 - sp * 0.6).toFixed(2)})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(sx + 48, sy - 14);
          ctx.lineTo(sx, sy);
          ctx.stroke();
          px(ctx, sx - 3, sy - 3, 6, 6, "#ffffff");
          ctx.restore();
        }
        return;
      }

      // Behind stone wall in front yard: Brass tripod telescope + Adult 2 & Child!
      const teleX = 656;
      const teleY = 588;
      const travel = p < 0.2 ? p / 0.2 : p > 0.84 ? (1 - p) / 0.16 : 1;

      drawPixelResident(ctx, {
        x: doorX + (teleX + 26 - doorX) * travel,
        y: doorY + (teleY + 2 - doorY) * travel,
        member: fam[1],
        facing: p > 0.84 ? 1 : -1,
        walkPhase: travel < 1 ? tSec * 8 : 0,
        winterHat: isCold,
        sprites,
      });
      drawPixelResident(ctx, {
        x: doorX + (teleX + 58 - doorX) * travel,
        y: doorY + (teleY + 8 - doorY) * travel,
        member: fam[2],
        facing: p > 0.84 ? 1 : -1,
        walkPhase: travel < 1 ? tSec * 9 : 0,
        winterHat: isCold,
        sprites,
      });

      if (travel > 0.85) {
        // Tripod legs & brass telescope barrel aimed up-left over fjord sky
        ctx.strokeStyle = "#78350f";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(teleX, teleY - 26);
        ctx.lineTo(teleX - 11, teleY);
        ctx.moveTo(teleX, teleY - 26);
        ctx.lineTo(teleX + 11, teleY);
        ctx.moveTo(teleX, teleY - 26);
        ctx.lineTo(teleX, teleY + 2);
        ctx.stroke();

        ctx.save();
        ctx.translate(teleX, teleY - 28);
        ctx.rotate(-0.48);
        px(ctx, -18, -4, 34, 7, "#d97706");
        px(ctx, -21, -5, 6, 9, "#fef08a");
        ctx.restore();

        if (p > 0.52 && p < 0.72) {
          drawSpeechTag(ctx, teleX + 32, teleY - 82, "★ STJERNESKUD!");
        }
      }
      return;
    }

    // 6. KITE FLYING IN THE FJORD BREEZE!
    case "kite_flying": {
      if (pass !== "in_front_of_wall") return;
      const laneX = 338;
      const laneY = 588;
      const travel = p < 0.22 ? p / 0.22 : p > 0.82 ? (1 - p) / 0.18 : 1;

      const kx = gateX + (laneX - gateX) * travel + (travel === 1 ? Math.sin(tSec * 2) * 14 : 0);
      const ky = gateY + (laneY - gateY) * travel;
      drawPixelResident(ctx, {
        x: kx,
        y: ky,
        member: fam[2],
        facing: p > 0.82 ? 1 : -1,
        walkPhase: travel < 1 ? tSec * 9 : tSec * 4,
        winterHat: isCold,
        sprites,
      });

      if (travel > 0.5) {
        const lift = Math.min(1, (travel - 0.5) * 2);
        const kiteX = Math.round(kx - 95 - lift * 75 + Math.sin(tSec * 2.6) * 22);
        const kiteY = Math.round(ky - 90 - lift * 155 + Math.cos(tSec * 3.4) * 18);

        // String curving in the wind
        ctx.strokeStyle = "rgba(241, 245, 249, 0.75)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(kx - 8, ky - 34);
        ctx.quadraticCurveTo(kx - 45, ky - 85, kiteX, kiteY);
        ctx.stroke();

        // Bright red/yellow diamond pixel kite + fluttering ribbon bows!
        ctx.save();
        ctx.translate(kiteX, kiteY);
        ctx.rotate(-0.35 + Math.sin(tSec * 3.2) * 0.18);
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.lineTo(13, 0);
        ctx.lineTo(0, 18);
        ctx.lineTo(-13, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.lineTo(13, 0);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        for (let b = 1; b <= 4; b += 1) {
          const tx = kiteX + b * 11 + Math.round(Math.sin(tSec * 7 + b) * 5);
          const ty = kiteY + b * 10;
          px(ctx, tx - 3, ty - 2, 6, 4, b % 2 === 0 ? "#fde047" : "#38bdf8");
        }
      }
      return;
    }

    // 7. RAINY-DAY PAPER BOAT DOWN THE WET COBBLESTONES!
    case "paper_boat": {
      if (pass !== "in_front_of_wall") return;
      const startX = 486;
      const startY = 636;
      const endX = 335;
      const endY = 738;

      const kidWalk = p < 0.2 ? p / 0.2 : p > 0.82 ? (1 - p) / 0.18 : 1;
      const boatProgress = p < 0.22 ? 0 : Math.min(1, (p - 0.22) / 0.62);

      const boatX = startX + (endX - startX) * boatProgress + Math.sin(tSec * 4) * 5;
      const boatY = startY + (endY - startY) * boatProgress;

      // Kid trots alongside the floating paper boat cheering!
      const kidTargetX = p < 0.82 ? boatX + 34 : gateX;
      const kidTargetY = p < 0.82 ? boatY - 8 : gateY;
      drawPixelResident(ctx, {
        x: p < 0.2 ? gateX + (startX + 30 - gateX) * kidWalk : kidTargetX,
        y: p < 0.2 ? gateY + (startY - 6 - gateY) * kidWalk : kidTargetY,
        member: fam[2],
        facing: p > 0.82 ? 1 : -1,
        walkPhase: tSec * 8,
        winterHat: true,
        sprites,
      });

      if (p >= 0.2 && p <= 0.88) {
        // Puddle ripple + crisp white origami paper boat!
        ctx.strokeStyle = "rgba(186, 230, 253, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(boatX, boatY + 3, 16, 5, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.moveTo(boatX - 13, boatY - 3);
        ctx.lineTo(boatX + 13, boatY - 3);
        ctx.lineTo(boatX + 8, boatY + 4);
        ctx.lineTo(boatX - 8, boatY + 4);
        ctx.closePath();
        ctx.fill();
        // Paper sail peak
        ctx.fillStyle = "#e2e8f0";
        ctx.beginPath();
        ctx.moveTo(boatX, boatY - 12);
        ctx.lineTo(boatX + 7, boatY - 3);
        ctx.lineTo(boatX - 7, boatY - 3);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    // 8. LADDER UP TO EAVES (STARES IN DISBELIEF AT SANTA IN DECEMBER!)
    case "eave_ladder": {
      if (pass !== "behind_wall") return;
      const ladX = 636;
      const ladBottomY = 562;
      const ladTopY = 434;

      const setup = p < 0.16 ? p / 0.16 : p > 0.86 ? (1 - p) / 0.14 : 1;

      if (setup > 0.75) {
        // Wooden pixel ladder leaning against cottage timber eave!
        ctx.strokeStyle = "#92400e";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(ladX - 12, ladBottomY);
        ctx.lineTo(ladX - 7, ladTopY);
        ctx.moveTo(ladX + 8, ladBottomY + 2);
        ctx.lineTo(ladX + 11, ladTopY + 2);
        ctx.stroke();

        ctx.strokeStyle = "#b45309";
        ctx.lineWidth = 2.5;
        for (let r = 0; r < 6; r += 1) {
          const ry = ladBottomY - 16 - r * 20;
          ctx.beginPath();
          ctx.moveTo(ladX - 11 + r * 0.7, ry);
          ctx.lineTo(ladX + 9 + r * 0.4, ry + 1);
          ctx.stroke();
        }
      }

      // Adult climbs halfway up ladder during p=0.22..0.76
      let climb = 0;
      if (p >= 0.22 && p <= 0.78) {
        climb = p < 0.36 ? (p - 0.22) / 0.14 : p > 0.64 ? (0.78 - p) / 0.14 : 1;
      }

      const ax = setup < 1 ? doorX + (ladX - doorX) * setup : ladX;
      const ay = setup < 1 ? doorY + (ladBottomY + 6 - doorY) * setup : ladBottomY + 4 - climb * 58;

      drawPixelResident(ctx, {
        x: ax,
        y: ay,
        member: fam[0],
        facing: 1,
        walkPhase: setup < 1 || (climb > 0 && climb < 1) ? tSec * 8 : 0,
        winterHat: isCold,
        sprites,
      });

      if (climb === 1 && p > 0.42 && p < 0.63) {
        const msg = st.holidays.includes("santa_chimney") ? "🎅 SIDDER HAN FAST?!" : "TAGRENDEN ER FIN!";
        drawSpeechTag(ctx, ax + 14, ay - 82, msg);
      }
      return;
    }

    // ORIGINAL 5 EPISODES (NOW WITH PROPER STONE-WALL DEPTH!)
    case "firewood_run": {
      if (pass !== "behind_wall") return;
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
        carrying = p > 0.48 ? "logs" : "none";
      } else {
        const t = (p - 0.62) / 0.38;
        x = 1020 + (doorX - 1020) * t;
        y = 624 + (doorY - 624) * t;
        facing = -1;
        walk = tSec * 7.5;
        carrying = "logs";
      }
      drawPixelResident(ctx, { x, y, member: fam[0], facing, walkPhase: walk, carrying, winterHat: isCold, sprites });
      return;
    }

    case "bin_duty": {
      // Walks through yard (`behind_wall` when x > 590, `in_front_of_wall` when out at gate bins!)
      let x = doorX;
      let y = doorY;
      let facing: 1 | -1 = -1;
      let walk = 0;
      if (p < 0.38) {
        const t = p / 0.38;
        x = doorX + (528 - doorX) * t;
        y = doorY + (614 - doorY) * t;
        facing = -1;
        walk = tSec * 8;
      } else if (p < 0.64) {
        x = 528;
        y = 614;
        facing = -1;
      } else {
        const t = (p - 0.64) / 0.36;
        x = 528 + (doorX - 528) * t;
        y = 614 + (doorY - 614) * t;
        facing = 1;
        walk = tSec * 8;
      }
      const inFront = x < 592;
      if ((inFront && pass === "in_front_of_wall") || (!inFront && pass === "behind_wall")) {
        drawPixelResident(ctx, { x, y, member: fam[1], facing, walkPhase: walk, winterHat: isCold, sprites });
      }
      return;
    }

    case "snowman_play": {
      if (pass !== "behind_wall") return;
      const targetX = YARD_SNOWMAN_POS.x - 36;
      const targetY = YARD_SNOWMAN_POS.y + 2;
      let x = doorX;
      let y = doorY;
      let facing: 1 | -1 = 1;
      let walk = 0;
      if (p < 0.25) {
        const t = p / 0.25;
        x = doorX + (targetX - doorX) * t;
        y = doorY + (targetY - doorY) * t;
        facing = 1;
        walk = tSec * 10;
      } else if (p < 0.78) {
        x = targetX + Math.sin(tSec * 2.2) * 8;
        y = targetY;
        facing = 1;
        walk = tSec * 6;
      } else {
        const t = (p - 0.78) / 0.22;
        x = targetX + (doorX - targetX) * t;
        y = targetY + (doorY - targetY) * t;
        facing = -1;
        walk = tSec * 10;
      }
      drawPixelResident(ctx, { x, y, member: fam[2], facing, walkPhase: walk, winterHat: true, sprites });
      return;
    }

    case "birthday_flag": {
      if (pass !== "behind_wall") return;
      const fadeWalk = p < 0.2 ? p / 0.2 : p > 0.82 ? (1 - p) / 0.18 : 1;
      fam.forEach((m, idx) => {
        const targetX = 635 + idx * 38;
        const targetY = 582 + idx * 7;
        const x = doorX + (targetX - doorX) * fadeWalk;
        const y = doorY + (targetY - doorY) * fadeWalk;
        drawPixelResident(ctx, {
          x,
          y,
          member: m,
          facing: fadeWalk < 1 && p > 0.82 ? 1 : -1,
          walkPhase: fadeWalk < 1 ? tSec * 8 + idx : tSec * 3 + idx,
          carrying: "flag",
          winterHat: isCold,
          sprites,
        });
      });
      return;
    }

    case "fjord_stroll": {
      if (pass !== "in_front_of_wall") return;
      const walkOut = p < 0.3 ? p / 0.3 : p > 0.72 ? (1 - p) / 0.28 : 1;
      fam.forEach((m, idx) => {
        const targetX = 368 + idx * 36;
        const targetY = 556 + idx * 10;
        const x = gateX + (targetX - gateX) * walkOut;
        const y = gateY + (targetY - gateY) * walkOut;
        drawPixelResident(ctx, {
          x,
          y,
          member: m,
          facing: walkOut < 1 && p > 0.72 ? 1 : -1,
          walkPhase: walkOut < 1 ? tSec * 7.5 + idx : 0,
          carrying: idx === 0 ? "mug" : "none",
          winterHat: isCold,
          sprites,
        });
      });
      return;
    }
  }
}
