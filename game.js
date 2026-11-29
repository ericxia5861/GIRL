(() => {
  'use strict';

  const W = 400, H = 700;
  const GRAVITY = 0.38;
  const JUMP = -12;
  const SUPER_JUMP = -21;
  const FLY_SPEED = -14;
  const FLY_TIME = 180;
  const MOVE_SPEED = 6.2;
  const BEST_KEY = 'flyingWitchBest';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const wrap = document.getElementById('wrap');
  const $ = (id) => document.getElementById(id);

  function resize() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    const cw = Math.floor(W * scale), ch = Math.floor(H * scale);
    wrap.style.width = cw + 'px';
    wrap.style.height = ch + 'px';
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  // ---------- 声音 ----------
  let actx = null, muted = false;
  function beep(freq, dur, type = 'sine', vol = 0.12, slide = 0) {
    if (muted) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      const t0 = actx.currentTime;
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g).connect(actx.destination);
      o.start(t0);
      o.stop(t0 + dur);
    } catch (e) { /* 无声音也能玩 */ }
  }
  const sfx = {
    jump: () => beep(520, 0.15, 'sine', 0.1, 1.8),
    super: () => { beep(400, 0.35, 'triangle', 0.12, 3); },
    star: () => { beep(988, 0.08, 'square', 0.05); setTimeout(() => beep(1319, 0.12, 'square', 0.05), 60); },
    potion: () => { beep(300, 0.6, 'sawtooth', 0.06, 4); },
    shoot: () => beep(880, 0.12, 'triangle', 0.07, 0.5),
    kill: () => beep(220, 0.2, 'square', 0.08, 0.4),
    puff: () => beep(160, 0.15, 'triangle', 0.08, 0.6),
    die: () => beep(600, 0.8, 'sawtooth', 0.08, 0.15),
  };

  // ---------- 输入 ----------
  const keys = { left: false, right: false, fly: false };
  let touchFly = false;
  const touchDir = { left: false, right: false };
  let shootQueued = false;

  window.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = true;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = true;
    else if (k === 'f' || k === 'F' || k === 'Shift') keys.fly = true;
    else if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') {
      if (state === 'playing') shootQueued = true;
      e.preventDefault();
    } else if (k === 'Enter') {
      if (state === 'menu' || state === 'over') startGame();
      else if (state === 'paused') togglePause();
    } else if (k === 'p' || k === 'P' || k === 'Escape') togglePause();
    else if (k === 'm' || k === 'M') toggleMute();
    if (k.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
    else if (k === 'f' || k === 'F' || k === 'Shift') keys.fly = false;
  });
  window.addEventListener('blur', () => { keys.left = keys.right = keys.fly = false; });

  function updateTouches(e) {
    const rect = canvas.getBoundingClientRect();
    touchDir.left = touchDir.right = false;
    for (const t of e.touches) {
      if (t.target !== canvas) continue;
      if (t.clientX - rect.left < rect.width / 2) touchDir.left = true;
      else touchDir.right = true;
    }
  }
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    canvas.addEventListener(ev, (e) => { e.preventDefault(); updateTouches(e); }, { passive: false });
  }
  $('shootBtn').addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (state === 'playing') shootQueued = true;
  }, { passive: false });
  const flyBtn = $('flyBtn');
  flyBtn.addEventListener('touchstart', (e) => { e.preventDefault(); touchFly = true; }, { passive: false });
  for (const ev of ['touchend', 'touchcancel']) {
    flyBtn.addEventListener(ev, (e) => { e.preventDefault(); touchFly = false; }, { passive: false });
  }
  flyBtn.addEventListener('mousedown', () => { touchFly = true; });
  window.addEventListener('mouseup', () => { touchFly = false; });

  const holdingFly = () => state === 'playing' && (keys.fly || touchFly);
  const isFlying = () => !player.dead && (player.fly > 0 || player.holdFly);

  // ---------- 游戏状态 ----------
  let state = 'menu';
  let player, platforms, items, enemies, bolts, particles;
  let cameraY, lastPlatY, lastEnemyY, startY, height, starsGot, kills;
  let shootCd = 0, time = 0;
  let best = Number(localStorage.getItem(BEST_KEY)) || 0;

  const bgStars = Array.from({ length: 90 }, () => ({
    x: rand(0, W), y: rand(0, H), r: rand(0.5, 1.8), p: rand(0, Math.PI * 2),
  }));

  function reset() {
    platforms = [];
    items = [];
    enemies = [];
    bolts = [];
    particles = [];
    cameraY = 0;
    startY = H - 120;
    height = 0;
    starsGot = 0;
    kills = 0;
    lastEnemyY = 0;
    player = {
      x: W / 2 - 18, y: startY - 48, w: 36, h: 48,
      vx: 0, vy: 0, face: 1, fly: 0, squash: 0, dead: false, spin: 0,
    };
    platforms.push({ x: W / 2 - 60, y: startY, w: 120, h: 20, type: 'normal', vx: 0, broken: false, alpha: 1 });
    lastPlatY = startY;
    generate();
  }

  function difficulty() {
    return clamp((startY - lastPlatY) / 30000, 0, 1);
  }

  function addPlatform(y) {
    const d = difficulty();
    const w = 72 - d * 16;
    const x = rand(4, W - w - 4);
    const r = Math.random();
    let type = 'normal';
    if (r < 0.08 + d * 0.27) type = 'moving';
    else if (r < 0.14 + d * 0.38) type = 'fragile';
    const p = {
      x, y, w, h: 20, type, broken: false, alpha: 1, vy: 0,
      vx: type === 'moving' ? (Math.random() < 0.5 ? -1 : 1) * (0.9 + d * 2) : 0,
    };
    platforms.push(p);

    if (type !== 'fragile') {
      const q = Math.random();
      if (q < 0.06) {
        items.push({ kind: 'mushroom', plat: p, off: rand(6, p.w - 30), x: 0, y: y - 20, w: 24, h: 20 });
      } else if (q < 0.075 && startY - y > 800) {
        items.push({ kind: 'potion', plat: p, off: p.w / 2 - 11, x: 0, y: y - 30, w: 22, h: 28 });
      }
    }
  }

  function generate() {
    while (lastPlatY > cameraY - 120) {
      const d = difficulty();
      const gap = rand(45 + d * 55, 85 + d * 75);
      const y = lastPlatY - gap;
      addPlatform(y);

      if (Math.random() < 0.3) {
        items.push({ kind: 'star', x: rand(20, W - 40), y: y + gap / 2 - 10, w: 22, h: 22, p: rand(0, 6) });
      }

      const hgt = (startY - y) / 10;
      if (hgt > 400 && lastEnemyY - y > 500 && Math.random() < 0.05 + d * 0.08) {
        enemies.push({ baseX: rand(50, W - 94), x: 0, y: y + gap / 2 - 14, w: 44, h: 28, t: rand(0, 6), range: rand(30, 90), dead: false, vy: 0 });
        lastEnemyY = y;
      }
      lastPlatY = y;
    }
  }

  function burst(x, y, color, n = 10, speed = 3, size = 3) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(0.5, speed);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(25, 45), max: 45, color, size: rand(size * 0.5, size) });
    }
  }

  function jump(v) {
    player.vy = v;
    player.squash = 1;
    burst(player.x + player.w / 2, player.y + player.h, 'rgba(255,255,255,0.9)', 6, 2, 3);
  }

  function shoot() {
    if (shootCd > 0 || player.dead) return;
    shootCd = 14;
    const hx = player.x + player.w / 2 + player.face * 16;
    bolts.push({ x: hx, y: player.y - 4, vy: -13, life: 70 });
    sfx.shoot();
  }

  function die() {
    if (player.dead) return;
    player.dead = true;
    player.vy = -6;
    player.fly = 0;
    sfx.die();
    burst(player.x + player.w / 2, player.y + player.h / 2, '#ff6b9a', 20, 4, 4);
  }

  // ---------- 更新 ----------
  function update(f) {
    time += f;
    const demo = state === 'menu';
    const left = !demo && (keys.left || touchDir.left);
    const right = !demo && (keys.right || touchDir.right);
    const dir = (left ? -1 : 0) + (right ? 1 : 0);

    if (!player.dead) {
      player.vx += (dir * MOVE_SPEED - player.vx) * Math.min(1, 0.22 * f);
      if (dir) player.face = dir;
    } else {
      player.vx *= 0.95;
      player.spin += 0.2 * f;
    }
    player.x += player.vx * f;
    const cx = player.x + player.w / 2;
    if (cx < 0) player.x += W;
    else if (cx > W) player.x -= W;

    const prevBottom = player.y + player.h;
    const wasHolding = player.holdFly;
    player.holdFly = !player.dead && holdingFly();
    if (player.fly > 0 || player.holdFly) {
      if (player.fly > 0) player.fly -= f;
      player.vy = FLY_SPEED;
      if (Math.random() < 0.8) {
        particles.push({
          x: player.x + player.w / 2 + rand(-10, 10), y: player.y + player.h, vx: rand(-1, 1), vy: rand(1, 3),
          life: 35, max: 35, color: ['#ffe36e', '#ff8ad8', '#9be7ff'][Math.floor(rand(0, 3))], size: rand(2, 4),
        });
      }
      if (player.fly <= 0 && !player.holdFly) player.vy = -6;
    } else if (wasHolding) {
      player.vy = -6;
    } else {
      player.vy += GRAVITY * f;
    }
    player.y += player.vy * f;
    player.squash = Math.max(0, player.squash - 0.08 * f);

    // 平台移动
    for (const p of platforms) {
      if (p.type === 'moving') {
        p.x += p.vx * f;
        if (p.x < 0) { p.x = 0; p.vx *= -1; }
        if (p.x + p.w > W) { p.x = W - p.w; p.vx *= -1; }
      }
      if (p.broken) {
        p.vy += 0.4 * f;
        p.y += p.vy * f;
        p.alpha -= 0.04 * f;
      }
    }
    for (const it of items) {
      if (it.plat) {
        it.x = it.plat.x + it.off;
        if (it.plat.broken) it.gone = true;
      }
    }

    if (!isFlying() && player.vy > 0) {
      const bottom = player.y + player.h;
      let landed = false;
      for (const it of items) {
        if (it.kind !== 'mushroom' || it.gone) continue;
        if (prevBottom <= it.y + 6 && bottom >= it.y && player.x + player.w - 6 > it.x && player.x + 6 < it.x + it.w) {
          player.y = it.y - player.h;
          jump(SUPER_JUMP);
          it.squash = 1;
          sfx.super();
          burst(it.x + it.w / 2, it.y, '#ff6b6b', 12, 3, 3);
          landed = true;
          break;
        }
      }
      if (!landed) {
        for (const p of platforms) {
          if (p.broken) continue;
          if (prevBottom <= p.y + 4 && bottom >= p.y && player.x + player.w - 8 > p.x && player.x + 8 < p.x + p.w) {
            player.y = p.y - player.h;
            jump(JUMP);
            sfx.jump();
            if (p.type === 'fragile') {
              p.broken = true;
              sfx.puff();
              burst(p.x + p.w / 2, p.y + 8, 'rgba(200,200,215,0.9)', 14, 3, 6);
            }
            break;
          }
        }
      }
    }

    // 道具
    if (!player.dead) {
      for (const it of items) {
        if (it.gone || it.kind === 'mushroom') continue;
        if (overlap(player, it)) {
          it.gone = true;
          if (it.kind === 'star') {
            starsGot++;
            sfx.star();
            burst(it.x + it.w / 2, it.y + it.h / 2, '#ffe36e', 12, 3, 3);
          } else if (it.kind === 'potion') {
            player.fly = FLY_TIME;
            sfx.potion();
            burst(it.x + it.w / 2, it.y + it.h / 2, '#ff8ad8', 20, 4, 4);
          }
        }
      }
    }

    // 蝙蝠
    for (const e of enemies) {
      e.t += 0.04 * f;
      if (e.dead) {
        e.vy += 0.5 * f;
        e.y += e.vy * f;
        continue;
      }
      e.x = e.baseX + Math.sin(e.t) * e.range;
      e.y += Math.sin(e.t * 2.3) * 0.4 * f;
      if (player.dead) continue;
      const hit = { x: e.x + 4, y: e.y + 4, w: e.w - 8, h: e.h - 8 };
      if (overlap(player, hit)) {
        if (isFlying()) {
          killBat(e);
        } else if (player.vy > 0 && prevBottom <= e.y + 14) {
          killBat(e);
          player.y = e.y - player.h;
          jump(JUMP - 2);
        } else {
          die();
        }
      }
    }

    // 魔法弹
    if (shootQueued) { shoot(); shootQueued = false; }
    shootCd -= f;
    for (const b of bolts) {
      b.y += b.vy * f;
      b.life -= f;
      if (Math.random() < 0.7) {
        particles.push({ x: b.x + rand(-3, 3), y: b.y + 6, vx: rand(-0.5, 0.5), vy: rand(0.5, 1.5), life: 20, max: 20, color: '#c9a2ff', size: rand(1.5, 3) });
      }
      for (const e of enemies) {
        if (!e.dead && b.life > 0 && b.x > e.x && b.x < e.x + e.w && b.y > e.y - 6 && b.y < e.y + e.h) {
          killBat(e);
          b.life = 0;
        }
      }
    }
    bolts = bolts.filter((b) => b.life > 0);

    for (const p of particles) {
      p.x += p.vx * f;
      p.y += p.vy * f;
      p.vy += 0.05 * f;
      p.life -= f;
    }
    particles = particles.filter((p) => p.life > 0);

    // 镜头
    if (!player.dead) {
      const target = player.y - H * 0.42;
      if (target < cameraY) cameraY = target;
      height = Math.max(height, Math.floor((startY - player.h - player.y) / 10));
    }

    generate();
    const bottomLine = cameraY + H + 60;
    platforms = platforms.filter((p) => p.y < bottomLine && p.alpha > 0);
    items = items.filter((it) => !it.gone && it.y < bottomLine);
    enemies = enemies.filter((e) => e.y < bottomLine);

    if (!demo && player.y > cameraY + H + 40) gameOver();
  }

  function killBat(e) {
    e.dead = true;
    e.vy = -3;
    kills++;
    sfx.kill();
    burst(e.x + e.w / 2, e.y + e.h / 2, '#b48cff', 16, 4, 4);
  }

  function score() {
    return height + starsGot * 10 + kills * 20;
  }

  // ---------- 绘制 ----------
  function lerpColor(a, b, t) {
    const pa = [1, 3, 5].map((i) => parseInt(a.substr(i, 2), 16));
    const pb = [1, 3, 5].map((i) => parseInt(b.substr(i, 2), 16));
    return 'rgb(' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',') + ')';
  }
  const SKY = [
    { h: 0, top: '#3a2a6b', bot: '#f7a26b' },
    { h: 600, top: '#24185a', bot: '#a45a9a' },
    { h: 1500, top: '#140e3c', bot: '#4a3384' },
    { h: 4000, top: '#04020c', bot: '#1d1045' },
  ];
  function skyColors(h) {
    for (let i = 0; i < SKY.length - 1; i++) {
      const a = SKY[i], b = SKY[i + 1];
      if (h < b.h) {
        const t = (h - a.h) / (b.h - a.h);
        return [lerpColor(a.top, b.top, t), lerpColor(a.bot, b.bot, t)];
      }
    }
    const last = SKY[SKY.length - 1];
    return [last.top, last.bot];
  }

  function drawBackground() {
    const h = Math.max(0, (startY - (cameraY + H * 0.5)) / 10);
    const [top, bot] = skyColors(h);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, top);
    g.addColorStop(1, bot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const starAlpha = clamp(0.25 + h / 1200, 0.25, 1);
    for (const s of bgStars) {
      let y = (s.y - cameraY * 0.12) % H;
      if (y < 0) y += H;
      const tw = 0.6 + 0.4 * Math.sin(time * 0.05 + s.p);
      ctx.globalAlpha = starAlpha * tw;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s.x, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 月亮
    const my = 110 - cameraY * 0.03;
    if (my < H + 60) {
      ctx.save();
      ctx.shadowColor = '#fff6c8';
      ctx.shadowBlur = 30;
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.arc(310, my, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(220,200,150,0.5)';
      ctx.beginPath(); ctx.arc(298, my - 8, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(320, my + 10, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(322, my - 14, 4, 0, Math.PI * 2); ctx.fill();
    }

    // 地面的小镇（只在起点附近看得到）
    const groundY = startY + 60 - cameraY;
    if (groundY < H + 200) {
      ctx.fillStyle = '#2a1d4f';
      const houses = [[10, 70, 60], [70, 50, 90], [130, 80, 70], [250, 60, 100], [320, 70, 75]];
      for (const [x, w, hh] of houses) {
        ctx.fillRect(x, groundY - hh, w, hh + 200);
        ctx.beginPath();
        ctx.moveTo(x - 6, groundY - hh);
        ctx.lineTo(x + w / 2, groundY - hh - 30);
        ctx.lineTo(x + w + 6, groundY - hh);
        ctx.fill();
      }
      ctx.fillStyle = '#ffd36e';
      for (const [x, w, hh] of houses) {
        ctx.fillRect(x + w / 2 - 6, groundY - hh + 18, 12, 14);
      }
      ctx.fillStyle = '#1a1236';
      ctx.fillRect(0, groundY, W, 300);
    }
  }

  function cloudShape(x, y, w, h) {
    ctx.beginPath();
    const r = h * 0.55;
    ctx.ellipse(x + w / 2, y + h * 0.6, w / 2, h * 0.42, 0, 0, Math.PI * 2);
    ctx.moveTo(x + w * 0.3 + r, y + h * 0.45);
    ctx.arc(x + w * 0.3, y + h * 0.45, r, 0, Math.PI * 2);
    ctx.moveTo(x + w * 0.58 + r * 1.2, y + h * 0.3);
    ctx.arc(x + w * 0.58, y + h * 0.3, r * 1.2, 0, Math.PI * 2);
    ctx.moveTo(x + w * 0.8 + r * 0.8, y + h * 0.5);
    ctx.arc(x + w * 0.8, y + h * 0.5, r * 0.8, 0, Math.PI * 2);
  }

  function drawPlatform(p) {
    const y = p.y - cameraY;
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    const colors = {
      normal: ['#ffffff', '#d8d4f2'],
      moving: ['#ffd6f1', '#f39bd4'],
      fragile: ['#b9b6c9', '#7d7891'],
    }[p.type];
    ctx.fillStyle = colors[1];
    cloudShape(p.x, y + 4, p.w, p.h);
    ctx.fill();
    ctx.fillStyle = colors[0];
    cloudShape(p.x, y, p.w, p.h);
    ctx.fill();
    if (p.type === 'fragile') {
      ctx.strokeStyle = '#5d5872';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x + p.w * 0.4, y + 2);
      ctx.lineTo(p.x + p.w * 0.47, y + 10);
      ctx.lineTo(p.x + p.w * 0.42, y + 18);
      ctx.moveTo(p.x + p.w * 0.66, y + 4);
      ctx.lineTo(p.x + p.w * 0.6, y + 13);
      ctx.stroke();
    }
    if (p.type === 'moving') {
      ctx.fillStyle = '#c2508f';
      ctx.beginPath(); ctx.arc(p.x + p.w * 0.42, y + 11, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(p.x + p.w * 0.62, y + 11, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function starPath(cx, cy, R, r, rot = 0) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = rot - Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? R : r;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
  }

  function drawItem(it) {
    const y = it.y - cameraY;
    if (it.kind === 'star') {
      const bob = Math.sin(time * 0.08 + it.p) * 3;
      ctx.save();
      ctx.shadowColor = '#ffe36e';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#ffe36e';
      starPath(it.x + it.w / 2, y + it.h / 2 + bob, 11, 5, Math.sin(time * 0.05 + it.p) * 0.4);
      ctx.fill();
      ctx.restore();
    } else if (it.kind === 'mushroom') {
      it.squash = Math.max(0, (it.squash || 0) - 0.06);
      const s = 1 - it.squash * 0.35;
      const cx = it.x + it.w / 2, by = y + it.h;
      ctx.save();
      ctx.translate(cx, by);
      ctx.scale(1 + (1 - s) * 0.5, s);
      ctx.fillStyle = '#fff1dc';
      ctx.fillRect(-5, -10, 10, 10);
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.ellipse(0, -10, 13, 10, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-6, -14, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -16, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(8, -11, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (it.kind === 'potion') {
      const bob = Math.sin(time * 0.1) * 2;
      const cx = it.x + it.w / 2, top = y + bob;
      ctx.save();
      ctx.shadowColor = '#ff8ad8';
      ctx.shadowBlur = 16;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(cx, top + 18, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cx - 4, top + 2, 8, 10);
      ctx.restore();
      ctx.fillStyle = '#ff5fc8';
      ctx.beginPath();
      ctx.arc(cx, top + 18, 8, 0, Math.PI);
      ctx.fill();
      ctx.fillRect(cx - 8, top + 15, 16, 4);
      ctx.fillStyle = '#9a5b2e';
      ctx.fillRect(cx - 5, top, 10, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.arc(cx - 3, top + 14, 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawBat(e) {
    const x = e.x, y = e.y - cameraY;
    const cx = x + e.w / 2, cy = y + e.h / 2;
    const flap = Math.sin(time * 0.4 + e.t) * 8;
    ctx.save();
    if (e.dead) {
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI);
      ctx.translate(-cx, -cy);
      ctx.globalAlpha = 0.7;
    }
    ctx.fillStyle = '#3b1f5c';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(cx + s * 14, cy - 12 - flap, cx + s * 24, cy - 4 - flap);
      ctx.quadraticCurveTo(cx + s * 18, cy + 2, cx + s * 20, cy + 6);
      ctx.quadraticCurveTo(cx + s * 12, cy + 2, cx + s * 6, cy + 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 9, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - 4); ctx.lineTo(cx - 5, cy - 13); ctx.lineTo(cx - 2, cy - 6);
    ctx.moveTo(cx + 7, cy - 4); ctx.lineTo(cx + 5, cy - 13); ctx.lineTo(cx + 2, cy - 6);
    ctx.fill();
    ctx.fillStyle = '#ff3b5c';
    ctx.beginPath(); ctx.arc(cx - 3.5, cy, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 3.5, cy, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx - 3, cy + 5, 2, 3);
    ctx.fillRect(cx + 1, cy + 5, 2, 3);
    ctx.restore();
  }

  function drawWitch() {
    const p = player;
    const fx = p.x + p.w / 2;
    const fy = p.y + p.h - cameraY;
    const positions = [fx];
    if (fx < 30) positions.push(fx + W);
    if (fx > W - 30) positions.push(fx - W);
    for (const x of positions) drawWitchAt(x, fy);
  }

  function drawWitchAt(x, y) {
    const p = player;
    const sq = p.squash;
    const flying = isFlying();
    const capeFlap = Math.sin(time * 0.3) * 3 + clamp(p.vy, -12, 12) * 0.6;
    ctx.save();
    ctx.translate(x, y);
    if (p.dead) {
      ctx.translate(0, -24);
      ctx.rotate(p.spin);
      ctx.translate(0, 24);
    }
    ctx.scale(p.face * (1 + sq * 0.15), 1 - sq * 0.15);

    if (flying) {
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(time * 0.3);
      const g = ctx.createRadialGradient(0, -30, 5, 0, -30, 46);
      g.addColorStop(0, '#fff6a8');
      g.addColorStop(1, 'rgba(255,138,216,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, -30, 46, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 披风
    ctx.fillStyle = '#4a1f7a';
    ctx.beginPath();
    ctx.moveTo(-4, -32);
    ctx.quadraticCurveTo(-18 - capeFlap * 0.5, -18, -20 - capeFlap, -2 + capeFlap * 0.4);
    ctx.lineTo(-6, -8);
    ctx.closePath();
    ctx.fill();

    // 腿和靴子
    const legSpread = p.vy < 0 ? 2 : 4;
    ctx.fillStyle = '#fff';
    ctx.fillRect(-legSpread - 4, -12, 4, 9);
    ctx.fillRect(legSpread, -12, 4, 9);
    ctx.fillStyle = '#e8456b';
    ctx.fillRect(-legSpread - 4, -9, 4, 2);
    ctx.fillRect(legSpread, -9, 4, 2);
    ctx.fillStyle = '#2b1a3d';
    ctx.beginPath(); ctx.ellipse(-legSpread - 2, -2, 4.5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(legSpread + 3, -2, 4.5, 2.6, 0, 0, Math.PI * 2); ctx.fill();

    // 裙子
    ctx.fillStyle = '#8a4fe0';
    ctx.beginPath();
    ctx.moveTo(-7, -31);
    ctx.lineTo(7, -31);
    ctx.lineTo(14, -11);
    ctx.quadraticCurveTo(0, -8, -14, -11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe36e';
    ctx.fillRect(-7, -25, 14, 2.5);
    ctx.fillStyle = '#6a34b8';
    ctx.beginPath();
    ctx.moveTo(-14, -11);
    ctx.quadraticCurveTo(0, -8, 14, -11);
    ctx.lineTo(13, -13);
    ctx.quadraticCurveTo(0, -10, -13, -13);
    ctx.fill();

    // 后手
    ctx.strokeStyle = '#8a4fe0';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, -28);
    ctx.lineTo(-11, p.vy < 0 ? -36 : -20);
    ctx.stroke();

    // 头发（后）
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath(); ctx.arc(-2, -40, 12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-10, -30, 4, 7, 0.3, 0, Math.PI * 2); ctx.fill();

    // 脸
    ctx.fillStyle = '#ffe2c8';
    ctx.beginPath(); ctx.arc(1, -40, 10, 0, Math.PI * 2); ctx.fill();
    // 刘海
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath();
    ctx.moveTo(-9, -44);
    ctx.quadraticCurveTo(0, -38, 10, -45);
    ctx.lineTo(10, -49);
    ctx.lineTo(-9, -49);
    ctx.fill();
    // 眼睛
    ctx.fillStyle = '#2b1a3d';
    const blink = Math.sin(time * 0.03) > 0.97;
    if (p.dead) {
      ctx.strokeStyle = '#2b1a3d';
      ctx.lineWidth = 1.5;
      for (const ex of [1, 7]) {
        ctx.beginPath();
        ctx.moveTo(ex - 2, -42); ctx.lineTo(ex + 2, -38);
        ctx.moveTo(ex + 2, -42); ctx.lineTo(ex - 2, -38);
        ctx.stroke();
      }
    } else if (blink) {
      ctx.fillRect(-1, -40, 4, 1.5);
      ctx.fillRect(5, -40, 4, 1.5);
    } else {
      ctx.beginPath(); ctx.ellipse(1, -40, 1.8, 2.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(7, -40, 1.8, 2.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(1.6, -41, 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(7.6, -41, 0.8, 0, Math.PI * 2); ctx.fill();
    }
    // 腮红 + 嘴
    ctx.fillStyle = 'rgba(255,120,150,0.55)';
    ctx.beginPath(); ctx.arc(-3, -36, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(9, -36, 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a3384f';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (p.dead) ctx.arc(4, -33, 2, 0, Math.PI * 2);
    else ctx.arc(4, -36, 2.5, 0.2, Math.PI - 0.2);
    ctx.stroke();

    // 帽子
    ctx.fillStyle = '#3b1f6b';
    ctx.beginPath();
    ctx.ellipse(0, -48, 17, 4, -0.08, 0, Math.PI * 2);
    ctx.fill();
    const tipSway = Math.sin(time * 0.1) * 2 - clamp(p.vy, -12, 12) * 0.3;
    ctx.beginPath();
    ctx.moveTo(-10, -49);
    ctx.quadraticCurveTo(-6, -68, -12 + tipSway, -78);
    ctx.quadraticCurveTo(2, -70, 10, -49);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff8ad8';
    ctx.beginPath();
    ctx.moveTo(-10, -50);
    ctx.lineTo(10, -50);
    ctx.lineTo(9, -54);
    ctx.lineTo(-9, -54);
    ctx.fill();
    ctx.fillStyle = '#ffe36e';
    starPath(1, -52, 3.5, 1.6);
    ctx.fill();

    // 前手 + 魔法棒
    ctx.strokeStyle = '#8a4fe0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(5, -28);
    ctx.lineTo(13, -26);
    ctx.stroke();
    ctx.fillStyle = '#ffe2c8';
    ctx.beginPath(); ctx.arc(14, -26, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a4a22';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(13, -24);
    ctx.lineTo(18, -38);
    ctx.stroke();
    ctx.save();
    ctx.shadowColor = '#fff6a8';
    ctx.shadowBlur = shootCd > 6 ? 18 : 8;
    ctx.fillStyle = '#ffe36e';
    starPath(18.5, -40, 5, 2.2, time * 0.05);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function drawBolts() {
    for (const b of bolts) {
      const y = b.y - cameraY;
      ctx.save();
      ctx.shadowColor = '#d7b8ff';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#fff';
      starPath(b.x, y, 7, 3, time * 0.3);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y - cameraY, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    if (state === 'menu') return;
    ctx.save();
    ctx.font = 'bold 20px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textBaseline = 'top';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(40,20,80,0.8)';
    ctx.fillStyle = '#fff';
    const ht = '高度 ' + height + ' 米';
    ctx.strokeText(ht, 12, 12);
    ctx.fillText(ht, 12, 12);
    ctx.textAlign = 'right';
    const st = '★ ' + starsGot;
    ctx.fillStyle = '#ffe36e';
    ctx.strokeText(st, W - 12, 12);
    ctx.fillText(st, W - 12, 12);
    if (player.fly > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(W / 2 - 60, 18, 120, 8);
      ctx.fillStyle = '#ff8ad8';
      ctx.fillRect(W / 2 - 60, 18, 120 * (player.fly / FLY_TIME), 8);
    }
    ctx.restore();
  }

  function draw() {
    drawBackground();
    for (const p of platforms) drawPlatform(p);
    for (const it of items) drawItem(it);
    for (const e of enemies) drawBat(e);
    drawParticles();
    drawBolts();
    drawWitch();
    drawHUD();
  }

  // ---------- 流程 ----------
  function show(id, on) { $(id).classList.toggle('hidden', !on); }

  function startGame() {
    reset();
    keys.left = keys.right = false;
    state = 'playing';
    show('menu', false);
    show('over', false);
    show('pause', false);
    sfx.jump();
  }

  function gameOver() {
    state = 'over';
    const s = score();
    const isBest = s > best;
    if (isBest) {
      best = s;
      localStorage.setItem(BEST_KEY, String(best));
    }
    $('ovHeight').textContent = height;
    $('ovStars').textContent = starsGot;
    $('ovScore').textContent = s;
    $('bestOver').textContent = best;
    $('bestMenu').textContent = best;
    show('newBest', isBest);
    show('over', true);
  }

  function togglePause() {
    if (state === 'playing') { state = 'paused'; show('pause', true); }
    else if (state === 'paused') { state = 'playing'; show('pause', false); }
  }

  function toggleMute() {
    muted = !muted;
    $('muteBtn').textContent = muted ? '🔇' : '🔊';
  }

  $('startBtn').addEventListener('click', startGame);
  $('restartBtn').addEventListener('click', startGame);
  $('resumeBtn').addEventListener('click', togglePause);
  $('muteBtn').addEventListener('click', (e) => { e.currentTarget.blur(); toggleMute(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') togglePause(); });
  $('bestMenu').textContent = best;

  reset();
  let last = performance.now();
  function loop(now) {
    const f = Math.min((now - last) / 16.667, 3);
    last = now;
    if (state === 'playing' || state === 'menu') update(f);
    else if (state === 'over') time += f;
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window.__witch = { get state() { return state; }, get player() { return player; }, get height() { return height; } };
})();
