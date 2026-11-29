// UE5-style WebGL 3D renderer for the Rome Intercept mission (Three.js)
// Models the Fast X Tiber bridge chase, lattice tower crane, turntable slewing,
// and coupled pendulum swing of the left-side iron block knocking the bomb into the river.

class Rome3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ready = false;
    this.camMode = 'chase'; // 'chase' | 'cinema'
    this.lastTime = 0;
    this.animT = 0;
    this.w = 1280;
    this.h = 680;
    this.init();
  }

  init() {
    if (typeof THREE === 'undefined') return;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.18;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xd28b5b, 0.0022);

    this.camera = new THREE.PerspectiveCamera(60, 16 / 8.4, 0.4, 900);

    this.buildEnvironment();
    this.buildLights();
    this.buildMaterials();
    this.buildSkyAndHorizon();
    this.buildBridgeAndRiver();
    this.buildCharger();
    this.buildBomb();
    this.buildTowerCrane();
    this.buildObstacles();
    this.buildParticles();

    this.ready = true;
  }

  // Generate a golden-hour equirectangular reflection map for metallic PBR surfaces
  buildEnvironment() {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0.0, '#1f2b48');
    sky.addColorStop(0.28, '#6e4c54');
    sky.addColorStop(0.46, '#d97a3a');
    sky.addColorStop(0.51, '#ffe4a3');
    sky.addColorStop(0.56, '#7a5a44');
    sky.addColorStop(0.78, '#363b3e');
    sky.addColorStop(1.0, '#181a1c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 256);

    // Bright sun lobe in reflection map
    const sun = ctx.createRadialGradient(340, 124, 4, 340, 124, 96);
    sun.addColorStop(0, 'rgba(255,250,225,1)');
    sun.addColorStop(0.25, 'rgba(255,195,110,0.85)');
    sun.addColorStop(1, 'rgba(255,130,50,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 512, 256);

    const tex = new THREE.CanvasTexture(cv);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.encoding = THREE.sRGBEncoding;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.scene.environment = pmrem.fromEquirectangular(tex).texture;
    tex.dispose();
    pmrem.dispose();
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xffcb8c, 0x3b4d54, 0.72);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffb468, 2.35);
    this.sun.position.set(55, 42, -90);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.near = 5;
    this.sun.shadow.camera.far = 260;
    const d = 58;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.rim = new THREE.DirectionalLight(0x7ca2c9, 0.55);
    this.rim.position.set(-45, 22, 40);
    this.scene.add(this.rim);

    // Real-time flickering fire light carried by the flaming bomb
    this.bombLight = new THREE.PointLight(0xff6b1a, 5.5, 42, 1.4);
    this.scene.add(this.bombLight);

    // Dynamic impact flash light (sparks / detonation)
    this.flashLight = new THREE.PointLight(0xffa840, 0, 95, 1.2);
    this.scene.add(this.flashLight);
  }

  makeTexture(w, h, draw, repeatX = 1, repeatY = 1) {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    draw(cv.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  buildMaterials() {
    // Roman cobblestone / weathered asphalt road texture
    this.roadTex = this.makeTexture(512, 512, (c, w, h) => {
      c.fillStyle = '#333230';
      c.fillRect(0, 0, w, h);
      // Subtle cobble grid + wear
      for (let y = 0; y < h; y += 16) {
        for (let x = 0; x < w; x += 24) {
          const v = 44 + (((x * 17 + y * 31) % 19) - 9);
          c.fillStyle = 'rgb(' + v + ',' + (v - 1) + ',' + (v - 3) + ')';
          c.fillRect(x + ((y / 16) % 2 ? 12 : 0), y, 22, 14);
        }
      }
      // Road edge lines
      c.fillStyle = '#ddd4bd';
      c.fillRect(20, 0, 10, h);
      c.fillRect(w - 30, 0, 10, h);
      // Dashed lane dividers (3 lanes)
      c.fillStyle = '#e8dec0';
      for (let y = 0; y < h; y += 128) {
        c.fillRect(Math.round(w * 0.34), y + 18, 7, 68);
        c.fillRect(Math.round(w * 0.66), y + 18, 7, 68);
      }
      // Subtle tire wear tracks
      c.fillStyle = 'rgba(15,15,14,0.22)';
      for (const tx of [w * 0.19, w * 0.5, w * 0.81]) {
        c.fillRect(tx - 24, 0, 14, h);
        c.fillRect(tx + 10, 0, 14, h);
      }
    }, 1, 24);

    // Travertine stone texture for Roman walls & buildings
    this.stoneTex = this.makeTexture(256, 256, (c, w, h) => {
      c.fillStyle = '#b4946d';
      c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        const off = (y / 32) % 2 ? 32 : 0;
        for (let x = -32; x < w + 32; x += 64) {
          const tone = 165 + ((x * 7 + y * 13) % 26);
          c.fillStyle = 'rgb(' + tone + ',' + (tone - 24) + ',' + (tone - 56) + ')';
          c.fillRect(x + off + 1, y + 1, 62, 30);
        }
      }
      c.strokeStyle = 'rgba(55,40,26,0.38)';
      c.lineWidth = 2;
      for (let y = 0; y < h; y += 32) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
      }
    }, 1, 1);

    // Hazard stripe texture for crane iron block & barriers
    this.hazardTex = this.makeTexture(256, 256, (c, w, h) => {
      c.fillStyle = '#2d3133';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#d9a429';
      for (let i = -h; i < w + h; i += 44) {
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i + 22, 0);
        c.lineTo(i + 22 - h * 0.65, h);
        c.lineTo(i - h * 0.65, h);
        c.closePath();
        c.fill();
      }
      // Rivets & grime band
      c.fillStyle = 'rgba(20,22,24,0.32)';
      c.fillRect(0, 0, w, 28);
      c.fillRect(0, h - 28, w, 28);
    }, 1, 1);

    // Segmented neutron bomb armor + glowing lava cracks
    const bombDiffuse = this.makeTexture(512, 256, (c, w, h) => {
      c.fillStyle = '#222426';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#121315';
      c.lineWidth = 5;
      for (let x = 0; x < w; x += 64) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, h);
        c.stroke();
      }
      for (let y = 32; y < h; y += 64) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y);
        c.stroke();
      }
      // Molten fissures
      c.strokeStyle = '#ff6a18';
      c.lineWidth = 4;
      for (let i = 0; i < 12; i++) {
        const sx = (i * 47) % w;
        const sy = 28 + ((i * 53) % (h - 56));
        c.beginPath();
        c.moveTo(sx, sy);
        c.lineTo(sx + 28, sy + 18);
        c.lineTo(sx + 52, sy - 10);
        c.stroke();
      }
    }, 1, 1);

    const bombEmissive = this.makeTexture(512, 256, (c, w, h) => {
      c.fillStyle = '#000000';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#ff7b1c';
      c.shadowColor = '#ff3d00';
      c.shadowBlur = 10;
      c.lineWidth = 5;
      for (let i = 0; i < 12; i++) {
        const sx = (i * 47) % w;
        const sy = 28 + ((i * 53) % (h - 56));
        c.beginPath();
        c.moveTo(sx, sy);
        c.lineTo(sx + 28, sy + 18);
        c.lineTo(sx + 52, sy - 10);
        c.stroke();
      }
      // Equatorial core vent rings
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, h * 0.5);
      c.lineTo(w, h * 0.5);
      c.stroke();
    }, 1, 1);

    this.mats = {
      road: new THREE.MeshStandardMaterial({
        map: this.roadTex,
        roughness: 0.52,
        metalness: 0.14,
      }),
      stone: new THREE.MeshStandardMaterial({
        map: this.stoneTex,
        roughness: 0.86,
        metalness: 0.04,
      }),
      palazzo: new THREE.MeshStandardMaterial({
        map: this.stoneTex,
        color: 0xd9a87a,
        roughness: 0.85,
      }),
      roof: new THREE.MeshStandardMaterial({
        color: 0x8a4832,
        roughness: 0.88,
      }),
      craneYellow: new THREE.MeshStandardMaterial({
        color: 0xdca02a,
        roughness: 0.42,
        metalness: 0.58,
      }),
      craneDark: new THREE.MeshStandardMaterial({
        color: 0x2a2e31,
        roughness: 0.48,
        metalness: 0.72,
      }),
      ironBlock: new THREE.MeshStandardMaterial({
        map: this.hazardTex,
        color: 0xc8ccd0,
        roughness: 0.45,
        metalness: 0.68,
      }),
      steelCable: new THREE.MeshStandardMaterial({
        color: 0x1b1e20,
        roughness: 0.35,
        metalness: 0.85,
      }),
      carBody: new THREE.MeshStandardMaterial({
        color: 0x121417,
        roughness: 0.16,
        metalness: 0.88,
      }),
      chrome: new THREE.MeshStandardMaterial({
        color: 0xe6ebef,
        roughness: 0.1,
        metalness: 0.98,
      }),
      glass: new THREE.MeshStandardMaterial({
        color: 0x18222a,
        roughness: 0.08,
        metalness: 0.9,
      }),
      tire: new THREE.MeshStandardMaterial({
        color: 0x141516,
        roughness: 0.88,
        metalness: 0.05,
      }),
      taillight: new THREE.MeshStandardMaterial({
        color: 0xff2211,
        emissive: 0xff1e0a,
        emissiveIntensity: 3.2,
      }),
      headlight: new THREE.MeshStandardMaterial({
        color: 0xfff3d4,
        emissive: 0xffe4a8,
        emissiveIntensity: 2.8,
      }),
      bomb: new THREE.MeshStandardMaterial({
        map: bombDiffuse,
        emissiveMap: bombEmissive,
        emissive: new THREE.Color(0xff5e14),
        emissiveIntensity: 2.4,
        roughness: 0.42,
        metalness: 0.78,
      }),
      water: new THREE.MeshStandardMaterial({
        color: 0x1c4b54,
        map: this.makeTexture(256, 256, (c, w, h) => {
          c.fillStyle = '#1b4a54';
          c.fillRect(0, 0, w, h);
          for (let i = 0; i < 120; i++) {
            const x = (i * 53) % w;
            const y = (i * 37) % h;
            c.fillStyle = i % 3 === 0 ? 'rgba(255,204,132,0.22)' : 'rgba(130,195,206,0.16)';
            c.fillRect(x, y, 24 + (i % 26), 2);
          }
        }, 12, 60),
        roughness: 0.18,
        metalness: 0.68,
      }),
      guide: new THREE.MeshBasicMaterial({
        color: 0xdbfa36,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      }),
      ramp: new THREE.MeshStandardMaterial({
        map: this.hazardTex,
        color: 0xbfc4c2,
        roughness: 0.5,
        metalness: 0.6,
      }),
    };
  }

  buildSkyAndHorizon() {
    // Volumetric-feel Golden Hour sky dome shader
    const skyGeo = new THREE.SphereGeometry(620, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        sunDir: { value: new THREE.Vector3(0.36, 0.14, -0.92).normalize() },
      },
      vertexShader: [
        'varying vec3 vDir;',
        'void main() {',
        '  vDir = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 sunDir;',
        'varying vec3 vDir;',
        'void main() {',
        '  float h = clamp(vDir.y, 0.0, 1.0);',
        '  vec3 zenith = vec3(0.10, 0.15, 0.28);',
        '  vec3 mid = vec3(0.66, 0.36, 0.25);',
        '  vec3 horizon = vec3(0.95, 0.62, 0.34);',
        '  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));',
        '  col = mix(col, zenith, smoothstep(0.18, 0.72, h));',
        '  float sunAmt = max(dot(normalize(vDir), sunDir), 0.0);',
        '  col += vec3(1.0, 0.62, 0.25) * pow(sunAmt, 10.0) * 0.65;',
        '  col += vec3(1.0, 0.94, 0.78) * pow(sunAmt, 180.0) * 2.2;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'),
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    // Distant Vatican St. Peter's Basilica dome & Rome skyline silhouette
    this.horizonGroup = new THREE.Group();
    const silMat = new THREE.MeshBasicMaterial({
      color: 0x8f5d44,
      transparent: true,
      opacity: 0.72,
      fog: false,
    });
    const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(22, 25, 36, 18), silMat);
    domeBase.position.set(-42, 4, -420);
    const domeCupola = new THREE.Mesh(
      new THREE.SphereGeometry(22, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      silMat,
    );
    domeCupola.position.set(-42, 22, -420);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 4.2, 13, 10), silMat);
    lantern.position.set(-42, 46, -420);
    this.horizonGroup.add(domeBase, domeCupola, lantern);
    this.scene.add(this.horizonGroup);
  }

  buildBridgeAndRiver() {
    this.world = new THREE.Group();
    this.scene.add(this.world);

    // Road deck (width 15m, spans entire Rome track + climax zone)
    const roadLen = 1480;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(15.2, roadLen), this.mats.road);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -roadLen / 2 + 60);
    road.receiveShadow = true;
    this.world.add(road);

    // Sidewalks / curbs
    const curbGeo = new THREE.BoxGeometry(1.4, 0.35, roadLen);
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, this.mats.stone);
      curb.position.set(side * 8.2, 0.17, -roadLen / 2 + 60);
      curb.receiveShadow = true;
      this.world.add(curb);
    }

    // Left Roman embankment wall
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.35, roadLen), this.mats.stone);
    leftWall.position.set(-9.0, 0.68, -roadLen / 2 + 60);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    this.world.add(leftWall);

    // Right bridge parapet wall (split around the climax impact zone so parapet can shatter!)
    const rightWallBefore = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 1110), this.mats.stone);
    rightWallBefore.position.set(9.0, 0.62, -555 + 60);
    rightWallBefore.castShadow = true;
    rightWallBefore.receiveShadow = true;
    this.world.add(rightWallBefore);

    // Breakable parapet section at the bomb impact zone (z = -1140..-1166)
    this.breakableParapet = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 22), this.mats.stone);
    this.breakableParapet.position.set(9.0, 0.62, -1152);
    this.world.add(this.breakableParapet);

    // Shimmering Tiber River below the right side of the bridge (y = -7.5m)
    const river = new THREE.Mesh(new THREE.PlaneGeometry(240, roadLen), this.mats.water);
    river.rotation.x = -Math.PI / 2;
    river.position.set(130, -7.5, -roadLen / 2 + 60);
    river.receiveShadow = true;
    this.river = river;
    this.world.add(river);

    // Stone river quay / bridge drop wall on the right
    const quay = new THREE.Mesh(new THREE.BoxGeometry(4.5, 8.2, roadLen), this.mats.stone);
    quay.position.set(11.2, -4.1, -roadLen / 2 + 60);
    this.world.add(quay);

    // Recycled Roman palazzos on the left side + Roman streetlamps on both sides
    this.palazzos = [];
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      const bh = 13 + (i % 3) * 4.5;
      const bw = 11 + (i % 2) * 3;
      const bd = 18 + (i % 3) * 4;
      const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), this.mats.palazzo);
      body.position.y = bh / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(bw * 0.78, 3.6, 4), this.mats.roof);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = bh + 1.8;
      g.add(roof);
      // Warm glowing arched windows
      const winMat = new THREE.MeshBasicMaterial({ color: 0xffd592 });
      for (let wy = 4; wy < bh - 2; wy += 4.2) {
        for (let wz = -bd * 0.32; wz <= bd * 0.32; wz += bd * 0.32) {
          const win = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2), winMat);
          win.rotation.y = Math.PI / 2;
          win.position.set(bw / 2 + 0.05, wy, wz);
          g.add(win);
        }
      }
      g.position.set(-16.5 - (i % 2) * 1.5, 0, -i * 28);
      this.world.add(g);
      this.palazzos.push(g);
    }

    this.lamps = [];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2e312e, metalness: 0.7, roughness: 0.4 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
    for (let i = 0; i < 20; i++) {
      for (const side of [-1, 1]) {
        const lg = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 6.8, 6), poleMat);
        pole.position.y = 3.4;
        lg.add(pole);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.1), poleMat);
        arm.position.set(-side * 0.6, 6.7, 0);
        lg.add(arm);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), bulbMat);
        bulb.position.set(-side * 1.15, 6.55, 0);
        lg.add(bulb);
        lg.position.set(side * 8.6, 0, -i * 22);
        this.world.add(lg);
        this.lamps.push(lg);
      }
    }

    // Tactical guide chevrons in the final 280m leading to the right-side ramp
    this.guideGroup = new THREE.Group();
    const chevShape = new THREE.Shape();
    chevShape.moveTo(-1.3, 0);
    chevShape.lineTo(0, -1.6);
    chevShape.lineTo(1.3, 0);
    chevShape.lineTo(0.8, 0);
    chevShape.lineTo(0, -1.0);
    chevShape.lineTo(-0.8, 0);
    chevShape.closePath();
    const chevGeo = new THREE.ShapeGeometry(chevShape);
    for (let d = 880; d < 1130; d += 18) {
      const m = new THREE.Mesh(chevGeo, this.mats.guide);
      m.rotation.x = -Math.PI / 2;
      m.position.set(0.61 * 5.6, 0.06, -d);
      this.guideGroup.add(m);
    }
    this.world.add(this.guideGroup);

    // Bridge-side steel launch ramp aimed directly at the crane boom impact arm!
    const rampGeo = new THREE.BoxGeometry(4.1, 0.4, 12.5);
    this.ramp = new THREE.Mesh(rampGeo, this.mats.ramp);
    this.ramp.position.set(4.1, 1.1, -1135);
    this.ramp.rotation.x = 0.21;
    this.ramp.castShadow = true;
    this.ramp.receiveShadow = true;
    this.world.add(this.ramp);
  }

  // Sculpted 1970 Dodge Charger R/T with iconic chrome V8 supercharger blower
  buildCharger() {
    this.car = new THREE.Group();
    const body = new THREE.Group();
    this.carBody = body;
    this.car.add(body);

    // Main low muscle chassis
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.56, 4.95), this.mats.carBody);
    lower.position.y = 0.56;
    lower.castShadow = true;
    body.add(lower);

    // Sculpted fastback cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.48, 2.25), this.mats.carBody);
    cabin.position.set(0, 1.04, 0.2);
    cabin.castShadow = true;
    body.add(cabin);

    // Tinted rear & front windshields
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.42, 0.6), this.mats.glass);
    rearGlass.position.set(0, 1.0, 1.25);
    rearGlass.rotation.x = -0.45;
    body.add(rearGlass);
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.42, 0.55), this.mats.glass);
    frontGlass.position.set(0, 1.0, -0.92);
    frontGlass.rotation.x = 0.48;
    body.add(frontGlass);

    // Iconic twin satin silver racing stripes
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xb8bec2, roughness: 0.3, metalness: 0.7 });
    for (const sx of [-0.16, 0.16]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 4.9), stripeMat);
      st.position.set(sx, 0.855, 0);
      body.add(st);
    }

    // Towering Chrome V8 Supercharger Blower protruding through the hood!
    const blowerBase = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.38, 0.92), this.mats.chrome);
    blowerBase.position.set(0, 1.02, -1.55);
    body.add(blowerBase);
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.24, 0.64), this.mats.chrome);
    scoop.position.set(0, 1.28, -1.62);
    body.add(scoop);
    const intakeRed = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.14, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xcc1a1a, roughness: 0.3, metalness: 0.4 }),
    );
    intakeRed.position.set(0, 1.28, -1.94);
    body.add(intakeRed);

    // Chrome bumpers
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.18, 0.18), this.mats.chrome);
    rearBumper.position.set(0, 0.38, 2.48);
    body.add(rearBumper);
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.18, 0.18), this.mats.chrome);
    frontBumper.position.set(0, 0.38, -2.48);
    body.add(frontBumper);

    // Triple glowing red taillights on each side
    for (const side of [-1, 1]) {
      for (const offset of [-0.14, 0, 0.14]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.19, 0.06), this.mats.taillight);
        tl.position.set(side * 0.72 + offset, 0.62, 2.48);
        body.add(tl);
      }
      // Quad headlights
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), this.mats.headlight);
      hl.position.set(side * 0.68, 0.6, -2.48);
      body.add(hl);
    }

    // Dual exhaust pipes + dynamic nitro flame cones
    this.flames = [];
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x6ce0ff,
      transparent: true,
      opacity: 0.9,
    });
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8), this.mats.chrome);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(side * 0.62, 0.28, 2.52);
      body.add(pipe);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.25, 8), flameMat);
      flame.rotation.x = Math.PI / 2;
      flame.position.set(side * 0.62, 0.28, 3.2);
      flame.visible = false;
      body.add(flame);
      this.flames.push(flame);
    }

    // Four wide racing wheels (front pair steers)
    this.wheels = [];
    this.frontPivots = [];
    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.32, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.34, 10);
    rimGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz, front] of [
      [-1.02, -1.52, true],
      [1.02, -1.52, true],
      [-1.04, 1.48, false],
      [1.04, 1.48, false],
    ]) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.38, wz);
      const wheel = new THREE.Group();
      const tire = new THREE.Mesh(wheelGeo, this.mats.tire);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, this.mats.chrome);
      wheel.add(tire, rim);
      pivot.add(wheel);
      this.car.add(pivot);
      this.wheels.push(wheel);
      if (front) this.frontPivots.push(pivot);
    }

    this.scene.add(this.car);
  }

  // Giant flaming segmented spherical bomb (10-ton Fast X Rome neutron bomb)
  buildBomb() {
    this.bombGroup = new THREE.Group();
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(2.65, 2), this.mats.bomb);
    core.castShadow = true;
    this.bombMesh = core;
    this.bombGroup.add(core);

    // Armored equatorial steel bands
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x35393c, metalness: 0.85, roughness: 0.32 });
    const band1 = new THREE.Mesh(new THREE.TorusGeometry(2.68, 0.14, 8, 28), bandMat);
    const band2 = band1.clone();
    band2.rotation.x = Math.PI / 2;
    this.bombMesh.add(band1, band2);

    // Translucent flickering fire halo around the bomb
    this.bombHalo = new THREE.Mesh(
      new THREE.SphereGeometry(3.05, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0xff6210,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.bombGroup.add(this.bombHalo);
    this.scene.add(this.bombGroup);
  }

  // Build a high-detail movie-accurate construction Tower Crane on the right riverbank
  // with rotating slewing ring, lattice jib extending LEFT over the bridge, and a massive
  // steel/iron counterweight block suspended by 4 dynamic steel cables.
  buildTowerCrane() {
    this.craneRoot = new THREE.Group();
    // Anchored on the right riverbank quay right beside z = -1148
    this.craneRoot.position.set(14.5, -7.5, -1148);
    this.scene.add(this.craneRoot);

    const yellow = this.mats.craneYellow;
    const dark = this.mats.craneDark;

    // 1. Concrete ballast foundation & steel portal legs on the riverbank
    const base = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.0, 6.8), this.mats.stone);
    base.position.y = 1.5;
    base.castShadow = true;
    base.receiveShadow = true;
    this.craneRoot.add(base);

    // 2. Vertical 4-chord steel lattice mast (height 26m, rising ~18.5m above bridge road)
    const mastH = 26.5;
    const half = 1.15;
    const chordGeo = new THREE.BoxGeometry(0.24, mastH, 0.24);
    for (const cx of [-half, half]) {
      for (const cz of [-half, half]) {
        const chord = new THREE.Mesh(chordGeo, yellow);
        chord.position.set(cx, 3 + mastH / 2, cz);
        chord.castShadow = true;
        this.craneRoot.add(chord);
      }
    }
    // Cross-bracing lattice struts up the mast
    const braceLen = Math.hypot(half * 2, 2.4);
    const braceGeo = new THREE.BoxGeometry(0.11, braceLen, 0.11);
    for (let y = 4.2; y < 3 + mastH - 1.2; y += 2.4) {
      for (const side of [-1, 1]) {
        const b1 = new THREE.Mesh(braceGeo, yellow);
        b1.position.set(0, y, side * half);
        b1.rotation.z = Math.atan2(half * 2, 2.4) * ((Math.round(y) % 2) ? 1 : -1);
        this.craneRoot.add(b1);

        const b2 = new THREE.Mesh(braceGeo, yellow);
        b2.position.set(side * half, y, 0);
        b2.rotation.x = Math.atan2(half * 2, 2.4) * ((Math.round(y) % 2) ? -1 : 1);
        this.craneRoot.add(b2);
      }
    }

    // 3. Slewing Ring / Turntable Bearing (回转支承) at mast top (y = 29.8)
    const slewRing = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.9, 20), dark);
    slewRing.position.y = 29.8;
    this.craneRoot.add(slewRing);

    // 4. Upper Rotating Turntable Group (pivots around Y-axis!)
    this.craneTurntable = new THREE.Group();
    this.craneTurntable.position.set(0, 30.3, 0);
    this.craneRoot.add(this.craneTurntable);

    // Operator cab on the side of the turntable
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.6, 2.4), yellow);
    cab.position.set(1.8, 1.3, 1.7);
    cab.castShadow = true;
    this.craneTurntable.add(cab);
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.5, 1.8), this.mats.glass);
    cabGlass.position.set(1.75, 1.55, 2.05);
    this.craneTurntable.add(cabGlass);

    // Flashing amber warning beacon on cab roof
    this.beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffaa00 }),
    );
    this.beacon.position.set(1.8, 2.8, 1.7);
    this.craneTurntable.add(this.beacon);

    // Cathead / Apex tower peak above turntable
    const apex = new THREE.Mesh(new THREE.ConeGeometry(1.5, 6.2, 4), yellow);
    apex.rotation.y = Math.PI / 4;
    apex.position.y = 3.2;
    this.craneTurntable.add(apex);

    // Main Horizontal Triangular Lattice Jib extending LEFT (-X) across the Tiber bridge (26m long)
    const jibLen = 26;
    const jibTop = new THREE.Mesh(new THREE.BoxGeometry(jibLen, 0.24, 0.24), yellow);
    jibTop.position.set(-jibLen / 2 + 1.5, 2.1, 0);
    jibTop.castShadow = true;
    this.craneTurntable.add(jibTop);

    for (const jz of [-0.95, 0.95]) {
      const jibBot = new THREE.Mesh(new THREE.BoxGeometry(jibLen, 0.22, 0.22), yellow);
      jibBot.position.set(-jibLen / 2 + 1.5, 0.4, jz);
      jibBot.castShadow = true;
      this.craneTurntable.add(jibBot);
    }
    // Jib truss web diagonals
    const webGeo = new THREE.BoxGeometry(0.11, 2.1, 0.11);
    for (let x = 0; x > -jibLen + 2; x -= 2.2) {
      for (const jz of [-0.95, 0.95]) {
        const w1 = new THREE.Mesh(webGeo, yellow);
        w1.position.set(x, 1.25, jz * 0.5);
        w1.rotation.z = 0.52;
        w1.rotation.x = jz > 0 ? 0.35 : -0.35;
        this.craneTurntable.add(w1);
      }
    }

    // Rear Counter-Jib extending RIGHT (+X) with heavy concrete rear ballast
    const counterLen = 12;
    const counterArm = new THREE.Mesh(new THREE.BoxGeometry(counterLen, 0.85, 1.8), yellow);
    counterArm.position.set(counterLen / 2 + 0.5, 0.8, 0);
    counterArm.castShadow = true;
    this.craneTurntable.add(counterArm);
    const rearBallast = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 2.8), this.mats.stone);
    rearBallast.position.set(counterLen - 1.4, 1.8, 0);
    this.craneTurntable.add(rearBallast);

    // Steel Pendant Tie-Rods (拉杆) from Cathead apex to Jib & Counter-Jib
    const addTie = (x1, y1, x2, y2) => {
      const len = Math.hypot(x2 - x1, y2 - y1);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 6), dark);
      rod.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
      rod.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
      this.craneTurntable.add(rod);
    };
    addTie(0, 6.0, -17.5, 2.1);
    addTie(0, 6.0, 10.5, 1.2);

    // Structural yellow/dark slewing collar & bridge-level crane truss outrigger on the mast
    const outrigger = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.6, 2.4), this.mats.ironBlock);
    outrigger.position.set(-3.2, 9.8, 1.8);
    outrigger.castShadow = true;
    this.craneRoot.add(outrigger);

    // 5. Trolley & Pendulum Pivot on the LEFT side of the jib (x = -18.5 in craneTurntable space)
    // At rest (yaw = 0), x = 14.5 - 18.5 = -4.0 (left lane of bridge!), y = -7.5 + 30.3 = +22.8m above bridge
    this.trolleyPivot = new THREE.Group();
    this.trolleyPivot.position.set(-18.5, 0.2, 0);
    this.craneTurntable.add(this.trolleyPivot);

    const trolley = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 2.2), dark);
    this.trolleyPivot.add(trolley);

    // Pendulum assembly: rotates in 2 axes (swingX = radial centrifugal swing, swingZ = tangential lag/whip)
    this.pendulum = new THREE.Group();
    this.trolleyPivot.add(this.pendulum);

    // 4 taut steel wire cables descending 18.2m to the massive iron block
    const cableLen = 18.2;
    const cableGeo = new THREE.CylinderGeometry(0.055, 0.055, cableLen, 6);
    for (const [cx, cz] of [
      [-0.7, -0.55],
      [0.7, -0.55],
      [-0.7, 0.55],
      [0.7, 0.55],
    ]) {
      const cable = new THREE.Mesh(cableGeo, this.mats.steelCable);
      cable.position.set(cx, -cableLen / 2, cz);
      this.pendulum.add(cable);
    }

    // Pulley hook spreader beam
    const spreader = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.55, 1.5), yellow);
    spreader.position.set(0, -cableLen, 0);
    this.pendulum.add(spreader);

    // Massive Left-Side Iron/Steel Block (左侧悬吊巨型铁块)
    this.ironBlock = new THREE.Group();
    this.ironBlock.position.set(0, -cableLen - 1.9, 0);
    const blockCore = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.1, 2.9), this.mats.ironBlock);
    blockCore.castShadow = true;
    blockCore.receiveShadow = true;
    this.ironBlock.add(blockCore);

    // Heavy bolted steel corner reinforcement I-beams on the iron block
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.42, 3.05), dark);
      rib.position.y = side * 1.38;
      this.ironBlock.add(rib);
    }
    this.pendulum.add(this.ironBlock);
  }

  buildObstacles() {
    this.obstacleMeshes = [];
    const barMat = new THREE.MeshStandardMaterial({ map: this.hazardTex, roughness: 0.55 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x26282a, metalness: 0.7, roughness: 0.5 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff9d1c });
    for (const [at, lane] of missions[0].obstacles) {
      const g = new THREE.Group();
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 0.35), barMat);
      board.position.y = 0.85;
      board.castShadow = true;
      g.add(board);
      for (const sx of [-1.4, 1.4]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.8), legMat);
        leg.position.set(sx, 0.55, 0);
        g.add(leg);
      }
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), beaconMat);
      light.position.set(0, 1.5, 0);
      g.add(light);
      g.position.set(lane * 5.6, 0, -at);
      this.world.add(g);
      this.obstacleMeshes.push(g);
    }
  }

  // Reusable 3D particle pools for bomb flames, crane impact sparks, stone debris, and Tiber water splash
  buildParticles() {
    // 1. Bomb fire/ember trail
    this.fireSprites = [];
    const fireGeo = new THREE.DodecahedronGeometry(0.45, 0);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffe066 : i % 2 === 0 ? 0xff6214 : 0x452d24,
        transparent: true,
        opacity: 0.78,
      });
      const m = new THREE.Mesh(fireGeo, mat);
      this.scene.add(m);
      this.fireSprites.push(m);
    }

    // 2. Crane slewing & impact sparks
    this.sparks = [];
    const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.75);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd266 });
    for (let i = 0; i < 42; i++) {
      const s = new THREE.Mesh(sparkGeo, sparkMat);
      s.visible = false;
      this.scene.add(s);
      this.sparks.push(s);
    }

    // 3. Shattered Roman parapet stone chunks
    this.debris = [];
    const debGeo = new THREE.DodecahedronGeometry(0.55, 0);
    for (let i = 0; i < 16; i++) {
      const d = new THREE.Mesh(debGeo, this.mats.stone);
      d.visible = false;
      this.scene.add(d);
      this.debris.push(d);
    }

    // 4. Tiber River splash column + shockwave ring + underwater detonation plume
    this.splashGroup = new THREE.Group();
    this.splashGroup.visible = false;
    this.splashDrops = [];
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0xe2f5f7,
      roughness: 0.25,
      transparent: true,
      opacity: 0.85,
    });
    const dropGeo = new THREE.SphereGeometry(1.15, 8, 6);
    for (let i = 0; i < 36; i++) {
      const d = new THREE.Mesh(dropGeo, dropMat);
      this.splashGroup.add(d);
      this.splashDrops.push(d);
    }
    this.shockRing = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 4.2, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffb866,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      }),
    );
    this.shockRing.rotation.x = -Math.PI / 2;
    this.splashGroup.add(this.shockRing);

    this.blastDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 18, 12),
      new THREE.MeshBasicMaterial({
        color: 0xff7b22,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.splashGroup.add(this.blastDome);
    this.scene.add(this.splashGroup);
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  // Smoothstep helper
  smooth(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  updateSparks(originX, originY, originZ, burstT, spread = 12) {
    const active = burstT > 0 && burstT < 1.35;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!active) {
        s.visible = false;
        continue;
      }
      const life = (burstT + (i % 7) * 0.04) % 0.9;
      const ang = i * 2.39996;
      const spd = spread * (0.45 + ((i * 13) % 10) / 14);
      const vx = Math.cos(ang) * spd;
      const vy = 4 + ((i * 7) % 11) * 1.1;
      const vz = Math.sin(ang) * spd;
      s.visible = true;
      s.position.set(
        originX + vx * life,
        originY + vy * life - 9.8 * life * life,
        originZ + vz * life,
      );
      s.lookAt(s.position.x + vx, s.position.y + vy - 19.6 * life, s.position.z + vz);
      const sc = Math.max(0.15, 1.2 - life * 1.1);
      s.scale.set(sc, sc, sc * 1.8);
    }
  }

  updateDebris(originX, originY, originZ, dt) {
    const active = dt > 0 && dt < 2.2;
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (!active) {
        d.visible = false;
        continue;
      }
      d.visible = true;
      const vx = 8 + ((i * 11) % 9) * 1.8;
      const vy = 4.5 + ((i * 7) % 7) * 1.3;
      const vz = (((i * 17) % 13) - 6) * 1.6;
      d.position.set(
        originX + vx * dt,
        Math.max(-7.5, originY + vy * dt - 8.5 * dt * dt),
        originZ + vz * dt,
      );
      d.rotation.set(dt * (2 + (i % 4)), dt * (3 + (i % 3)), dt * 2.5);
    }
  }

  // Update the movie's 4-stage Tower Crane & Pendulum Climax in full 3D!
  updateClimax(t) {
    // Stage 1 (0..0.95s): Charger launches off right-side ramp into crane impact arm
    const launch = clamp(t / 0.88, 0, 1);
    const carZ = -1126 - launch * 24 - Math.max(0, t - 0.88) * 16;
    const carX = 3.8 + Math.sin(launch * Math.PI) * 3.4 - Math.max(0, t - 0.95) * 1.1;
    const carY =
      t < 1.45
        ? Math.max(0, Math.sin(clamp(t / 1.45, 0, 1) * Math.PI) * 5.6)
        : 0;
    this.car.position.set(carX, carY, carZ);
    this.car.rotation.set(
      t < 0.9 ? 0.24 * Math.sin(launch * Math.PI) : -0.1 * Math.max(0, 1 - (t - 0.9) * 1.4),
      t < 0.95 ? -0.18 * launch : 0.1 * Math.sin(Math.min(1, t - 0.95) * Math.PI),
      t < 1.1 ? 0.22 * Math.sin(launch * Math.PI) : 0,
    );

    // Stage 2 (0.82..2.55s): Forced turntable slewing + coupled pendulum swing of left-side iron block!
    // Starts at yaw = +0.52 rad (iron block hanging over left lane upstream), then whips counter-clockwise
    // to yaw = -0.92 rad so the massive iron block sweeps LEFT -> RIGHT across the bridge into the bomb!
    const slewU = this.smooth(0.82, 2.65, t);
    const hitRecoil = t > 2.28 ? 0.14 * Math.sin(clamp((t - 2.28) / 1.4, 0, 1) * Math.PI) : 0;
    const yaw = 0.52 - slewU * 1.44 + hitRecoil;
    this.craneTurntable.rotation.y = yaw;

    // Coupled pendulum dynamics: centripetal force flares cables outward (-Z rot), tangential inertia lags then whips (+X rot)
    const omega = t > 0.82 && t < 2.75 ? Math.sin(((t - 0.82) / 1.93) * Math.PI) : 0;
    const radialSwing = omega * 0.48;
    const tangSwing =
      t < 0.82
        ? Math.sin(t * 2) * 0.04
        : t < 2.28
          ? 0.36 * Math.sin(((t - 0.82) / 1.46) * Math.PI) - 0.28 * this.smooth(1.55, 2.28, t)
          : -0.22 * Math.cos((t - 2.28) * 3.6) * Math.exp(-(t - 2.28) * 0.95);
    this.pendulum.rotation.set(tangSwing, 0, -radialSwing);

    // Compute world position of the swinging iron block for impact sync
    this.craneRoot.updateMatrixWorld(true);
    const blockWorld = new THREE.Vector3();
    this.ironBlock.getWorldPosition(blockWorld);

    // Stage 3 (2.25..3.55s): Bomb approaches along bridge, gets slammed sideways by the iron block!
    const impactT = 2.28;
    const riverT = 3.55;
    if (t < impactT) {
      // Bomb rolls toward the Vatican right into the swinging block's path
      const bz = -1122 - (t / impactT) * 38;
      this.bombGroup.position.set(-1.4 + Math.sin(t * 2.2) * 0.5, 2.65, bz);
      this.bombMesh.rotation.x = -t * 5.2;
      this.breakableParapet.visible = true;
    } else if (t < riverT) {
      // Launched sideways off the bridge in a parabolic arc into the Tiber River!
      const f = (t - impactT) / (riverT - impactT);
      const startX = -1.2;
      const startZ = -1160;
      const targetX = 46;
      const targetZ = -1178;
      const bx = startX + (targetX - startX) * f;
      const bz = startZ + (targetZ - startZ) * f;
      const by = 2.65 + Math.sin(f * Math.PI) * 14.5 - f * f * 10.2;
      this.bombGroup.position.set(bx, by, bz);
      this.bombMesh.rotation.set(-t * 6.5, t * 4.2, -t * 5.1);
      this.breakableParapet.visible = f < 0.18;
    } else {
      // Underwater in the Tiber River
      this.bombGroup.position.set(46, -11, -1178);
      this.breakableParapet.visible = false;
    }

    // Sparks: first at crane impact/turntable (t=0.85), then massive burst at iron-block-to-bomb collision (t=2.28)
    if (t >= 0.82 && t < 2.22) {
      this.updateSparks(14.5, 22.8, -1148, t - 0.82, 11);
      this.flashLight.position.set(10, 8, -1145);
      this.flashLight.intensity = Math.max(0, (1 - (t - 0.82) * 2.5) * 9);
    } else if (t >= impactT && t < riverT) {
      this.updateSparks(blockWorld.x, blockWorld.y, blockWorld.z, t - impactT, 18);
      this.flashLight.position.set(blockWorld.x, blockWorld.y, blockWorld.z);
      this.flashLight.intensity = Math.max(0, (1 - (t - impactT) * 2.2) * 14);
    } else {
      this.updateSparks(0, 0, 0, -1);
      this.flashLight.intensity = 0;
    }

    // Shattered bridge parapet chunks flying when bomb smashes through at t=2.45
    this.updateDebris(9.2, 1.2, -1162, t - 2.42);

    // Stage 4 (3.55..5.4s): River splash column + underwater detonation plume
    if (t >= riverT) {
      const sp = t - riverT;
      this.splashGroup.visible = true;
      this.splashGroup.position.set(46, -7.2, -1178);
      for (let i = 0; i < this.splashDrops.length; i++) {
        const d = this.splashDrops[i];
        const ang = (i / this.splashDrops.length) * Math.PI * 2;
        const rad = (2.5 + ((i * 7) % 10)) * (0.4 + sp * 1.45);
        const h = (14 + ((i * 11) % 14)) * sp - 7.8 * sp * sp;
        d.position.set(Math.cos(ang) * rad, Math.max(-1, h), Math.sin(ang) * rad);
        const s = Math.max(0.2, 1.8 - sp * 0.65);
        d.scale.set(s, s * 1.7, s);
      }
      const ringSc = 1 + sp * 14;
      this.shockRing.scale.set(ringSc, ringSc, 1);
      this.shockRing.material.opacity = Math.max(0, 0.85 - sp * 0.48);

      // Underwater orange-gold blast dome blooming 0.25s after splash
      const bT = Math.max(0, sp - 0.2);
      const blastSc = bT > 0 ? 1 + Math.sin(Math.min(1, bT / 1.3) * Math.PI * 0.8) * 19 : 0.01;
      this.blastDome.scale.set(blastSc, blastSc * 0.82, blastSc);
      this.blastDome.material.opacity = Math.max(0, 0.72 - bT * 0.42);
      this.flashLight.position.set(46, 8, -1178);
      this.flashLight.intensity = Math.max(0, (1 - bT * 0.8) * 18);
    } else {
      this.splashGroup.visible = false;
    }

    // Movie-directed multi-angle camera choreography!
    const shake =
      (t > 0.82 && t < 1.15 ? 0.55 : 0) +
      (t > impactT && t < impactT + 0.4 ? 0.75 : 0) +
      (t > riverT && t < riverT + 0.55 ? 0.65 : 0);
    const sx = shake ? Math.sin(t * 70) * shake : 0;
    const sy = shake ? Math.cos(t * 63) * shake * 0.6 : 0;

    if (t < 1.05) {
      // Shot 1: Dramatic low hero tracking angle as Dom launches into the crane
      const u = clamp(t / 1.05, 0, 1);
      this.camera.fov = 62;
      this.camera.position.set(-4.5 + u * 6.5 + sx, 3.2 + u * 2.2 + sy, -1112 - u * 16);
      this.camera.lookAt(carX + 3, carY + 2.5, carZ - 10);
    } else if (t < 2.48) {
      // Shot 2: Dramatic bridge-axis elevated shot showcasing the yellow lattice crane slewing & left-side iron block whipping into the bomb!
      const u = clamp((t - 1.05) / 1.43, 0, 1);
      this.camera.fov = 58;
      this.camera.position.set(-5.5 + u * 4.5 + sx, 12.5 - u * 2.5 + sy, -1112 - u * 12);
      this.camera.lookAt(
        blockWorld.x * 0.45 + 2.0,
        Math.max(5.0, blockWorld.y * 0.5 + 3.5),
        -1154,
      );
    } else if (t < 3.65) {
      // Shot 3: Follow the flaming bomb sailing over the shattered parapet toward the Tiber River
      const u = clamp((t - 2.48) / 1.17, 0, 1);
      this.camera.fov = 58;
      this.camera.position.set(-8 + u * 18 + sx, 12.5 + sy, -1134 - u * 16);
      this.camera.lookAt(
        this.bombGroup.position.x,
        Math.max(0, this.bombGroup.position.y),
        this.bombGroup.position.z,
      );
    } else {
      // Shot 4: Epic wide shot of the Tiber River splash & underwater blast with crane silhouette
      const u = clamp((t - 3.65) / 1.75, 0, 1);
      this.camera.fov = 60;
      this.camera.position.set(-2 + u * 10 + sx, 14 + u * 3 + sy, -1124 - u * 10);
      this.camera.lookAt(38, 2.5, -1176);
    }
    this.camera.updateProjectionMatrix();
  }

  updateBombFire(t) {
    const bp = this.bombGroup.position;
    this.bombLight.position.set(bp.x, bp.y + 1.5, bp.z);
    this.bombLight.intensity = 5.0 + Math.sin(t * 27) * 1.2;
    this.bombHalo.scale.setScalar(0.96 + Math.sin(t * 21) * 0.06);

    const visible = bp.y > -7.0;
    for (let i = 0; i < this.fireSprites.length; i++) {
      const p = this.fireSprites[i];
      p.visible = visible;
      if (!visible) continue;
      const cycle = (t * 2.4 + i / this.fireSprites.length) % 1;
      const spread = 1.6 + cycle * 1.4;
      const ang = i * 1.9 + t * 2;
      p.position.set(
        bp.x + Math.cos(ang) * spread * 0.55,
        bp.y - 0.6 + cycle * 4.4,
        bp.z + cycle * 8.5 + Math.sin(ang) * 0.9,
      );
      const sc = (1 - cycle) * 1.35 + 0.15;
      p.scale.setScalar(sc);
      p.rotation.set(t * 3 + i, t * 2, i);
    }
  }

  draw(r) {
    if (!this.ready) return;
    this.resize();
    if (!this.w || !this.h) return;

    const now = performance.now() / 1000;
    const dt = this.lastTime ? Math.min(0.05, now - this.lastTime) : 0.016;
    this.lastTime = now;
    this.animT += dt;

    // Subtle animated sunset shimmer on river & beacon flash
    this.beacon.visible = Math.floor(this.animT * 3.5) % 2 === 0;
    this.mats.guide.opacity = 0.65 + 0.3 * Math.sin(this.animT * 7);

    if (r.phase === 'film' || r.outcome === 'win') {
      this.flames.forEach((f) => (f.visible = false));
      this.updateClimax(r.film);
      this.updateBombFire(this.animT);
      this.skyDome.position.copy(this.camera.position);
      this.horizonGroup.position.set(0, 0, this.camera.position.z);
      this.sun.position.set(this.camera.position.x + 55, 42, this.camera.position.z - 90);
      this.sun.target.position.set(this.camera.position.x, 0, this.camera.position.z - 40);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    // Active driving mode!
    this.splashGroup.visible = false;
    this.breakableParapet.visible = true;
    this.updateSparks(0, 0, 0, -1);
    this.updateDebris(0, 0, 0, -1);
    this.flashLight.intensity = 0;

    // Gentle wind sway on the crane's left-side iron block as player approaches
    this.craneTurntable.rotation.y = 0.52;
    this.pendulum.rotation.set(Math.sin(this.animT * 1.15) * 0.045, 0, Math.cos(this.animT * 0.9) * 0.03);

    const carX = r.lane * 5.6;
    const carZ = -r.z;
    this.car.position.set(carX, 0, carZ);
    this.car.rotation.set(
      r.boosting ? 0.025 : 0,
      -r.steer * 0.08,
      r.steer * 0.045,
    );

    // Spin wheels & steer front wheels
    const wheelSpin = r.z / 0.38;
    for (const w of this.wheels) w.rotation.x = -wheelSpin;
    for (const fp of this.frontPivots) fp.rotation.y = -r.steer * 0.32;

    // Nitro exhaust flames
    for (const f of this.flames) {
      f.visible = r.boosting;
      if (r.boosting) {
        const s = 0.85 + Math.sin(this.animT * 55) * 0.25;
        f.scale.set(1, s, 1);
      }
    }

    // Recycle palazzos & streetlamps smoothly ahead of the car
    const spanP = 16 * 28;
    for (const p of this.palazzos) {
      while (p.position.z > carZ + 35) p.position.z -= spanP;
      while (p.position.z < carZ - spanP + 35) p.position.z += spanP;
    }
    const spanL = 20 * 22;
    for (const l of this.lamps) {
      while (l.position.z > carZ + 28) l.position.z -= spanL;
      while (l.position.z < carZ - spanL + 28) l.position.z += spanL;
    }

    // Rolling flaming bomb barreling ahead down the bridge
    const bombLead = 36 + 10 * Math.sin(r.z / 130);
    const bombX = (-0.22 + 0.3 * Math.sin(r.z / 105)) * 5.4;
    const bombZ = Math.max(-1145, carZ - bombLead);
    this.bombGroup.position.set(bombX, 2.65, bombZ);
    this.bombMesh.rotation.x = -r.z / 2.65;
    this.bombMesh.rotation.z = Math.sin(r.z / 75) * 0.25;
    this.updateBombFire(this.animT);

    // Dynamic chase / cinematic camera with speed-reactive FOV and collision shake
    const hitShake = r.hit > 0.65 ? Math.sin(r.hit * 85) * 0.35 : 0;
    const targetFov = (this.camMode === 'cinema' ? 68 : 58) + (r.boosting ? 11 : Math.min(6, r.speed * 0.08));
    this.camera.fov += (targetFov - this.camera.fov) * 0.12;
    this.camera.updateProjectionMatrix();

    if (this.camMode === 'cinema') {
      // Low aggressive hood-skimming cinematic tracking angle
      this.camera.position.set(carX * 0.82 + hitShake, 2.35, carZ + 6.4);
      this.camera.lookAt(carX * 0.65, 1.55, carZ - 32);
    } else {
      // Classic UE5 third-person chase camera
      this.camera.position.set(carX * 0.72 + hitShake, 3.85, carZ + 9.2);
      this.camera.lookAt(carX * 0.55, 1.85, carZ - 26);
    }

    // Keep sky, Vatican horizon, and shadow frustum locked around the camera/car
    this.skyDome.position.copy(this.camera.position);
    this.horizonGroup.position.set(0, 0, this.camera.position.z);
    this.sun.position.set(carX + 55, 42, carZ - 65);
    this.sun.target.position.set(carX, 0, carZ - 25);

    this.renderer.render(this.scene, this.camera);
  }
}
