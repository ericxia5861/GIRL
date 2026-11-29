const $ = (id) => document.getElementById(id);
const panel = $('panel');
const renderer = new Scenery($('road'));
let renderer3d = null;
function ensure3D() {
  if (renderer3d) return renderer3d.ready ? renderer3d : null;
  if (typeof Rome3D === 'undefined') return null;
  renderer3d = new Rome3D($('road3d'));
  return renderer3d.ready ? renderer3d : null;
}
let selected = 0,
  race = null,
  paused = false,
  frame = 0,
  last = 0;
let dismissed = null;
const held = new Map();
const storage = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem('redline-v1-' + key));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('redline-v1-' + key, JSON.stringify(value));
    } catch {}
  },
};
function readBest(m) {
  const n = storage.get(m.id);
  return Number.isFinite(n) && n > 0 ? n : null;
}
const times = missions.map(readBest);
window.addEventListener('storage', (event) => {
  if (event.key === null || missions.some((m) => event.key === 'redline-v1-' + m.id)) {
    missions.forEach((m, i) => { times[i] = readBest(m); });
    updateCount();
  }
});
async function saveBest(i, elapsed) {
  const mission = missions[i];
  const merge = () => {
    const stored = readBest(mission);
    const best = Math.min(stored ?? Infinity, times[i] ?? Infinity, elapsed);
    if (stored !== best) storage.set(mission.id, best);
    times[i] = best;
  };
  try {
    if (navigator.locks) {
      await navigator.locks.request('redline-best-' + mission.id, merge);
      return;
    }
  } catch {
    // Sandboxed previews may deny web locks as well as persistent storage.
  }
  merge();
}
let muted = storage.get('muted') === true;
let romeMode = storage.get('romeMode') === 'arcade' ? 'arcade' : 'ue5';
function use3D() {
  return Boolean(race && race.m.id === 'rome' && romeMode === 'ue5' && ensure3D());
}
function syncModeUI() {
  const isRome = selected === 0;
  const sw = $('modeSwitch');
  if (sw) {
    sw.hidden = !isRome;
    sw.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.mode === romeMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
  const active3d = use3D();
  $('road').hidden = active3d;
  $('road3d').hidden = !active3d;
  $('modeToggle').hidden = !race || race.m.id !== 'rome';
  $('modeToggle').textContent = active3d ? '切回 2.5D' : '切到 UE5 3D';
  $('camToggle').hidden = !active3d;
  if (active3d && renderer3d) {
    $('camToggle').textContent = renderer3d.camMode === 'cinema' ? '视角：影院' : '视角：追尾';
  }
}
let ac, engine, volume;
function enableAudio() {
  if (muted) return;
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      engine = ac.createOscillator();
      volume = ac.createGain();
      engine.type = 'triangle';
      volume.gain.value = 0;
      engine.connect(volume).connect(ac.destination);
      engine.start();
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  } catch {}
}
function tone(freq, duration = 0.14, type = 'sine') {
  if (!ac || muted || ac.state !== 'running') return;
  const osc = ac.createOscillator(),
    gain = ac.createGain(),
    t = ac.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.055, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + duration);
}
function engineSound() {
  if (!ac || !volume) return;
  const driving = race && race.phase === 'run' && !paused && !muted;
  volume.gain.setTargetAtTime(driving ? 0.028 : 0, ac.currentTime, 0.05);
  if (driving)
    engine.frequency.setTargetAtTime(
      32 + race.speed * 0.9 + (race.boosting ? 12 : 0),
      ac.currentTime,
      0.07,
    );
}
function soundLabel() {
  $('sound')
    .querySelector('use')
    .setAttribute('href', muted ? '#i-muted' : '#i-sound');
  $('sound').setAttribute('aria-label', muted ? '开启音效' : '关闭音效');
  $('sound').title = muted ? '开启音效' : '关闭音效';
}
$('sound').onclick = () => {
  muted = !muted;
  storage.set('muted', muted);
  soundLabel();
  enableAudio();
  engineSound();
  tone(500);
};
function node(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function number(i) {
  return String(i + 1).padStart(2, '0');
}
function pick(i) {
  selected = i;
  const m = missions[i];
  $('heroTitle').textContent = m.title;
  $('heroEn').textContent = m.english;
  $('brief').textContent = m.brief;
  $('location').textContent = m.place;
  $('heroArt').src = 'assets/' + m.id + '.webp';
  [...$('missions').children].forEach((card, n) => {
    card.classList.toggle('selected', n === i);
    card.setAttribute('aria-pressed', String(n === i));
    card.querySelector('.tick').hidden = n !== i;
  });
  [...$('slides').children].forEach((dot, n) => {
    dot.classList.toggle('chosen', n === i);
    dot.setAttribute('aria-pressed', String(n === i));
  });
  syncModeUI();
}
function updateCount() {
  $('completeCount').innerHTML =
    '<strong>' + times.filter(Boolean).length + '</strong> / 3 已完成';
}
function menu() {
  missions.forEach((m, i) => {
    const card = node('button', 'card');
    card.setAttribute('aria-label', '选择' + m.title + '，' + m.mode);
    const thumb = node('div', 'thumb'),
      image = node('img');
    image.src = 'assets/' + m.id + '.webp';
    image.alt = '';
    thumb.append(image, node('span', 'tag', 'MISSION ' + number(i)));
    const bottom = node('div', 'card-foot'),
      title = node('div'),
      mode = node('div', 'mode');
    title.append(node('strong', '', m.title), node('small', '', m.english));
    mode.append(node('i'), document.createTextNode(m.mode));
    bottom.append(title, mode);
    card.append(thumb, bottom, node('span', 'tick', '✓'));
    card.onclick = () => pick(i);
    $('missions').append(card);
    const dot = node('button');
    dot.setAttribute('aria-label', '查看' + m.title);
    dot.onclick = () => pick(i);
    $('slides').append(dot);
  });
  pick(0);
  updateCount();
  soundLabel();
}
function clearKeys() {
  held.clear();
  document
    .querySelectorAll('.touch .down')
    .forEach((b) => b.classList.remove('down'));
}
function closePanel(resume = true) {
  const cb = dismissed;
  dismissed = null;
  if (panel.open) panel.close();
  if (resume && cb) cb();
}
function showPanel(code, title, body, actions, onDismiss) {
  closePanel(false);
  dismissed = onDismiss;
  $('dialogCode').textContent = code;
  $('dialogTitle').textContent = title;
  $('dialogBody').replaceChildren(body);
  $('actions').replaceChildren();
  for (const [text, action, primary] of actions) {
    const b = node('button', primary ? 'primary' : 'neutral', text);
    b.onclick = () => {
      closePanel(false);
      action();
    };
    $('actions').append(b);
  }
  $('close').hidden = !onDismiss;
  panel.showModal();
  const focus = $('actions').querySelector('button') || $('close');
  focus.focus({ preventScroll: true });
}
function row(left, right) {
  const el = node('div', 'row');
  el.append(node('strong', '', left), node('span', '', right));
  return el;
}
function home() {
  cancelAnimationFrame(frame);
  frame = 0;
  clearKeys();
  race = null;
  paused = false;
  engineSound();
  closePanel(false);
  $('drive').hidden = true;
  $('garage').hidden = false;
  updateCount();
  $('launch').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function freeze() {
  cancelAnimationFrame(frame);
  frame = 0;
  paused = true;
  clearKeys();
  engineSound();
}
function resume() {
  if (!race || race.phase === 'result') return;
  paused = false;
  last = 0;
  clearKeys();
  enableAudio();
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
  $('pause').focus({ preventScroll: true });
}
function pauseMenu() {
  if (!race || race.phase === 'result') return;
  freeze();
  showPanel(
    'PAUSED',
    '驾驶暂停',
    node(
      'p',
      '',
      race.m.title + ' · ' + Math.floor(race.z) + ' / ' + race.m.length + ' 米',
    ),
    [
      ['继续驾驶', resume, true],
      ['重新开始', () => start(selected)],
      ['选择场景', home],
    ],
    resume,
  );
}
function guide() {
  if (race && race.phase === 'result') return;
  if (race) freeze();
  const body = node('div');
  for (const [a, b] of [
    ['转向', 'A / D 或 ← / →'],
    ['加速 / 刹车', 'W / S 或 ↑ / ↓'],
    ['释放氮气', '按住空格，松开后回充'],
    ['暂停', 'Esc / P'],
  ])
    body.append(row(a, b));
  body.append(
    node(
      'p',
      'small-note',
      '车辆自动巡航。触屏可同时按住方向和加速，碰撞三次会结束本次行动。',
    ),
  );
  showPanel(
    'DRIVER MANUAL',
    '操作指南',
    body,
    [
      [
        '知道了',
        () => {
          if (race) resume();
        },
        true,
      ],
    ],
    () => {
      if (race) resume();
    },
  );
}
function records() {
  if (race && race.phase === 'result') return;
  if (race) freeze();
  const body = node('div');
  missions.forEach((m, i) =>
    body.append(
      row(m.title, times[i] ? times[i].toFixed(2) + ' 秒' : '尚未通关'),
    ),
  );
  body.append(
    node('p', 'small-note', '记录每个场景的最快通关时间，保存在当前浏览器。'),
  );
  showPanel(
    'PERSONAL BEST',
    '驾驶记录',
    body,
    [
      [
        '返回',
        () => {
          if (race) resume();
        },
        true,
      ],
    ],
    () => {
      if (race) resume();
    },
  );
}
function start(i) {
  cancelAnimationFrame(frame);
  closePanel(false);
  clearKeys();
  pick(i);
  race = new Race(missions[i]);
  paused = false;
  $('garage').hidden = true;
  $('drive').hidden = false;
  $('raceName').textContent = race.m.title;
  $('raceCode').textContent =
    'MISSION ' + number(i) + ' / ' + race.m.english + (i === 0 && romeMode === 'ue5' ? ' · UE5 3D' : '');
  syncModeUI();
  $('pause').focus({ preventScroll: true });
  window.scrollTo(0, 0);
  enableAudio();
  tone(330);
  render();
  last = 0;
  frame = requestAnimationFrame(tick);
}
async function finish() {
  engineSound();
  clearKeys();
  const win = race.outcome === 'win',
    elapsed = race.elapsed;
  const body = node('div');
  if (win) {
    await saveBest(selected, elapsed);
    body.append(
      node(
        'p',
        '',
        [
          '左侧铁块击中了雷球，台伯河上溅起水柱。',
          '赛车越过了断层，潜艇被甩在冰隙另一侧。',
          '你率先越线，赢得了哈瓦那一英里。',
        ][selected],
      ),
    );
    body.append(
      row('通关用时', elapsed.toFixed(2) + ' 秒'),
      row('个人最佳', times[selected].toFixed(2) + ' 秒'),
    );
    tone(720, 0.38);
  } else {
    body.append(
      node('p', '', race.reason),
      row('行驶距离', Math.floor(race.z) + ' 米'),
    );
    tone(145, 0.34, 'triangle');
  }
  const actions = win
    ? [
        ['下一场景', () => start((selected + 1) % missions.length), true],
        ['再次挑战', () => start(selected)],
        ['行动中心', home],
      ]
    : [
        ['重新挑战', () => start(selected), true],
        ['行动中心', home],
      ];
  showPanel(
    win ? 'MISSION COMPLETE' : 'RETRY MISSION',
    win ? '行动完成' : '行动失败',
    body,
    actions,
    home,
  );
}
function render() {
  (use3D() ? renderer3d : renderer).draw(race);
  const progress = race.z / race.m.length;
  $('distance').style.width = progress * 100 + '%';
  $('speed').textContent = Math.round(race.speed * 3.6);
  $('nitro').style.width = race.fuel + '%';
  $('nitroPct').textContent = Math.round(race.fuel) + '%';
  $('timer').textContent =
    Math.max(0, race.m.limit - race.elapsed).toFixed(1) + ' s';
  $('health').textContent =
    '◼'.repeat(race.health) + '◻'.repeat(3 - race.health);
  let goal = race.m.length - race.z < 280 ? race.m.finalGoal : race.m.goal;
  if (race.m.id === 'havana' && race.phase === 'run')
    goal +=
      (race.z > race.rival ? ' · 领先 ' : ' · 落后 ') +
      Math.abs(Math.round(race.z - race.rival)) +
      ' m';
  $('goal').textContent = goal;
  if ($('signal').textContent !== race.cue) $('signal').textContent = race.cue;
}
function tick(now) {
  frame = 0;
  if (!race || paused) return;
  let remaining = last ? Math.min(0.15, (now - last) / 1000) : 0;
  last = now;
  const keys = Object.fromEntries([...held.values()].map((k) => [k, true]));
  const phase = race.phase,
    count = Math.ceil(race.countdown),
    health = race.health,
    film = race.film;
  while (remaining > 0) {
    const step = Math.min(remaining, 1 / 60);
    race.step(step, keys);
    remaining -= step;
  }
  if (phase === 'countdown' && count !== Math.ceil(race.countdown))
    tone(race.phase === 'run' ? 660 : 330);
  if (health > race.health) tone(81, 0.24, 'sawtooth');
  if (
    race.phase === 'film' &&
    (phase === 'run' ||
      (race.m.id === 'rome' &&
        ((film < 0.85 && race.film >= 0.85) ||
          (film < 2.28 && race.film >= 2.28) ||
          (film < 3.55 && race.film >= 3.55))))
  )
    tone(race.film >= 3.5 ? 78 : 105, 0.32, 'triangle');
  render();
  engineSound();
  if (race.phase === 'result') {
    finish();
    return;
  }
  frame = requestAnimationFrame(tick);
}
$('launch').onclick = () => start(selected);
$('modeSwitch').querySelectorAll('button').forEach((b) => {
  b.onclick = () => {
    romeMode = b.dataset.mode;
    storage.set('romeMode', romeMode);
    syncModeUI();
  };
});
$('modeToggle').onclick = () => {
  romeMode = romeMode === 'ue5' ? 'arcade' : 'ue5';
  storage.set('romeMode', romeMode);
  syncModeUI();
  if (race) render();
};
$('camToggle').onclick = () => {
  if (!renderer3d) return;
  renderer3d.camMode = renderer3d.camMode === 'chase' ? 'cinema' : 'chase';
  syncModeUI();
  if (race) render();
};
$('pause').onclick = pauseMenu;
$('help').onclick = guide;
$('recordsTab').onclick = records;
$('homeTab').onclick = () => {
  if (race) pauseMenu();
  else $('hero').scrollIntoView({ block: 'nearest' });
};
document.querySelector('.brand').onclick = (e) => {
  e.preventDefault();
  if (race) pauseMenu();
  else window.scrollTo(0, 0);
};
$('close').onclick = () => closePanel();
panel.addEventListener('cancel', (e) => {
  e.preventDefault();
  if (dismissed) closePanel();
});
const bindings = {
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyW: 'gas',
  ArrowUp: 'gas',
  KeyS: 'brake',
  ArrowDown: 'brake',
  Space: 'boost',
};
window.addEventListener('keydown', (e) => {
  if (!race || panel.open) return;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault();
    if (!e.repeat) pauseMenu();
    return;
  }
  if (e.code === 'KeyC' && use3D() && !e.repeat) {
    e.preventDefault();
    renderer3d.camMode = renderer3d.camMode === 'chase' ? 'cinema' : 'chase';
    syncModeUI();
    return;
  }
  if (bindings[e.code]) {
    e.preventDefault();
    held.set(e.code, bindings[e.code]);
  }
});
window.addEventListener('keyup', (e) => held.delete(e.code));
for (const b of document.querySelectorAll('.touch button')) {
  b.onpointerdown = (e) => {
    if (!race || paused) return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    held.set(e.pointerId, b.dataset.key);
    b.classList.add('down');
  };
  b.onlostpointercapture =
    b.onpointercancel =
    b.onpointerup =
      (e) => {
        held.delete(e.pointerId);
        if (![...held.values()].includes(b.dataset.key))
          b.classList.remove('down');
      };
  b.oncontextmenu = (e) => e.preventDefault();
}
function pauseAway() {
  if (race && !panel.open && race.phase !== 'result') pauseMenu();
}
window.addEventListener('blur', pauseAway);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseAway();
});
window.addEventListener('resize', () => {
  if (race && paused) (use3D() ? renderer3d : renderer).draw(race);
});
menu();
