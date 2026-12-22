// 엔딩 화면의 밤하늘 불꽃놀이. 화면에서 사라지면 스스로 멈춘다.
const COLORS = [['#ffd84d', '#fff1b0'], ['#ff8a3d', '#ffd0a8'], ['#ff7f9f', '#ffd3de'], ['#74d6b0', '#d8fff0'], ['#8fb8ff', '#e2ecff'], ['#c79bff', '#efe2ff']];
const PAPER = ['#ffd84d', '#ff8a3d', '#ff7f9f', '#74d6b0', '#8fb8ff', '#ffffff'];
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const oval = (cx, cy, rx, ry, count, color) => Array.from({ length: count }, (_, i) => {
  const a = (i / count) * TAU;
  return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, color };
});

// 불꽃이 퍼져서 만드는 그림. 가운데가 0, 크기는 1 안팎이다.
const heart = () => Array.from({ length: 54 }, (_, i) => {
  const a = (i / 54) * TAU;
  return { x: Math.sin(a) ** 3, y: -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16 };
});
const rabbit = () => [
  ...oval(0, 0.35, 0.72, 0.6, 34, '#ffffff'),
  ...oval(-0.32, -0.68, 0.18, 0.46, 20, '#ffffff'),
  ...oval(0.32, -0.68, 0.18, 0.46, 20, '#ffffff'),
  ...oval(-0.28, 0.28, 0.2, 0.17, 12, '#ff8a3d'),
  ...oval(0.28, 0.28, 0.2, 0.17, 12, '#ff8a3d'),
  { x: 0, y: 0.6, color: '#ff7f9f' },
];

export function startFireworks(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let shells = [];
  let sparks = [];
  let flashes = [];
  let papers = [];
  let nextShell = 0;
  let gap = 850;
  let last = 0;

  function resize() {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  // 문구가 가운데 위쪽에 쌓이므로 불꽃은 비어 있는 아래쪽에서 더 자주 터진다.
  function launch(kind, x = rand(0.15, 0.85), y = Math.random() < 0.35 ? rand(0.1, 0.28) : rand(0.58, 0.78)) {
    const fuse = rand(0.75, 1);
    shells.push({ kind, x: x * width + rand(-20, 20), y: height, tx: x * width, ty: y * height, sx: 0, age: 0, fuse });
    shells.at(-1).sx = shells.at(-1).x;
  }

  function spark(x, y, vx, vy, color, life, extra) {
    sparks.push({ x, y, vx, vy, color, life, age: 0, drag: 1.7, fall: 46, size: 2, twinkle: Math.random() < 0.35, tail: 9, trail: [], ...extra });
  }

  function burst({ kind, tx, ty }) {
    const reach = Math.min(width, 460);
    const shape = { heart, rabbit }[kind]?.();
    if (shape) {
      const color = pick([COLORS[1], COLORS[2]])[0];
      for (const p of shape) spark(tx, ty, p.x * reach * 0.7, p.y * reach * 0.7, p.color ?? color, 2.3, { drag: 2.6, fall: 10, size: 2.4, twinkle: false, tail: 6 });
      return;
    }
    const [main, light] = pick(COLORS);
    const willow = kind === 'willow';
    flashes.push({ x: tx, y: ty, color: willow ? '#ffcf5a' : main, age: 0 });
    // 공 모양으로 고르게 퍼진 방향을 평면에 비춰, 가장자리가 또렷한 둥근 불꽃을 만든다.
    const ball = (count, power, color, life, extra) => {
      for (let i = 0; i < count; i += 1) {
        const up = rand(-1, 1);
        const a = rand(0, TAU);
        const flat = Math.sqrt(1 - up * up);
        const speed = reach * power * rand(0.92, 1.06);
        spark(tx, ty, Math.cos(a) * flat * speed, up * speed, color, rand(...life), extra);
      }
    };
    if (willow) {
      ball(110, 0.62, '#ffcf5a', [1.9, 2.9], { drag: 1.5, fall: 72, size: 1.5, tail: 16 });
      return;
    }
    ball(120, 0.78, main, [1.2, 1.8]);
    ball(40, 0.36, light, [0.9, 1.4]);
  }

  // 양쪽 아래에서 터지는 종이 폭죽
  function pop(count) {
    for (const side of [0, 1]) {
      for (let i = 0; i < count; i += 1) {
        papers.push({
          x: side * width, y: height * 0.92, vx: (side ? -1 : 1) * rand(0.15, 0.95) * width, vy: -rand(0.7, 1.55) * height,
          color: pick(PAPER), w: rand(5, 9), h: rand(8, 14), spin: rand(0, TAU), turn: rand(-7, 7), flip: rand(0, TAU), sway: rand(0, TAU), age: 0, life: rand(4, 6),
        });
      }
    }
  }

  function move(dt) {
    for (const s of shells) {
      s.age += dt;
      const t = Math.min(1, s.age / s.fuse);
      const ease = 1 - (1 - t) ** 2;
      s.x = s.sx + (s.tx - s.sx) * ease;
      s.y = height + (s.ty - height) * ease;
      if (t === 1) burst(s);
    }
    shells = shells.filter((s) => s.age < s.fuse);
    for (const f of flashes) f.age += dt;
    flashes = flashes.filter((f) => f.age < 0.5);
    for (const p of sparks) {
      p.age += dt;
      p.trail.push(p.x, p.y);
      if (p.trail.length > p.tail * 2) p.trail.splice(0, 2);
      const slow = Math.exp(-p.drag * dt);
      p.vx *= slow;
      p.vy = p.vy * slow + p.fall * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    sparks = sparks.filter((p) => p.age < p.life);
    for (const p of papers) {
      p.age += dt;
      p.vx *= Math.exp(-1.9 * dt);
      p.vy = Math.min(p.vy * Math.exp(-1.9 * dt) + 420 * dt, 120);
      p.sway += 3 * dt;
      p.x += (p.vx + Math.sin(p.sway) * 26) * dt;
      p.y += p.vy * dt;
      p.spin += p.turn * dt;
      p.flip += 6 * dt;
    }
    papers = papers.filter((p) => p.age < p.life && p.y < height + 20);
  }

  function dot(x, y, radius, alpha) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const s of shells) {
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#ffe9b0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - (s.tx - s.sx) * 0.03, s.y + 22 * (1 - s.age / s.fuse) + 4);
      ctx.stroke();
    }
    for (const f of flashes) {
      const radius = width * 0.42;
      const glow = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, radius);
      glow.addColorStop(0, f.color);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      dot(f.x, f.y, radius, 0.45 * (1 - f.age / 0.5) ** 2);
    }
    for (const p of sparks) {
      const left = 1 - p.age / p.life;
      const alpha = Math.min(1, left * 1.8) * (p.twinkle && left < 0.6 ? 0.35 + 0.65 * Math.abs(Math.sin(p.age * 22)) : 1);
      ctx.strokeStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(p.trail[0], p.trail[1]);
      for (let i = 2; i < p.trail.length; i += 2) ctx.lineTo(p.trail[i], p.trail[i + 1]);
      ctx.lineTo(p.x, p.y);
      ctx.globalAlpha = alpha * 0.4;
      ctx.lineWidth = p.size * 0.8;
      ctx.stroke();
      // 끝의 밝은 점과 둘레에 번지는 빛
      ctx.fillStyle = p.color;
      dot(p.x, p.y, p.size * 2.4, alpha * 0.2);
      dot(p.x, p.y, p.size * (0.4 + left * 0.5), alpha);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const p of papers) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (p.life - p.age) * 1.5);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin);
      ctx.scale(1, Math.cos(p.flip));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function celebrate() {
    if (still) return;
    pop(46);
    launch('rabbit', 0.5, 0.72);
    setTimeout(() => { launch('heart', 0.25, 0.7); launch('heart', 0.75, 0.7); }, 2100);
    nextShell = 4200;
  }

  resize();
  if (still) {
    // 움직임 줄이기를 켠 휴대폰에는 터진 순간 한 장만 보여 준다.
    for (const [x, y] of [[0.25, 0.65], [0.74, 0.8]]) burst({ kind: 'peony', tx: x * width, ty: y * height });
    for (let i = 0; i < 30; i += 1) move(1 / 60);
    draw();
    return { celebrate, calm() {} };
  }
  window.addEventListener('resize', resize);
  requestAnimationFrame(function frame(time) {
    if (!canvas.isConnected) {
      window.removeEventListener('resize', resize);
      return;
    }
    const dt = Math.min(0.04, last ? (time - last) / 1000 : 0);
    last = time;
    nextShell -= dt * 1000;
    if (nextShell <= 0) {
      launch(pick(['peony', 'peony', 'willow']));
      nextShell = gap * rand(0.7, 1.4);
    }
    move(dt);
    draw();
    requestAnimationFrame(frame);
  });
  // calm: 편지를 다 읽은 뒤에는 드문드문 터진다.
  return { celebrate, calm() { gap = 2200; } };
}
