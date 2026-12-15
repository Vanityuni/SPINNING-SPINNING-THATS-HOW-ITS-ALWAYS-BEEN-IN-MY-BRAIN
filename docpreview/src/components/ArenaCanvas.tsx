import React, { useEffect, useRef } from 'react';
import {
  FIGHTER_SPRITES,
  FighterAnimName,
  FighterFormSpriteSpec,
  SpriteFrame,
} from '../assets/fighterSprites';

interface ArenaCanvasProps {
  arena: any;
  selectedFighterId: string | null;
  showTacticalOverlay: boolean;
  onSelectFighter: (id: string) => void;
  onTickUi: () => void;
}

const spriteSheetCache: Record<string, HTMLImageElement> = {};

function getFighterSpriteSheet(
  defId: string,
  formId: string
): { img: HTMLImageElement | null; spec: FighterFormSpriteSpec } | null {
  const charEntry = FIGHTER_SPRITES[defId];
  if (!charEntry) return null;
  const key = charEntry.forms[formId] ? formId : 'base';
  const spec = charEntry.forms[key];
  if (!spec) return null;
  const cacheKey = `${defId}:${key}`;
  if (typeof Image !== 'undefined' && !spriteSheetCache[cacheKey]) {
    const img = new Image();
    img.src = spec.sheetUrl;
    spriteSheetCache[cacheKey] = img;
  }
  const cached = spriteSheetCache[cacheKey];
  const ready = cached && cached.complete && cached.naturalWidth > 0 ? cached : null;
  return { img: ready, spec };
}

function selectFighterAnimation(
  f: any,
  time: number,
  spec: FighterFormSpriteSpec
): { anim: FighterAnimName; frame: SpriteFrame } {
  const pick = (anim: FighterAnimName, idx: number): { anim: FighterAnimName; frame: SpriteFrame } => {
    const list =
      spec.animations[anim] && spec.animations[anim].length > 0
        ? spec.animations[anim]
        : spec.animations.idle;
    const clamped = Math.max(0, Math.min(list.length - 1, idx));
    return { anim, frame: list[clamped] };
  };

  if (f.dead) {
    const hurtList = spec.animations.hurt;
    return pick('hurt', hurtList.length - 1);
  }

  if (f.state === 'hurt') {
    const hurtList = spec.animations.hurt;
    const idx = Math.floor(time * 12) % Math.max(1, hurtList.length);
    return pick('hurt', idx);
  }

  if (f.state === 'transform') {
    const burstList = spec.animations.burst;
    const idx = Math.floor(time * 10) % Math.max(1, burstList.length);
    return pick('burst', idx);
  }

  if (f.state === 'block') {
    const blkList = spec.animations.block;
    const idx = Math.floor(time * 6) % Math.max(1, blkList.length);
    return pick('block', idx);
  }

  if (f.state === 'dodge') {
    const anim: FighterAnimName = f.grounded ? 'run' : 'jump';
    const list = spec.animations[anim];
    const idx = Math.floor(time * 22) % Math.max(1, list.length);
    return pick(anim, idx);
  }

  if ((f.state === 'windup' || f.state === 'active' || f.state === 'recover') && f.act && f.act.move) {
    const m = f.act.move;
    let anim: FighterAnimName = 'punch';
    if (
      m.id === 'spin_dash' ||
      m.id === 'spin_slash' ||
      m.id === 'homing' ||
      m.id === 'kaioken_rush' ||
      m.id === 'vanish_strike'
    ) {
      anim = 'spin';
    } else if (m.id === 'chaos_burst' || m.id === 'dragon_burst') {
      anim = 'burst';
    } else if (
      m.beam ||
      m.kind === 'projectile' ||
      m.id === 'chaos_blast' ||
      m.id === 'prism_beam' ||
      m.id === 'kamehameha' ||
      m.id === 'god_fireball'
    ) {
      anim = 'blast';
    } else if ((m.launcherVy || 0) < 0 || m.id === 'rising_upper') {
      anim = 'launcher';
    } else if (
      m.id === 'kick' ||
      m.id === 'dragon_kick' ||
      m.id === 'meteor_smash' ||
      m.id === 'heavy_swipe' ||
      m.id === 'ground_pound'
    ) {
      anim = 'kick';
    } else {
      anim = 'punch';
    }

    const list =
      spec.animations[anim] && spec.animations[anim].length > 0 ? spec.animations[anim] : spec.animations.punch;
    const n = list.length;
    if (f.state === 'windup') {
      const p = Math.min(0.99, f.act.t / Math.max(0.05, m.windup));
      return pick(anim, Math.floor(p * Math.max(1, Math.floor(n * 0.45))));
    }
    if (f.state === 'active') {
      const p = Math.min(0.99, f.act.t / Math.max(0.05, m.active));
      const startIdx = Math.min(n - 1, Math.floor(n * 0.35));
      const span = Math.max(1, n - startIdx);
      return pick(anim, startIdx + Math.floor(p * span));
    }
    const p = Math.min(0.99, f.act.t / Math.max(0.05, m.recover));
    return pick(anim, Math.max(0, n - 1 - Math.floor(p * 1.2)));
  }

  if (!f.grounded) {
    const jumpList = spec.animations.jump;
    if (jumpList.length > 1 && (f.vy || 0) > 60) {
      return pick('jump', Math.min(jumpList.length - 1, Math.floor(jumpList.length * 0.6)));
    }
    const idx = Math.floor(time * 9) % Math.max(1, jumpList.length);
    return pick('jump', idx);
  }

  const speed = Math.abs(f.vx || 0);
  if (f.state === 'move' || speed > 28) {
    const runList = spec.animations.run;
    const fps = 10 + Math.min(10, speed / 32);
    const idx = Math.floor(time * fps) % Math.max(1, runList.length);
    return pick('run', idx);
  }

  const idleList = spec.animations.idle;
  const idx = Math.floor(time * 7) % Math.max(1, idleList.length);
  return pick('idle', idx);
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({
  arena,
  selectedFighterId,
  showTacticalOverlay,
  onSelectFighter,
  onTickUi,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const selectedRef = useRef<string | null>(selectedFighterId);
  const overlayRef = useRef<boolean>(showTacticalOverlay);
  const onTickRef = useRef(onTickUi);

  selectedRef.current = selectedFighterId;
  overlayRef.current = showTacticalOverlay;
  onTickRef.current = onTickUi;

  useEffect(() => {
    // Preload all Sonic and Goku form sprite sheets on mount
    Object.entries(FIGHTER_SPRITES).forEach(([defId, entry]) => {
      Object.keys(entry.forms).forEach((formId) => {
        getFighterSpriteSheet(defId, formId);
      });
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !arena) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let uiSyncAcc = 0;

    const renderFrame = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      arena.step(rawDt);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = arena.w * dpr;
      const targetH = arena.h * dpr;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const groundY = arena.groundY || 528;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Camera shake
      if (arena.shake > 0.01) {
        const mag = arena.shake * arena.shake * 8;
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      // 1. 2D Side-View Stage Sky & Atmospheric Horizon
      const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
      skyGrad.addColorStop(0, '#090e1a');
      skyGrad.addColorStop(0.65, '#101829');
      skyGrad.addColorStop(1, '#162238');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, arena.w, groundY);

      // Subtle atmospheric silhouette peaks along distant skyline
      ctx.fillStyle = 'rgba(20, 31, 52, 0.72)';
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(0, groundY - 76);
      ctx.lineTo(140, groundY - 124);
      ctx.lineTo(275, groundY - 68);
      ctx.lineTo(410, groundY - 142);
      ctx.lineTo(540, groundY - 92);
      ctx.lineTo(695, groundY - 156);
      ctx.lineTo(835, groundY - 82);
      ctx.lineTo(1000, groundY - 118);
      ctx.lineTo(1000, groundY);
      ctx.closePath();
      ctx.fill();

      // Subtle stage grid lines above horizon
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
      ctx.lineWidth = 1;
      for (let x = 100; x < arena.w; x += 100) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, groundY);
        ctx.stroke();
      }
      for (let y = 100; y < groundY; y += 100) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(arena.w, y);
        ctx.stroke();
      }

      // Stage Floor Deck (groundY to arena.h)
      const deckGrad = ctx.createLinearGradient(0, groundY, 0, arena.h);
      deckGrad.addColorStop(0, '#182336');
      deckGrad.addColorStop(1, '#0c121c');
      ctx.fillStyle = deckGrad;
      ctx.fillRect(0, groundY, arena.w, arena.h - groundY);

      // Floor perspective lanes
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
      ctx.lineWidth = 1;
      for (let i = -5; i <= 5; i++) {
        const topX = arena.w / 2 + i * 90;
        const botX = arena.w / 2 + i * 135;
        ctx.beginPath();
        ctx.moveTo(topX, groundY);
        ctx.lineTo(botX, arena.h);
        ctx.stroke();
      }

      // Illuminated stage ground trim
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.fillRect(0, groundY - 1, arena.w, 3);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(arena.w, groundY);
      ctx.stroke();

      // Center stage divider tick
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.fillRect(arena.w / 2 - 2, groundY, 4, 14);

      // Stage ceiling boundary subtle rail
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(4, 4, arena.w - 8, arena.h - 8);

      // 2. Side-View One-Way Battle Platforms
      for (const o of arena.obstacles) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.fillRect(o.x + 4, o.y + 5, o.w, o.h);

        ctx.fillStyle = '#1b263b';
        ctx.fillRect(o.x, o.y, o.w, o.h);

        // Luminous top landing strip (signals one-way jump-through platform)
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(o.x, o.y, o.w, 2.5);

        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(o.x, o.y, o.w, o.h);
      }

      // 3. Tactical AI Overlay (target lines, waypoints)
      if (overlayRef.current) {
        for (const f of arena.fighters) {
          if (f.dead) continue;
          const isSel = f.id === selectedRef.current;
          const tgt = f.ai && f.ai.debug.targetId ? arena.byId(f.ai.debug.targetId) : null;
          if (tgt && !tgt.dead && isSel) {
            ctx.save();
            ctx.setLineDash([5, 5]);
            ctx.strokeStyle = 'rgba(96, 165, 250, 0.38)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(f.x, f.y);
            ctx.lineTo(tgt.x, tgt.y);
            ctx.stroke();
            ctx.restore();
          }
          if (f.intent && f.intent.mode === 'move' && isSel) {
            ctx.save();
            ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(f.intent.tx, f.intent.ty, 7, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 4. Effects under fighters (aoe rings, afterimages)
      for (const fx of arena.effects) {
        const p = Math.min(1, fx.t / fx.dur);
        if (fx.kind === 'afterimage') {
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.42;
          ctx.fillStyle = fx.color;
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, fx.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (fx.kind === 'aoe' || fx.kind === 'ring' || fx.kind === 'burst') {
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.72;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = fx.kind === 'burst' ? 4.5 : 2.5;
          const rad = fx.kind === 'aoe' ? fx.r * (0.45 + 0.55 * p) : fx.r * (0.3 + 0.7 * p);
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, rad, 0, Math.PI * 2);
          ctx.stroke();
          if (fx.kind === 'aoe' || fx.kind === 'burst') {
            ctx.globalAlpha = (1 - p) * 0.16;
            ctx.fillStyle = fx.color;
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 5. Fighters
      const sortedFighters = [...arena.fighters].sort((a, b) => a.y - b.y);
      for (const f of sortedFighters) {
        drawFighter(ctx, arena, f, f.id === selectedRef.current, arena.time);
      }

      // 5b. De-overlapped Tactical AI Overlay Intention Labels
      if (overlayRef.current) {
        const placedBoxes: Array<{ cx: number; cy: number; w: number; h: number }> = [];
        ctx.save();
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const f of sortedFighters) {
          if (f.dead || !f.ai || !f.ai.debug.intention) continue;
          const text = String(f.ai.debug.intention);
          const tw = ctx.measureText(text).width;
          const bw = tw + 10;
          const bh = 14;
          const cx = Math.max(bw / 2 + 6, Math.min(arena.w - bw / 2 - 6, f.x));
          let cy = Math.min(arena.h - 10, f.y + f.radius + 14);
          for (let attempt = 0; attempt < 4; attempt++) {
            const collides = placedBoxes.some(
              (b) => Math.abs(cx - b.cx) < (bw + b.w) * 0.5 + 4 && Math.abs(cy - b.cy) < bh + 2
            );
            if (!collides) break;
            cy = cy + 16 <= arena.h - 8 ? cy + 16 : cy - 16;
          }
          placedBoxes.push({ cx, cy, w: bw, h: bh });
          ctx.fillStyle = 'rgba(9, 13, 20, 0.8)';
          ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.lineWidth = 1;
          ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
          ctx.fillStyle = f.id === selectedRef.current ? '#bae6fd' : '#93c5fd';
          ctx.fillText(text, cx, cy + 0.5);
        }
        ctx.restore();
      }

      // 6. Projectiles & Energy Beams (Kamehameha, Prism Beam, Volt Lance)
      for (const pr of arena.projectiles) {
        ctx.save();
        const ang = Math.atan2(pr.vy, pr.vx);
        if (pr.beam) {
          const distFromStart = Math.hypot(pr.x - (pr.startX ?? pr.x), pr.y - (pr.startY ?? pr.y));
          const tailLen = Math.min(185, Math.max(36, distFromStart));
          const tx = pr.x - Math.cos(ang) * tailLen;
          const ty = pr.y - Math.sin(ang) * tailLen;

          ctx.strokeStyle = pr.color;
          ctx.globalAlpha = 0.45;
          ctx.lineWidth = pr.radius * 1.45;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(pr.x, pr.y);
          ctx.stroke();

          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = pr.radius * 0.65;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(pr.x, pr.y);
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(pr.x, pr.y, pr.radius * 0.72, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = pr.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(pr.x, pr.y, pr.radius * 0.95, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.strokeStyle = pr.color;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = pr.radius * 0.9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pr.x, pr.y);
          ctx.lineTo(pr.x - Math.cos(ang) * 26, pr.y - Math.sin(ang) * 26);
          ctx.stroke();

          ctx.globalAlpha = 1;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(pr.x, pr.y, pr.radius * 0.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = pr.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(pr.x, pr.y, pr.radius * 0.85, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 7. Top effects (slashes, sparks, floating callouts)
      for (const fx of arena.effects) {
        const p = Math.min(1, fx.t / fx.dur);
        if (fx.kind === 'slash') {
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.9;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, fx.r * (0.7 + 0.3 * p), fx.ang - 0.9, fx.ang + 0.9);
          ctx.stroke();
          ctx.restore();
        } else if (fx.kind === 'spark') {
          ctx.save();
          ctx.globalAlpha = 1 - p;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2;
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + fx.x * 0.1;
            const r1 = fx.r * 0.25 * p;
            const r2 = fx.r * (0.35 + 0.65 * p);
            ctx.beginPath();
            ctx.moveTo(fx.x + Math.cos(a) * r1, fx.y + Math.sin(a) * r1);
            ctx.lineTo(fx.x + Math.cos(a) * r2, fx.y + Math.sin(a) * r2);
            ctx.stroke();
          }
          ctx.restore();
        } else if (fx.kind === 'dash') {
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.65;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(fx.x, fx.y);
          ctx.lineTo(fx.x - Math.cos(fx.ang) * 44, fx.y - Math.sin(fx.ang) * 44);
          ctx.stroke();
          ctx.restore();
        } else if (fx.kind === 'callout' || fx.kind === 'levelup' || (fx.kind === 'burst' && fx.label)) {
          ctx.save();
          ctx.globalAlpha = 1 - Math.pow(p, 1.8);
          ctx.font = '700 13px "Barlow Condensed", sans-serif';
          ctx.textAlign = 'center';
          const yOff = fx.y - p * 22;
          ctx.fillStyle = '#090d14';
          ctx.fillText(fx.label || fx.text, fx.x + 1, yOff + 1);
          ctx.fillStyle = fx.color || '#ffffff';
          ctx.fillText(fx.label || fx.text, fx.x, yOff);
          ctx.restore();
        }
      }

      ctx.restore();

      uiSyncAcc += rawDt;
      if (uiSyncAcc >= 0.08) {
        uiSyncAcc = 0;
        onTickRef.current();
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [arena]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !arena) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * arena.w;
    const y = ((e.clientY - rect.top) / rect.height) * arena.h;
    let closest: any = null;
    let bestD = 42;
    for (const f of arena.fighters) {
      const d = Math.hypot(f.x - x, f.y - y);
      if (d < bestD) {
        bestD = d;
        closest = f;
      }
    }
    if (closest) onSelectFighter(closest.id);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="arena-canvas"
      onClick={handleCanvasClick}
      className="block w-full aspect-[5/3] rounded-lg border border-slate-800 bg-[#090e1a] cursor-pointer"
    />
  );
};

function drawFighter(
  ctx: CanvasRenderingContext2D,
  arena: any,
  f: any,
  isSelected: boolean,
  time: number
) {
  const formColor = (f.form && f.form.color) || f.def.color;
  const accentColor = (f.form && f.form.accent) || '#93c5fd';
  const mainColor = f.c.color && f.formId === 'base' ? f.c.color : formColor;
  const aim = Number.isFinite(f.aimAng) ? f.aimAng : f.face;

  const spriteAsset = f.def ? getFighterSpriteSheet(f.def.id, f.formId || 'base') : null;
  const usingSprite = Boolean(spriteAsset && spriteAsset.img);
  const spriteFrame = spriteAsset ? selectFighterAnimation(f, time, spriteAsset.spec) : null;

  ctx.save();
  if (f.dead) ctx.globalAlpha = 0.34;

  // Motion trail
  if (!f.dead && f.trail && f.trail.length > 1) {
    const trailScale = spriteAsset ? spriteAsset.spec.displayHeight / Math.max(1, spriteAsset.spec.baseHeight) : 1;
    const facingLeft = Math.cos(f.face) < 0;
    for (let i = 0; i < f.trail.length; i++) {
      const tr = f.trail[i];
      if (usingSprite && spriteAsset && spriteAsset.img && spriteFrame) {
        const dw = spriteFrame.frame.w * trailScale;
        const dh = spriteFrame.frame.h * trailScale;
        ctx.save();
        ctx.globalAlpha = tr.a * 0.22;
        ctx.translate(tr.x, tr.y);
        if (facingLeft) ctx.scale(-1, 1);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          spriteAsset.img,
          spriteFrame.frame.x,
          spriteFrame.frame.y,
          spriteFrame.frame.w,
          spriteFrame.frame.h,
          -dw / 2,
          f.radius * 0.85 - dh,
          dw,
          dh
        );
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = tr.a * 0.28;
        ctx.fillStyle = tr.color || mainColor;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, f.radius * (0.55 + (i / f.trail.length) * 0.35), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Projected Side-View Ground / Platform Shadow
  const groundY = arena.groundY || 528;
  let shadowY = groundY;
  for (const o of arena.obstacles || []) {
    if (f.x >= o.x - 6 && f.x <= o.x + o.w + 6 && o.y >= f.y + f.radius - 6 && o.y < shadowY) {
      shadowY = o.y;
    }
  }
  const altitude = Math.max(0, shadowY - (f.y + f.radius));
  const shadowScale = Math.max(0.35, 1 - altitude / 280);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.46 * shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(f.x, shadowY + 1, f.radius * 0.95 * shadowScale, f.radius * 0.26 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Selection ring
  if (isSelected && !f.dead) {
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.52)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(f.x, f.y - 4, f.radius + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Combo Hiccup flash ring (signals reversal opening!)
  if (!f.dead && f.hiccupWindow > 0) {
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.globalAlpha = 0.55 + Math.sin(time * 24) * 0.3;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(f.x, f.y - 4, f.radius + 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Windup telegraph (aims in full 2D along f.aimAng)
  if (!f.dead && f.state === 'windup' && f.act && f.act.move) {
    const m = f.act.move;
    const prog = Math.min(1, f.act.t / Math.max(0.05, m.windup));
    ctx.save();
    ctx.strokeStyle = prog > 0.7 ? '#f59e0b' : '#fbbf24';
    ctx.globalAlpha = 0.45 + prog * 0.4;
    ctx.lineWidth = 2;
    if (m.kind === 'aoe') {
      ctx.beginPath();
      ctx.arc(f.x, f.y, m.radius * prog, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.kind === 'projectile' || m.kind === 'charge' || m.kind === 'homing') {
      const len = m.kind === 'projectile' ? 160 : (m.lunge || 400) * (m.active || 0.25);
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x + Math.cos(aim) * len * prog, f.y + Math.sin(aim) * len * prog);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(
        f.x + Math.cos(aim) * (m.reach * 0.7),
        f.y + Math.sin(aim) * (m.reach * 0.7),
        m.radius * (0.4 + 0.6 * prog),
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Transformation Aura (Sonic + Goku forms)
  if (!f.dead && f.formId !== 'base') {
    const pulse = 1 + Math.sin(time * 13) * 0.09;
    const auraColor = f.formId === 'hyper' ? `hsl(${(time * 240) % 360}, 90%, 72%)` : accentColor;
    let glowStop = 'rgba(125, 211, 252, 0.34)';
    if (f.formId === 'super' || f.formId === 'ssj') glowStop = 'rgba(250, 204, 21, 0.36)';
    else if (f.formId === 'kaioken') glowStop = 'rgba(239, 68, 68, 0.38)';
    else if (f.formId === 'ssjg') glowStop = 'rgba(244, 63, 94, 0.36)';
    else if (f.formId === 'ssb') glowStop = 'rgba(6, 182, 212, 0.38)';
    else if (f.formId === 'werehog') glowStop = 'rgba(168, 85, 247, 0.32)';

    ctx.save();
    const grad = ctx.createRadialGradient(f.x, f.y - 6, 4, f.x, f.y - 6, (f.radius + 17) * pulse);
    grad.addColorStop(0, glowStop);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(f.x, f.y - 6, (f.radius + 17) * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = auraColor;
    ctx.globalAlpha = 0.54;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(f.x, f.y - 4, (f.radius + 8) * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Body Rendering
  ctx.save();
  ctx.translate(f.x, f.y);
  if (f.state === 'dodge') ctx.globalAlpha *= 0.58;

  if (usingSprite && spriteAsset && spriteAsset.img && spriteFrame) {
    const { img, spec } = spriteAsset;
    const { anim, frame } = spriteFrame;
    const facingLeft = Math.cos(f.face) < 0;
    const pxScale = spec.displayHeight / Math.max(1, spec.baseHeight);
    const dw = frame.w * pxScale;
    const dh = frame.h * pxScale;

    ctx.save();
    if (facingLeft) ctx.scale(-1, 1);

    if (f.state === 'active' || f.state === 'dodge') {
      const localAng = Math.atan2(Math.sin(aim), Math.abs(Math.cos(aim)));
      ctx.rotate(localAng * 0.22);
    }

    if (f.state === 'active') ctx.scale(1.06, 0.95);
    else if (f.state === 'hurt') ctx.scale(0.92, 1.08);

    if (f.hitFlash > 0 && 'filter' in ctx) {
      ctx.filter = 'brightness(2.6) saturate(0.2)';
    }

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      img,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      -dw / 2,
      f.radius * 0.85 - dh,
      dw,
      dh
    );
    ctx.restore();

    // Spin blur overlay on high-speed dashes/homing/spin moves
    if (!f.dead && anim === 'spin' && (f.state === 'active' || f.state === 'windup')) {
      ctx.save();
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.5;
      const spinA = time * 26;
      for (let k = 0; k < 2; k++) {
        const a = spinA + k * Math.PI;
        ctx.beginPath();
        ctx.arc(0, -6, f.radius * 0.98, a, a + 1.3);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Block shield arc
    if (f.state === 'block') {
      ctx.save();
      ctx.rotate(f.face);
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -4, f.radius + 7, -1.05, 1.05);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Non-sprite fighters (Titan, Volt, Shade) rendered for Side-View facing left/right cleanly
    const facingLeft = Math.cos(f.face) < 0;
    ctx.save();
    if (facingLeft) ctx.scale(-1, 1);
    if (f.state === 'active') ctx.scale(1.12, 0.9);
    else if (f.state === 'hurt') ctx.scale(0.88, 1.12);

    const r = f.def.id === 'titan' ? f.radius * 1.14 : f.radius;
    ctx.fillStyle = f.hitFlash > 0 ? '#ffffff' : mainColor;

    if (f.def.id === 'titan') {
      ctx.beginPath();
      ctx.roundRect(-r * 0.95, -r * 1.15, r * 1.9, r * 2.0, 6);
      ctx.fill();
      ctx.strokeStyle = '#0b0f17';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = accentColor;
      ctx.fillRect(r * 0.25, -r * 0.8, r * 0.55, r * 0.45);
      ctx.fillRect(r * 0.25, r * 0.15, r * 0.55, r * 0.45);
    } else {
      ctx.beginPath();
      ctx.arc(0, -2, r * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0f17';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(r * 0.95, -2);
      ctx.lineTo(r * 0.15, -r * 0.44);
      ctx.lineTo(r * 0.15, r * 0.4);
      ctx.closePath();
      ctx.fill();
    }

    if (f.state === 'block') {
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -2, r + 6, -1.05, 1.05);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  // Overhead compact nameplate & mini HP bar
  if (!f.dead) {
    const bw = 44;
    const bx = f.x - bw / 2;
    const spriteTopClearance =
      usingSprite && spriteAsset
        ? Math.max(f.radius + 18, spriteAsset.spec.displayHeight - f.radius * 0.85 + 10)
        : f.radius + 18;
    const by = f.y - spriteTopClearance;
    ctx.fillStyle = 'rgba(13, 17, 23, 0.85)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
    const pct = Math.max(0, Math.min(1, f.hp / Math.max(1, f.maxHp)));
    ctx.fillStyle = pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(bx, by, bw * pct, 4);

    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    const label = f.formId !== 'base' ? `${f.name} · ${f.form.name.replace('Super Saiyan ', 'SS')}` : f.name;
    ctx.fillText(label, f.x, by - 4);
  }

  ctx.restore();
}
