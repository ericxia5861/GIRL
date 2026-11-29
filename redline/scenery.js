// All scene coordinates are logical pixels. Road objects share one perspective projection.
class Scenery {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.images = {};
    for (const name of [
      'charger',
      'rome-sky',
      'ice-sky',
      'havana-sky',
      'rome-prop',
      'ice-prop',
      'havana-prop',
    ]) {
      const image = new Image();
      image.src = 'assets/' + name + '.webp';
      this.images[name] = image;
    }
  }
  resize() {
    const w = this.c.clientWidth,
      h = this.c.clientHeight;
    const scale = Math.min(window.devicePixelRatio || 1, 1.6);
    const width = Math.round(w * scale),
      height = Math.round(h * scale);
    if (width !== this.c.width || height !== this.c.height) {
      this.c.width = width;
      this.c.height = height;
    }
    this.g.setTransform(scale, 0, 0, scale, 0, 0);
    this.w = w;
    this.h = h;
  }
  poly(color, ...pts) {
    const g = this.g;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.fill();
  }
  rect(color, x, y, w, h) {
    this.g.fillStyle = color;
    this.g.fillRect(x, y, w, h);
  }
  line(color, width, ...pts) {
    const g = this.g;
    g.strokeStyle = color;
    g.lineWidth = Math.max(0.4, width);
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke();
  }
  ellipse(color, x, y, rx, ry) {
    const g = this.g;
    g.beginPath();
    g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, 2 * Math.PI);
    g.fillStyle = color;
    g.fill();
  }
  sky(id, offset = 0) {
    const img = this.images[id + '-sky'];
    this.rect(id === 'ice' ? '#78b7d5' : '#d99b77', 0, 0, this.w, this.h);
    if (!img.naturalWidth) return;
    const width = this.w * 1.18;
    const height = Math.max(
      this.h * 0.68,
      (width / img.naturalWidth) * img.naturalHeight * 0.72,
    );
    // Align the photographed horizon with the road's vanishing point.
    const horizon = { rome: 0.52, ice: 0.41, havana: 0.5 }[id];
    this.g.drawImage(
      img,
      (this.w - width) / 2 + offset,
      this.h * 0.4 - height * horizon,
      width,
      height,
    );
  }
  project(z, lane = 0) {
    const p = 22 / (22 + Math.max(-14, z)),
      w = this.w,
      h = this.h;
    const bend =
      Math.sin(this.cameraZ / 205 + z / 260) * 0.07 * (1 - p) * (1 - p);
    const half = Math.max(w * 0.52, h * 0.49) * p;
    return {
      x: w * (0.5 + bend) + half * (lane - this.r.lane * 0.48),
      y: h * (0.39 + 0.47 * p),
      half,
      p,
    };
  }
  stripe(color, a, b, l, r) {
    this.poly(
      color,
      a.x + a.half * l,
      a.y,
      a.x + a.half * r,
      a.y,
      b.x + b.half * r,
      b.y,
      b.x + b.half * l,
      b.y,
    );
  }
  surface() {
    const r = this.r,
      ice = r.m.id === 'ice',
      havana = r.m.id === 'havana';
    const end = Math.floor(this.cameraZ / 6) * 6;
    for (let world = end + 510; world > end - 18; world -= 6) {
      const z = world - this.cameraZ;
      const a = this.project(z),
        b = this.project(z + 6);
      const n = Math.floor(world / 6),
        odd = ((n % 2) + 2) % 2;
      const ground = ice
        ? odd
          ? '#b3d5de'
          : '#abcfdc'
        : havana
          ? '#9a8170'
          : '#918070';
      this.rect(ground, 0, b.y, this.w, a.y - b.y + 1);
      if (ice && world > r.m.length && world < r.m.length + 86) {
        this.rect(odd ? '#2d5363' : '#305967', 0, b.y, this.w, a.y - b.y + 1);
        continue;
      }
      this.stripe(
        ice ? (odd ? '#94becf' : '#98c2d3') : odd ? '#4a4b48' : '#484947',
        a,
        b,
        -1,
        1,
      );
      for (const side of [-1, 1]) {
        this.stripe(
          ice ? '#c8e6ec' : odd ? '#e2dacc' : '#906b56',
          a,
          b,
          side * 1.01,
          side * 1.055,
        );
        if (!ice) this.stripe('#cfcab6', a, b, side * 0.94, side * 0.951);
      }
      if (!ice && n % 4 < 2)
        for (const x of [-0.32, 0.32])
          this.stripe('#dfdac0', a, b, x - 0.009, x + 0.009);
      if (ice && n % 3 === 0) {
        const x = Math.sin(n * 99) * 0.84;
        this.line(
          '#b1d6e2',
          a.p * 2,
          a.x + x * a.half,
          a.y,
          b.x + (x + 0.09) * b.half,
          b.y,
        );
      }
      if (r.m.id === 'rome')
        this.stripe(odd ? '#597873' : '#5c7a73', a, b, 1.22, 12);
      if (
        r.m.target !== undefined &&
        world > r.m.length - 260 &&
        world < r.m.length &&
        n % 4 === 0
      ) {
        const x = r.m.target;
        this.poly(
          '#dbfa36',
          a.x + (x - 0.16) * a.half,
          a.y,
          a.x + x * a.half,
          a.y - a.p * 11,
          a.x + (x + 0.16) * a.half,
          a.y,
          a.x + x * a.half,
          a.y - a.p * 3,
        );
      }
    }
  }
  barrier(x, y, s) {
    this.ellipse('#181b1955', x, y, s * 1.15, s * 0.15);
    this.poly(
      '#4e3928',
      x - s,
      y,
      x - s * 0.83,
      y - s * 0.62,
      x + s * 0.83,
      y - s * 0.62,
      x + s,
      y,
    );
    this.poly(
      '#e38837',
      x - s * 0.96,
      y - s * 0.07,
      x - s * 0.8,
      y - s * 0.6,
      x + s * 0.8,
      y - s * 0.6,
      x + s * 0.95,
      y - s * 0.07,
    );
    for (const t of [-0.56, 0.02, 0.6])
      this.poly(
        '#e6ddbb',
        x + (t - 0.2) * s,
        y - s * 0.1,
        x + (t - 0.03) * s,
        y - s * 0.55,
        x + (t + 0.17) * s,
        y - s * 0.55,
        x + t * s,
        y - s * 0.1,
      );
    this.rect('#302e28', x - s, y - s * 0.08, s * 2, s * 0.08);
  }
  crack(x, y, s) {
    this.poly(
      '#d5edf2',
      x - s * 1.3,
      y,
      x - s * 0.7,
      y - s * 0.22,
      x + s * 0.2,
      y - s * 0.28,
      x + s,
      y - s * 0.11,
      x + s * 1.26,
      y + s * 0.09,
      x + s * 0.22,
      y + s * 0.13,
    );
    this.poly(
      '#234c60',
      x - s * 1.17,
      y,
      x - s * 0.65,
      y - s * 0.17,
      x + s * 0.2,
      y - s * 0.21,
      x + s * 0.99,
      y - s * 0.06,
      x + s * 1.13,
      y + s * 0.05,
      x + s * 0.22,
      y + s * 0.09,
    );
    this.line(
      '#385c68',
      s * 0.025,
      x + s * 0.6,
      y,
      x + s * 1.5,
      y + s * 0.24,
      x + s * 2,
      y + s * 0.13,
    );
  }
  lamp(x, y, s, ice) {
    if (ice) {
      this.poly(
        '#88aeba',
        x - s * 0.25,
        y,
        x - s * 0.08,
        y - s * 0.34,
        x + s * 0.13,
        y - s * 0.4,
        x + s * 0.37,
        y,
      );
      this.poly(
        '#e5f4f2',
        x - s * 0.25,
        y,
        x - s * 0.08,
        y - s * 0.34,
        x + s * 0.13,
        y - s * 0.4,
        x + s * 0.05,
        y - s * 0.1,
      );
      return;
    }
    this.rect('#56554d', x - s * 0.03, y - s * 1.85, s * 0.06, s * 1.85);
    this.rect('#343c37', x - s * 0.07, y - s * 0.17, s * 0.14, s * 0.17);
    this.line(
      '#4c5047',
      s * 0.045,
      x,
      y - s * 1.8,
      x + s * 0.1,
      y - s * 2,
      x + s * 0.4,
      y - s * 2,
    );
    this.ellipse('#ead7a1', x + s * 0.38, y - s * 1.99, s * 0.105, s * 0.046);
  }
  sphere(x, y, s, angle) {
    const g = this.g;
    this.ellipse('#24211d55', x, y + s * 0.08, s * 0.96, s * 0.16);
    g.save();
    g.translate(x, y - s);
    g.rotate(angle);
    const metal = g.createRadialGradient(
      -s * 0.36,
      -s * 0.48,
      s * 0.08,
      0,
      0,
      s,
    );
    metal.addColorStop(0, '#999181');
    metal.addColorStop(0.42, '#5b5950');
    metal.addColorStop(0.79, '#343431');
    metal.addColorStop(1, '#1b1e1b');
    this.ellipse(metal, 0, 0, s, s);
    for (let j = 0; j < 5; j++) {
      g.rotate((Math.PI * 2) / 5);
      this.line(
        '#ec923e',
        Math.max(1, s * 0.032),
        0,
        -s * 0.44,
        s * 0.36,
        -s * 0.63,
        s * 0.5,
        -s * 0.81,
      );
      this.line('#292b29', s * 0.06, 0, -s * 0.44, -s * 0.4, -s * 0.15);
    }
    g.restore();
  }
  crane(x, y, s, tilt = 0, block = true) {
    const g = this.g;
    this.rect('#534e40', x - s * 0.35, y - s * 0.12, s * 0.7, s * 0.12);
    this.rect('#d3a445', x - s * 0.16, y - s * 1.35, s * 0.065, s * 1.24);
    this.rect('#a97c34', x + s * 0.11, y - s * 1.35, s * 0.065, s * 1.24);
    for (let j = 0; j < 5; j++) {
      const by = y - s * (0.13 + j * 0.23);
      this.line(
        '#c29642',
        s * 0.033,
        x - s * 0.13,
        by,
        x + s * 0.14,
        by - s * 0.22,
        x - s * 0.13,
        by - s * 0.22,
      );
    }
    g.save();
    g.translate(x, y - s * 1.34);
    g.rotate(tilt);
    this.rect('#d9a448', -s * 1.4, -s * 0.09, s * 1.99, s * 0.06);
    this.rect('#826230', -s * 1.4, s * 0.08, s * 1.99, s * 0.045);
    for (let j = 0; j < 10; j++) {
      const ax = (-1.4 + j * 0.2) * s;
      this.line(
        '#e9b654',
        s * 0.026,
        ax,
        s * 0.08,
        ax + s * 0.1,
        -s * 0.075,
        ax + s * 0.2,
        s * 0.08,
      );
    }
    this.rect('#434848', -s * 0.08, -s * 0.22, s * 0.3, s * 0.27);
    if (block) {
      this.line('#43463d', s * 0.025, -s * 1.21, s * 0.1, -s * 1.21, s * 0.59);
      this.weight(-s * 1.21, s * 0.69, s * 0.3);
    }
    g.restore();
  }
  weight(x, y, s) {
    this.rect('#454a46', x - s * 0.8, y - s * 0.52, s * 1.6, s * 1.05);
    this.rect('#888e80', x - s * 0.8, y - s * 0.52, s * 1.6, s * 0.16);
    for (const n of [-0.53, 0.36])
      this.rect('#b5ad63', x + n * s, y - s * 0.37, s * 0.2, s * 0.9);
  }
  car(x, y, width, lean = 0, rival = false) {
    const g = this.g,
      img = this.images.charger;
    this.ellipse('#161a1b77', x, y, width * 0.52, width * 0.082);
    g.save();
    g.translate(x, y);
    g.rotate(lean);
    if (img.naturalWidth) {
      const h = (width * img.naturalHeight) / img.naturalWidth;
      g.drawImage(img, -width / 2, -h, width, h);
      if (rival)
        this.rect('#eab72f', -width * 0.18, -h * 0.42, width * 0.36, h * 0.045);
    } else {
      this.rect(
        '#292b30',
        -width * 0.48,
        -width * 0.36,
        width * 0.96,
        width * 0.34,
      );
      this.rect(
        '#f03724',
        -width * 0.4,
        -width * 0.22,
        width * 0.2,
        width * 0.05,
      );
      this.rect(
        '#f03724',
        width * 0.2,
        -width * 0.22,
        width * 0.2,
        width * 0.05,
      );
    }
    g.restore();
  }
  objects() {
    const r = this.r,
      objects = [];
    const cameraZ = this.cameraZ;
    const add = (z, draw) => {
      if (z > -8 && z < 510) objects.push({ z, draw });
    };
    for (
      let world = Math.floor(cameraZ / 40) * 40;
      world < cameraZ + 510;
      world += 40
    ) {
      const leftSide = Math.abs(world / 40) % 2 === 0;
      const side = r.m.id === 'rome' || leftSide ? -1 : 1;
      const z = world - cameraZ;
      if (world % 80 === 0 || r.m.id !== 'rome')
        add(z, () => {
          const prop = this.images[r.m.id + '-prop'];
          if (!prop.naturalWidth) return;
          const q = this.project(z, side * 2);
          const width = q.half * (r.m.id === 'ice' ? 0.92 : 1.48);
          const height = (width * prop.naturalHeight) / prop.naturalWidth;
          this.g.drawImage(prop, q.x - width / 2, q.y - height, width, height);
        });
      for (const side of [-1, 1])
        add(z, () => {
          const q = this.project(z, side * 1.14);
          this.lamp(q.x, q.y, q.half * 0.37, r.m.id === 'ice');
        });
    }
    for (const [at, lane] of r.m.obstacles)
      add(at - cameraZ, () => {
        const q = this.project(at - cameraZ, lane);
        if (r.m.id === 'ice') this.crack(q.x, q.y, q.half * 0.21);
        else this.barrier(q.x, q.y, q.half * 0.19);
      });
    if (r.m.id === 'rome') {
      const z = 48 + 14 * Math.sin(r.z / 130);
      add(z, () => {
        const q = this.project(z, -0.22 + 0.3 * Math.sin(r.z / 105));
        this.sphere(q.x, q.y, q.half * 0.28, r.z / 13);
      });
    }
    if (r.m.id === 'havana') {
      const gap = r.rival - cameraZ;
      add(gap, () => {
        const q = this.project(gap, 0.58 * Math.sin(r.elapsed * 0.28 + 1));
        this.car(q.x, q.y, q.half * 0.42, 0, true);
      });
    }
    const gap = r.m.length - cameraZ;
    add(gap, () => {
      const q = this.project(gap, r.m.target || 0);
      if (r.m.id === 'rome') this.crane(q.x, q.y, q.half * 0.8);
      if (r.m.id === 'ice') {
        this.crack(q.x, q.y, q.half * 1.6);
        this.poly(
          '#e8faff',
          q.x - q.half * 0.28,
          q.y + q.p * 5,
          q.x - q.half * 0.23,
          q.y - q.half * 0.2,
          q.x + q.half * 0.23,
          q.y - q.half * 0.2,
          q.x + q.half * 0.28,
          q.y + q.p * 5,
        );
        this.line(
          '#81acbb',
          q.half * 0.012,
          q.x - q.half * 0.23,
          q.y - q.half * 0.2,
          q.x + q.half * 0.23,
          q.y - q.half * 0.2,
        );
      }
      if (r.m.id === 'havana') {
        const tile = q.half / 8;
        const archH = Math.min(q.half * 0.62, this.h * 0.48 * q.p);
        const rowH = Math.min(tile * 0.46, archH * 0.24);
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 2; j++)
            this.rect(
              (i + j) % 2 ? '#292a27' : '#ede9db',
              q.x - q.half + i * tile,
              q.y - archH + j * rowH,
              tile + 0.5,
              rowH + 0.5,
            );
        for (const sign of [-1, 1])
          this.rect(
            '#333932',
            q.x + sign * q.half,
            q.y - archH,
            tile * 0.22,
            archH,
          );
      }
    });
    objects.sort((a, b) => b.z - a.z).forEach((o) => o.draw());
  }
  romeFilm(t) {
    const w = this.w,
      h = this.h,
      g = this.g;
    this.sky('rome');
    this.rect('#597974', 0, h * 0.64, w, h * 0.36);
    for (let i = 0; i < 52; i++) {
      const x = (((i * 139 + t * 13) % 997) / 997) * w,
        y = h * (0.67 + ((i * 37) % 97) / 320);
      this.line('#b4b29677', 1 + (i % 2), x, y, x + w * 0.025, y);
    }
    this.poly(
      '#564d42',
      0,
      h * 0.62,
      w * 0.65,
      h * 0.62,
      w * 0.65,
      h * 0.88,
      0,
      h * 0.93,
    );
    this.poly(
      '#878070',
      0,
      h * 0.62,
      w * 0.63,
      h * 0.62,
      w * 0.65,
      h * 0.66,
      0,
      h * 0.69,
    );
    const scale = Math.min(w * 0.21, h * 0.36);
    const cx = w * 0.45,
      cy = h * 0.63;
    const tilt = -0.22 * clamp((t - 0.72) * 2, 0, 1);
    this.crane(cx, cy, scale, tilt, t < 1);
    const carX = w * (0.12 + 0.3 * clamp(t / 0.8, 0, 1));
    this.car(carX, cy + scale * 0.13, scale * 0.76, Math.max(-0.12, -t * 0.16));
    const ballX = w * 0.61,
      base = h * 0.64,
      rad = scale * 0.33;
    const swing = clamp((t - 1) / 0.94, 0, 1);
    if (t >= 1 && t < 2.3) {
      const startX = cx - scale * 1.21,
        startY = cy - scale * 0.65;
      this.weight(
        startX + (ballX - rad - startX) * swing,
        startY +
          (base - rad - startY) * swing -
          Math.sin(Math.PI * swing) * scale * 0.24,
        scale * 0.3,
      );
    }
    const flight = clamp((t - 1.94) / 1.38, 0, 1),
      water = w * 0.83;
    if (flight < 1) {
      this.sphere(
        ballX + (water - ballX) * flight,
        base +
          (h * 0.79 - base) * flight -
          Math.sin(flight * Math.PI) * h * 0.18,
        rad,
        t * 3,
      );
    } else {
      const splash = t - 3.32;
      this.ellipse(
        '#c6eee04d',
        water,
        h * 0.79,
        scale * (0.2 + splash * 0.9),
        scale * 0.08,
      );
      for (let i = 0; i < 32; i++) {
        const angle = (Math.PI * (i + 1)) / 33,
          v = 0.5 + ((i * 7) % 11) / 12;
        const x = water + Math.cos(angle) * splash * scale * v;
        const y =
          h * 0.79 -
          Math.sin(angle) * splash * scale * 2 * v +
          splash * splash * scale * 1.42;
        if (y < h * 0.81)
          this.ellipse('#dcf7f0', x, y, scale * 0.022, scale * 0.045);
      }
    }
    g.fillStyle = '#080b0a';
    g.fillRect(0, 0, w, h * 0.05);
    g.fillRect(0, h * 0.95, w, h * 0.05);
  }
  draw(r) {
    this.resize();
    if (!this.w || !this.h) return;
    this.r = r;
    this.cameraZ = r.z + (r.m.id === 'rome' ? 0 : r.film * 46);
    const g = this.g,
      w = this.w,
      h = this.h;
    if (r.m.id === 'rome' && (r.phase === 'film' || r.outcome === 'win')) {
      this.romeFilm(r.film);
      return;
    }
    g.save();
    if (r.hit > 0.65) g.translate(Math.sin(r.hit * 90) * 3, 0);
    this.sky(r.m.id, -r.lane * w * 0.025);
    this.surface();
    this.objects();
    const q = this.project(0, r.lane);
    const jump =
      r.phase === 'film' && r.m.id === 'ice'
        ? Math.sin(Math.PI * clamp(r.film / 2.5, 0, 1)) * h * 0.27
        : 0;
    const width = Math.min(q.half * 0.45, h * 0.46);
    const y = q.y - jump + Math.sin(r.z * 1.6) * (r.phase === 'run' ? 0.7 : 0);
    if (r.boosting) {
      for (const side of [-1, 1]) {
        const x = q.x + side * width * 0.32;
        this.poly(
          '#93dfff',
          x - width * 0.035,
          y - width * 0.08,
          x + width * 0.035,
          y - width * 0.08,
          x,
          y + width * (0.12 + 0.04 * Math.sin(r.z)),
        );
      }
      for (let i = 0; i < 14; i++) {
        const side = i % 2 ? 1 : -1,
          offset = ((i * 31 + r.z * 1.5) % 200) / 200;
        const px = w * (0.5 + side * (0.3 + offset * 0.3)),
          py = h * (0.48 + offset * 0.47);
        this.line(
          '#e7eeea88',
          1 + offset,
          px,
          py,
          px + side * w * 0.035,
          py + h * 0.042,
        );
      }
    }
    this.car(q.x, y, width, -r.steer * 0.045);
    if (r.hit > 0.85) this.rect('#fb652b25', 0, 0, w, h);
    g.restore();
  }
}
