'use strict';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
// The playfield takes the shape of the screen, so its size changes with the window.
let W = 900, H = 630;
const STATS_KEY = 'novaguard-stats';
const COLORS = ['#7cf29c', '#ff7ad9', '#ffc14d', '#8aa8ff', '#ff6b6b', '#6ff0e0', '#d39bff', '#c6f25c', '#ff9f68', '#f2f2f2'];

let state = 'intro', last = 0, clock = 0, shake = 0, muted = false, audio = null, finger = null, overAt = 0, hudAt = 0;
let kills = 0, fired = 0, hits = 0, streak = 0, played = 0, resumeTo = 'play';
let level = 1, score = 0, lives = 3, patrol = 1, waveTimer = 0;
// Every list starts empty, because the drawing loop runs before the first game does.
let invaders = [], shots = [], booms = [];
const player = { x: W / 2, y: H - 46, safe: 0, cooldown: 0, tilt: 0 };
const keys = new Set();
let stars = [];
const touch = matchMedia('(pointer: coarse)').matches;
// A finger must not hide the ship.
const floor = () => H - (touch ? 90 : 46);

function resize() {
  const { width, height } = $('stage').getBoundingClientRect();
  if (!width || !height) return;
  const oldW = W;
  // Narrow screens show a narrower world, so that ships stay large enough to see.
  const scale = Math.min(width / (width < height ? 560 : 900), height / 630);
  W = width / scale; H = height / scale;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  stars = Array.from({ length: Math.round((W * H) / 3500) }, () => ({ x: rand(0, W), y: rand(0, H), z: rand(.15, 1) }));
  player.x = (player.x / oldW) * W;
  player.y = floor();
  for (const i of invaders) i.x = (i.x / oldW) * W;
  for (const s of shots) s.x = (s.x / oldW) * W;
}

/* Sound is synthesised, so there are no audio files to load. */
function unlockAudio() {
  const Audio_ = window.AudioContext || window.webkitAudioContext;
  if (!audio && Audio_) audio = new Audio_();
  audio?.resume();
}
function tone(freq, end, seconds, type = 'square', volume = .05) {
  if (muted || !audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(end, t + seconds);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(.001, t + seconds);
  osc.connect(gain).connect(audio.destination);
  osc.start(t); osc.stop(t + seconds);
}

function show(id) {
  for (const screen of ['intro', 'levelup', 'paused', 'over']) $(screen).hidden = screen !== id;
}

const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const accuracy = () => (fired ? Math.round((hits / fired) * 100) : 0);
const running = () => state === 'play' || state === 'levelup';
const cards = (list) => list.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('');

function records() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STATS_KEY)); } catch { /* unreadable records start again */ }
  // The score kept by the earlier version carries over.
  return saved ?? { games: 0, kills: 0, best: Number(localStorage.getItem('novaguard-best')) || 0, level: 0, accuracy: 0, runs: [] };
}

/** Adds the game just ended, or left, to the records. */
function record() {
  if (!fired && !score) return;
  const r = records();
  r.games++; r.kills += kills;
  r.best = Math.max(r.best, score); r.level = Math.max(r.level, level);
  if (fired >= 20) r.accuracy = Math.max(r.accuracy, accuracy());
  r.runs = [...r.runs, { score, level, kills, accuracy: accuracy(), time: Math.floor(played) }].sort((a, b) => b.score - a.score).slice(0, 5);
  localStorage.setItem(STATS_KEY, JSON.stringify(r));
}

function hud() {
  const values = {
    score, best: Math.max(score, records().best), level, lives: '▲'.repeat(Math.max(0, lives)) || '–', left: invaders.length,
    kills, acc: fired ? `${accuracy()}%` : '–', streak, time: time(played),
  };
  for (const [id, value] of Object.entries(values)) if ($(id).textContent !== String(value)) $(id).textContent = value;
  $('pause').disabled = $('exit').disabled = !running() && state !== 'paused';
  $('pause').textContent = state === 'paused' ? '▶ Resume' : '⏸ Pause';
}

function home() {
  state = 'intro';
  invaders = []; shots = []; booms = []; keys.clear(); finger = null;
  score = 0; level = 1; lives = 3; kills = fired = hits = streak = played = 0;
  const r = records();
  $('career').innerHTML = cards([['High score', r.best], ['Highest level', r.level || '–'], ['Games played', r.games], ['Invaders destroyed', r.kills], ['Best accuracy', r.accuracy ? `${r.accuracy}%` : '–']]);
  $('runs').innerHTML = r.runs.map((g, i) => `<tr><td>${i + 1}</td><td>${g.score}</td><td>${g.level}</td><td>${g.kills}</td><td>${g.accuracy}%</td><td>${time(g.time)}</td></tr>`).join('')
    || '<tr><td colspan="6">No games yet. Launch your first one.</td></tr>';
  show('intro');
  hud();
}

/** Twenty-four invaders in three rows of eight, which slide in from the top. */
function deploy() {
  shots = []; patrol = 1;
  // Eight across where there is room, six on a phone held upright; always twenty-four.
  const columns = W < 760 ? 6 : 8, gap = Math.min(130, (W - 160) / (columns - 1)), left = W / 2 - (gap * (columns - 1)) / 2;
  invaders = Array.from({ length: 24 }, (_, i) => ({ x: left + (i % columns) * gap, y: -260 + Math.floor(i / columns) * 68, row: Math.floor(i / columns), hp: 2, flash: 0 }));
}

function start() {
  unlockAudio();
  level = 1; score = 0; lives = 3; booms = [];
  kills = fired = hits = streak = played = 0;
  keys.clear(); finger = null;
  Object.assign(player, { x: W / 2, y: floor(), safe: 1.5, cooldown: 0 });
  deploy();
  state = 'play';
  show();
  hud();
}

function fire() {
  if (state !== 'play' || player.cooldown > 0) return;
  player.cooldown = .16;
  for (const dx of [-15, 15]) shots.push({ x: player.x + dx, y: player.y - 26, vx: 0, vy: -640, mine: true });
  fired += 2;
  tone(900, 200, .08);
}

function boom(x, y, size, color) {
  const ring = Math.random() < .35;
  booms.push({ x, y, size, ring, life: .55, color, bits: Array.from({ length: 22 }, () => ({ a: rand(0, 6.3), v: rand(.3, 1) })) });
  tone(rand(130, 190), 35, .25, 'sawtooth', .09);
}

function hit() {
  if (player.safe > 0) return;
  lives--; player.safe = 1.6; shake = 18;
  boom(player.x, player.y, 120, '#4de3ff');
  hud();
  if (lives > 0) return;
  state = 'over';
  overAt = performance.now();
  record();
  $('summary').innerHTML = cards([['Score', score], ['Best', records().best], ['Level', level], ['Destroyed', kills], ['Accuracy', `${accuracy()}%`], ['Time', time(played)]]);
  show('over');
}

function update(dt) {
  if (state === 'paused') return;
  clock += dt;
  shake = Math.max(0, shake - 55 * dt);
  for (const s of stars) { s.y += (10 + s.z * 70) * dt; if (s.y > H) { s.y = 0; s.x = rand(0, W); } }
  for (const b of booms) b.life -= dt;
  booms = booms.filter((b) => b.life > 0);
  if (state !== 'play' && state !== 'levelup') return;

  const held = (k) => (keys.has(k) ? 1 : 0);
  let dx = held('ArrowRight') - held('ArrowLeft');
  const dy = held('ArrowDown') - held('ArrowUp');
  if (finger !== null) dx = Math.max(-1, Math.min(1, (finger - player.x) / 30));
  played += dt;
  player.tilt += (dx - player.tilt) * Math.min(1, 10 * dt);
  player.x = Math.max(36, Math.min(W - 36, player.x + dx * 600 * dt));
  player.y = Math.max(floor() - 150, Math.min(floor(), player.y + dy * 340 * dt));
  player.safe -= dt; player.cooldown -= dt;
  if (keys.has(' ') || finger !== null) fire();

  // The block patrols from side to side and turns at either edge.
  const xs = invaders.map((i) => i.x);
  if (patrol > 0 && Math.max(...xs) > W - 48) patrol = -1;
  if (patrol < 0 && Math.min(...xs) < 48) patrol = 1;
  for (const i of invaders) {
    i.flash -= dt;
    const home = 92 + i.row * 68;
    if (i.y < home) i.y = Math.min(home, i.y + 130 * dt);
    else {
      i.x += patrol * (55 + level * 9) * Math.max(1, W / 1100) * dt;
      // Only an invader with nobody beneath it may fire.
      const clear = !invaders.some((o) => o !== i && o.row > i.row && Math.abs(o.x - i.x) < 40);
      if (state === 'play' && clear && Math.random() < dt * (.12 + level * .045))
        shots.push({ x: i.x, y: i.y + 24, vx: rand(-60, 60) * Math.min(3, level / 3), vy: 180 + level * 16, mine: false });
    }
  }

  for (const s of shots) {
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.mine) {
      const i = invaders.find((v) => v.hp > 0 && v.y > 0 && Math.abs(v.x - s.x) < 30 && Math.abs(v.y - s.y) < 24);
      if (!i) continue;
      s.dead = true; i.hp--; i.flash = .08; hits++; streak++;
      if (i.hp > 0) { tone(420, 300, .05); continue; }
      score += 10 * level; kills++;
      boom(i.x, i.y, rand(90, 130), COLORS[(level - 1) % COLORS.length]);
      shake = Math.max(shake, 4);
    } else if (Math.abs(s.x - player.x) < 24 && Math.abs(s.y - player.y) < 24) { s.dead = true; hit(); }
  }
  // A shot that leaves the screen ends the streak.
  if (shots.some((v) => v.mine && !v.dead && v.y <= -20)) streak = 0;
  shots = shots.filter((s) => !s.dead && s.y > -20 && s.y < H + 20);
  invaders = invaders.filter((i) => i.hp > 0);

  if (state === 'play' && !invaders.length) {
    state = 'levelup';
    waveTimer = 2;
    $('next').textContent = level + 1;
    $('cleared').textContent = `Level ${level} cleared · ${score} points · ${accuracy()}% accuracy`;
    show('levelup');
    [520, 660, 780].forEach((f, n) => setTimeout(() => tone(f, f, .2, 'triangle', .12), n * 140));
  } else if (state === 'levelup' && (waveTimer -= dt) <= 0) {
    level++; deploy(); state = 'play'; show(); hud();
  }
}

function drawInvader(i) {
  const color = COLORS[(level - 1) % COLORS.length], flap = Math.sin(clock * 6 + i.x / 40) * 5, shape = (level - 1) % 3;
  ctx.save();
  ctx.translate(i.x, i.y);
  ctx.fillStyle = i.flash > 0 ? '#fff' : color;
  ctx.shadowColor = color; ctx.shadowBlur = 12;
  ctx.beginPath();
  if (shape === 0) ctx.ellipse(0, -2, 19, 16, 0, 0, Math.PI * 2);
  else if (shape === 1) { ctx.moveTo(0, -20); ctx.lineTo(22, 0); ctx.lineTo(0, 18); ctx.lineTo(-22, 0); ctx.closePath(); }
  else ctx.roundRect(-20, -16, 40, 30, 9);
  ctx.fill();
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(side * 14, -4); ctx.lineTo(side * 34, -14 + flap); ctx.lineTo(side * 29, 12 + flap); ctx.lineTo(side * 13, 6); ctx.closePath();
    ctx.moveTo(side * 6, 12); ctx.lineTo(side * 13, 26 - flap / 2); ctx.lineTo(side * 1, 16); ctx.closePath();
  }
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#060918';
  ctx.beginPath(); ctx.ellipse(-7, -3, 4, 5, .4, 0, Math.PI * 2); ctx.ellipse(7, -3, 4, 5, -.4, 0, Math.PI * 2); ctx.fill();
  if (i.hp < 2) { ctx.strokeStyle = '#060918'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-4, -16); ctx.lineTo(3, -7); ctx.lineTo(-2, 3); ctx.stroke(); }
  ctx.restore();
}

function drawShip() {
  if (player.safe > 0 && Math.floor(clock * 14) % 2) return;
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.scale(1 - Math.abs(player.tilt) * .22, 1);
  ctx.rotate(player.tilt * .08);
  ctx.fillStyle = '#ff9d3d';
  for (const x of [-11, 11]) { ctx.beginPath(); ctx.moveTo(x - 5, 20); ctx.lineTo(x, 32 + rand(0, 10)); ctx.lineTo(x + 5, 20); ctx.fill(); }
  ctx.fillStyle = '#9fb4d8';
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(34, 18); ctx.lineTo(34, 26); ctx.lineTo(10, 20); ctx.lineTo(-10, 20); ctx.lineTo(-34, 26); ctx.lineTo(-34, 18); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#4de3ff'; ctx.shadowColor = '#4de3ff'; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(12, 4); ctx.lineTo(9, 22); ctx.lineTo(-9, 22); ctx.lineTo(-12, 4); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillRect(-17, -6, 4, 16); ctx.fillRect(13, -6, 4, 16);
  ctx.fillStyle = '#eafcff'; ctx.beginPath(); ctx.ellipse(0, -8, 5, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function draw() {
  ctx.save();
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#02030a'); sky.addColorStop(1, '#0c1430');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // A planet's horizon along the bottom.
  const glow = ctx.createRadialGradient(W / 2, H + 1180, 1180, W / 2, H + 1180, 1400);
  glow.addColorStop(0, '#10264d'); glow.addColorStop(.12, 'rgb(90 170 255 / .45)'); glow.addColorStop(.45, 'rgb(60 120 220 / 0)');
  ctx.fillStyle = glow; ctx.fillRect(0, H - 300, W, 300);
  for (const s of stars) { ctx.fillStyle = `rgb(205 222 255 / ${s.z})`; ctx.fillRect(s.x, s.y, s.z * 2, s.z * 2); }
  ctx.translate(rand(-shake, shake) / 2, rand(-shake, shake) / 2);
  if (state !== 'intro') {
    invaders.forEach(drawInvader);
    for (const s of shots) { ctx.fillStyle = s.mine ? '#bff6ff' : '#ff5d7a'; ctx.beginPath(); ctx.ellipse(s.x, s.y, 3, 9, 0, 0, Math.PI * 2); ctx.fill(); }
    if (state !== 'over') drawShip();
  }
  for (const b of booms) {
    const t = 1 - b.life / .55;
    ctx.globalAlpha = 1 - t;
    if (b.ring) { ctx.strokeStyle = b.color; ctx.lineWidth = 6 * (1 - t) + 1; ctx.beginPath(); ctx.arc(b.x, b.y, b.size * t, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = '#fff2b0'; ctx.beginPath(); ctx.arc(b.x, b.y, b.size * .22 * (1 - t), 0, Math.PI * 2); ctx.fill();
    for (const p of b.bits) { ctx.fillStyle = p.v > .65 ? b.color : '#ffb03a'; ctx.fillRect(b.x + Math.cos(p.a) * p.v * b.size * t - 3, b.y + Math.sin(p.a) * p.v * b.size * t - 3, 6 * (1 - t) + 1, 6 * (1 - t) + 1); }
  }
  ctx.restore();
}

function frame(now) {
  // Ask for the next frame first, so that one bad frame can never freeze the game.
  requestAnimationFrame(frame);
  const dt = Math.min(.033, Math.max(0, (now - last) / 1000));
  last = now;
  update(dt);
  draw();
  if ((hudAt -= dt) <= 0) { hud(); hudAt = .1; }
}

function pause(leaving = false) {
  if (!running()) return;
  resumeTo = state;
  state = 'paused'; keys.clear(); finger = null;
  $('pause-title').textContent = leaving ? 'Leave this game?' : 'Paused';
  $('pause-info').textContent = `Level ${level} · ${score} points · ${kills} destroyed · ${accuracy()}% accuracy`;
  show('paused');
  hud();
}
function resume() {
  if (state !== 'paused') return;
  state = resumeTo;
  show(state === 'levelup' ? 'levelup' : null);
  hud();
}
const togglePause = () => (state === 'paused' ? resume() : pause());

addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'p' || e.key === 'Escape') return togglePause();
  // A focused button keeps its own space and Enter.
  if (e.target.closest?.('button') && (e.key === ' ' || e.key === 'Enter')) return;
  if (e.key === ' ' || (e.key.startsWith('Arrow') && state !== 'intro')) e.preventDefault();
  if (e.key === ' ' && !e.repeat && (state === 'intro' || (state === 'over' && performance.now() - overAt > 900))) return start();
  keys.add(e.key);
});
addEventListener('keyup', (e) => { keys.delete(e.key); });
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

const pointerX = (e) => ((e.clientX - canvas.getBoundingClientRect().left) / canvas.clientWidth) * W;
canvas.addEventListener('pointerdown', (e) => { unlockAudio(); canvas.setPointerCapture(e.pointerId); finger = pointerX(e); });
canvas.addEventListener('pointermove', (e) => { if (finger !== null) finger = pointerX(e); });
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { finger = null; });
const actions = {
  launch: start, again: start, home, pause: togglePause, resume,
  restart: () => { record(); start(); },
  quit: () => { record(); home(); },
  exit: () => { if (state === 'paused') $('pause-title').textContent = 'Leave this game?'; else pause(true); },
  clear: () => { if (confirm('Clear all your Nova Guard records?')) { localStorage.removeItem(STATS_KEY); localStorage.removeItem('novaguard-best'); home(); } },
  mute: () => { muted = !muted; $('mute').textContent = muted ? '🔇 Muted' : '🔊 Sound'; },
};
for (const [id, action] of Object.entries(actions)) $(id).addEventListener('click', () => { $(id).blur(); action(); });
new ResizeObserver(resize).observe($('stage'));
resize();
home();
requestAnimationFrame(frame);
