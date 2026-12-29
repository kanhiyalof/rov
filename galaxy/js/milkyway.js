// The galaxy and everything in it that is drawn at its true position: particles for
// the Milky Way, real stars, stars with planets, and nebulae. Units are parsecs.
(function (root) {
  const TAU = Math.PI * 2, C = Astro.CENTRE;
  // Four spiral arms, 12 degrees of pitch, spaced so that the Perseus arm passes
  // 9.9 kpc from the centre on our side (Reid et al. 2019). R = 9900 * exp(-angle * TAN).
  const TAN = Math.tan(12 * Math.PI / 180), GAP = (TAU / 4) * TAN, ARM0 = 9900;
  const BAR = 28 * Math.PI / 180;

  // Repeatable random numbers, so the galaxy looks the same on every visit.
  function randomizer(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Angle 0 is the direction of the Sun, growing the way the galaxy turns.
  const polar = (R, angle, y) => [C - R * Math.cos(angle), y, -R * Math.sin(angle)];

  // The name of the part of the galaxy a point lies in.
  function regionOf([x, y, z]) {
    const R = Math.hypot(C - x, z), angle = Math.atan2(-z, C - x);
    if (Math.abs(y) > 1500) return 'High above the disc of the galaxy';
    if (R > 16000) return 'Beyond the edge of the disc';
    if (R < 3600) return 'The central bulge and bar';
    const k = -(Math.log(R / ARM0) + angle * TAN) / GAP, arm = Math.round(k);
    if (Math.abs(k - arm) > 0.27) return 'Between two spiral arms';
    return ['Perseus Arm', 'Sagittarius-Carina Arm', 'Scutum-Centaurus Arm', R > 9000 ? 'Outer Arm' : 'Norma Arm'][((arm % 4) + 4) % 4];
  }

  function create(THREE, { detail, systems, names }) {
    const scene = new THREE.Scene();
    const rnd = randomizer(7), gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TAU * rnd());
    const shared = { uPx: { value: 1000 }, uDpr: { value: 1 }, uView: { value: 40000 }, uTime: { value: 0 } };
    const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

    const additive = (uniforms, vertexShader, fragmentShader) => new THREE.ShaderMaterial({
      uniforms: { ...shared, ...uniforms }, vertexShader, fragmentShader,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const ROUND = `
      varying vec4 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        gl_FragColor = vec4(vColor.rgb, vColor.a * (exp(-d * d * 4.0) - 0.018));
      }`;

    // ---- particles with a real size: they shrink with distance ----
    const dustMaterial = (min, max, fade) => additive(
      { uMin: { value: min }, uMax: { value: max }, uFade: { value: fade }, uAlpha: { value: 1 } }, `
      attribute vec4 tint; attribute float size;
      uniform float uPx, uDpr, uMin, uMax, uFade, uAlpha;
      varying vec4 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float s = size * uPx / max(-mv.z, 0.001);
        gl_PointSize = clamp(s, uMin * uDpr, uMax * uDpr);
        float dim = min(1.0, pow(s / (uMin * uDpr), 0.6)) * smoothstep(0.0, uFade, -mv.z);
        vColor = vec4(tint.rgb, tint.a * dim * uAlpha);
        gl_Position = projectionMatrix * mv;
      }`, ROUND);

    function cloud(list, material) {
      const n = list.length, pos = new Float32Array(n * 3), tint = new Float32Array(n * 4), size = new Float32Array(n);
      list.forEach((p, i) => { pos.set(p[0], i * 3); tint.set(p[1], i * 4); tint[i * 4 + 3] = p[2]; size[i] = p[3]; });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
      g.setAttribute('size', new THREE.BufferAttribute(size, 1));
      const points = new THREE.Points(g, material);
      points.frustumCulled = false;
      return points;
    }

    // ---- the Milky Way ----
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const WARM = rgb('#ffd9a0'), PALE = rgb('#cfdcff'), BLUE = rgb('#86aaff'), PINK = rgb('#ff5a6e'), GOLD = rgb('#ffbf7a');
    const milky = [];
    const farFromSun = (p) => Math.hypot(p[0], p[1], p[2]) > 350; // real stars fill that space
    const add = (p, color, alpha, size) => { if (farFromSun(p)) milky.push([p, color, alpha, size]); };

    // Young stars gather in clumps along the arms.
    const clumps = [];
    while (clumps.length < 2200) {
      const R = 3300 + rnd() * 11700, k = Math.floor(rnd() * 4), major = k % 2 === 0;
      if (rnd() > Math.exp(-(R - 3300) / 5200) * (major ? 1 : 0.62)) continue;
      const angle = Math.log((ARM0 * Math.exp(-GAP * k)) / R) / TAN;
      clumps.push({ R: R + gauss() * (rnd() < 0.3 ? 750 : 260), angle: angle + gauss() * 0.03, w: 70 + rnd() * 260, hot: rnd() });
    }
    for (let i = 0; i < detail * 0.5; i++) {
      const c = clumps[Math.floor(rnd() * clumps.length)], R = c.R + gauss() * c.w;
      const p = polar(R, c.angle + gauss() * (c.w * 1.8) / c.R, gauss() * 70);
      add(p, mix(BLUE, PALE, rnd()), 0.25 + rnd() * 0.45, 22 + rnd() * 26);
      if (c.hot > 0.86 && rnd() < 0.05) add(p, PINK, 0.55, 90 + rnd() * 90);
    }
    // The older disc between the arms.
    for (let i = 0; i < detail * 0.3; i++) {
      const R = -3000 * Math.log(1 - rnd() * 0.993);
      add(polar(R, rnd() * TAU, gauss() * (140 + R * 0.012)), mix(WARM, PALE, Math.min(1, R / 9000)), 0.16 + rnd() * 0.3, 22 + rnd() * 24);
    }
    // The bar and the bulge.
    for (let i = 0; i < detail * 0.18; i++) {
      const long = gauss() * 2000, wide = gauss() * 620, y = gauss() * 430 * Math.exp(-Math.abs(long) / 5200);
      const x = long * Math.cos(BAR) - wide * Math.sin(BAR), z = long * Math.sin(BAR) + wide * Math.cos(BAR);
      add([C - x, y, -z], mix(GOLD, WARM, rnd()), 0.18 + rnd() * 0.32, 22 + rnd() * 26);
    }
    // The thin halo of old stars.
    for (let i = 0; i < detail * 0.02; i++) {
      const r = 3000 + rnd() * rnd() * 22000, t = rnd() * TAU, u = rnd() * 2 - 1, s = Math.sqrt(1 - u * u);
      add([C + r * s * Math.cos(t), r * u, r * s * Math.sin(t)], WARM, 0.35, 26);
    }
    // Shuffled, so that slower devices can draw just the first part.
    for (let i = milky.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [milky[i], milky[j]] = [milky[j], milky[i]]; }
    const galaxy = cloud(milky, dustMaterial(1.1, 7, 900));
    scene.add(galaxy);

    // Soft glow of the billions of stars too faint to draw one by one, with dust lanes.
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(36000, 36000), additive({ uAlpha: { value: 1 } }, `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, `
      varying vec2 vP; uniform float uAlpha;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      void main() {
        float R = length(vP), angle = atan(vP.y, vP.x);
        float along = (log(R / ${ARM0.toFixed(1)}) + angle * ${TAN.toFixed(6)}) / ${GAP.toFixed(6)};
        float k = floor(along + 0.5), ph = along - k;
        float major = mod(k, 2.0) < 0.5 ? 1.0 : 0.6;
        float rough = fbm(vP / 900.0), fine = fbm(vP / 260.0 + 30.0);
        ph += (rough - 0.5) * 0.35;
        float arm = (0.75 * exp(-ph * ph * 30.0) + 0.35 * exp(-ph * ph * 7.0)) * major * smoothstep(2600.0, 4600.0, R);
        float lane = exp(-pow((ph + 0.2) * 7.5, 2.0)) * smoothstep(2500.0, 4500.0, R);
        float disc = exp(-R / 3300.0);
        vec2 b = mat2(${Math.cos(BAR).toFixed(5)}, -${Math.sin(BAR).toFixed(5)}, ${Math.sin(BAR).toFixed(5)}, ${Math.cos(BAR).toFixed(5)}) * vP;
        float bar = exp(-pow(length(b / vec2(3000.0, 1050.0)), 2.0) * 1.1);
        float core = exp(-R / 700.0);
        float edge = 1.0 - smoothstep(11500.0, 17000.0, R + (rough - 0.5) * 4000.0);
        vec3 c = vec3(0.50, 0.62, 1.0) * arm * (0.25 + 0.95 * fine) * (0.20 + 1.15 * exp(-R / 6500.0));
        c += mix(vec3(1.0, 0.80, 0.55), vec3(0.45, 0.55, 0.95), smoothstep(1500.0, 8000.0, R)) * disc * 0.75 * (0.55 + 0.9 * fine);
        c += vec3(0.30, 0.40, 0.85) * exp(-R / 7000.0) * 0.20 * (0.4 + 1.2 * rough);
        c += vec3(1.0, 0.76, 0.48) * bar * 0.55 + vec3(1.0, 0.90, 0.74) * core * 0.9;
        c += vec3(1.0, 0.25, 0.35) * arm * smoothstep(0.62, 0.80, fine) * 0.8;
        c *= 1.0 - 0.75 * lane * smoothstep(0.30, 0.62, fine) - 0.25 * smoothstep(0.5, 0.75, rough) * smoothstep(1200.0, 3000.0, R);
        gl_FragColor = vec4(c * edge, uAlpha);
      }`));
    glow.material.side = THREE.DoubleSide;
    // Plane x runs from the centre to the Sun, plane y the way the galaxy turns.
    glow.matrixAutoUpdate = false;
    glow.matrix.makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)).setPosition(C, 0, 0);
    glow.renderOrder = -1;
    glow.frustumCulled = false;
    scene.add(glow);

    // Far galaxies, as a backdrop.
    const far = [];
    for (let i = 0; i < 1600; i++) {
      const t = rnd() * TAU, u = rnd() * 2 - 1, s = Math.sqrt(1 - u * u), r = 700000;
      far.push([[r * s * Math.cos(t), r * u, r * s * Math.sin(t)], mix(PALE, WARM, rnd()), 0.15 + rnd() ** 4 * 0.7, 900]);
    }
    scene.add(cloud(far, dustMaterial(1.3, 2.2, 1)));

    // ---- stars to fly past in the parts of the galaxy nobody has mapped. One small box of
    // them repeats around the camera; two sizes of box cross over as we zoom.
    const wildCount = Math.round(detail * 0.1), boxPos = new Float32Array(wildCount * 3).map(() => rnd()), boxSize = new Float32Array(wildCount).map(() => rnd() ** 5);
    const drift = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(), m = additive({ uL: { value: 1 }, uCam: { value: new THREE.Vector3() }, uAlpha: { value: 0 }, uTint: { value: new THREE.Color() } }, `
        attribute float size; uniform float uL, uDpr, uAlpha; uniform vec3 uCam, uTint; varying vec4 vColor;
        void main() {
          vec3 p = mod(position * uL - uCam, uL) - uL * 0.5;
          float edge = 1.0 - smoothstep(0.32, 0.5, length(p) / uL), disc = exp(-abs(p.y + uCam.y) / 350.0);
          vec4 mv = vec4(mat3(viewMatrix) * p, 1.0);
          gl_PointSize = (2.4 + size * 11.0) * uDpr;
          vColor = vec4(mix(uTint, vec3(1.0), fract(position.x * 7.0) * 0.8), min(1.0, 0.6 + size) * edge * disc * uAlpha);
          gl_Position = projectionMatrix * mv;
        }`, ROUND);
      g.setAttribute('position', new THREE.BufferAttribute(boxPos, 3));
      g.setAttribute('size', new THREE.BufferAttribute(boxSize, 1));
      const points = new THREE.Points(g, m);
      points.frustumCulled = false;
      scene.add(points);
      return points;
    });

    // ---- real stars. Brightness follows their true magnitude as seen from the camera ----
    const { count, packed } = STAR_DATA;
    const bytes = Uint8Array.from(atob(packed), (ch) => ch.charCodeAt(0)), data = new DataView(bytes.buffer);
    const starPos = new Float32Array(count * 3), starTint = new Float32Array(count * 4);
    const starKelvin = (i) => Astro.colorToKelvin(data.getInt8(i * 14 + 13) / 40);
    for (let i = 0; i < count; i++) {
      starPos.set(Astro.fromEquatorial(...[0, 4, 8].map((o) => data.getFloat32(i * 14 + o, true))), i * 3);
      starTint.set(Astro.starColor(starKelvin(i)), i * 4);
      starTint[i * 4 + 3] = data.getInt8(i * 14 + 12) / 6;
    }
    const magnitudes = `
      float apparent(float absolute, float dist) { return absolute + 5.0 * log(max(dist, 0.0001) / 10.0) / 2.302585; }`;
    const starMaterial = additive({ uLimit: { value: 7 }, uAlpha: { value: 1 } }, `
      attribute vec4 tint; uniform float uDpr, uLimit, uAlpha; varying vec4 vColor; ${magnitudes}
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float over = uLimit - apparent(tint.a, length(mv.xyz));
        gl_PointSize = clamp(1.4 + max(over, 0.0) * 1.05, 1.4, 17.0) * uDpr;
        vColor = vec4(mix(tint.rgb, vec3(1.0), 0.15), clamp(0.30 + over * 0.22, 0.0, 1.0) * uAlpha);
        gl_Position = projectionMatrix * mv;
      }`, ROUND);
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeometry.setAttribute('tint', new THREE.BufferAttribute(starTint, 4));
    const stars = new THREE.Points(starGeometry, starMaterial);
    stars.frustumCulled = false;
    scene.add(stars);

    // ---- stars with planets: orange from afar, their own colour close up ----
    const hostPos = new Float32Array(systems.length * 3), hostTint = new Float32Array(systems.length * 4);
    systems.forEach((s, i) => {
      hostPos.set(s.pos, i * 3);
      hostTint.set(Astro.starColor(s.star.teff), i * 4);
      hostTint[i * 4 + 3] = Math.min(8, s.planets.length);
    });
    const hostMaterial = additive({ uAlpha: { value: 1 } }, `
      attribute vec4 tint; uniform float uDpr, uAlpha, uView, uTime; varying vec4 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = length(mv.xyz), near = 1.0 - smoothstep(4.0, 60.0, d);
        gl_PointSize = (mix(3.8, 7.0, near) + tint.a * 0.35) * uDpr * mix(1.0, 0.7, smoothstep(3000.0, 30000.0, uView));
        float twinkle = 0.85 + 0.15 * sin(uTime * 1.7 + position.x * 3.1 + position.z);
        vColor = vec4(mix(vec3(1.0, 0.42, 0.27), tint.rgb, near * 0.75), (0.75 + 0.25 * near) * twinkle * uAlpha);
        gl_Position = projectionMatrix * mv;
      }`, ROUND);
    const hostGeometry = new THREE.BufferGeometry();
    hostGeometry.setAttribute('position', new THREE.BufferAttribute(hostPos, 3));
    hostGeometry.setAttribute('tint', new THREE.BufferAttribute(hostTint, 4));
    const hosts = new THREE.Points(hostGeometry, hostMaterial);
    hosts.frustumCulled = false;
    scene.add(hosts);

    // ---- nebulae, clusters and black holes ----
    // A nebula is a ball of glowing fog: each pixel adds up the gas along its line of sight.
    function nebula(place, colors) {
      const R = place.size * 0.72, m = additive({
        uR: { value: R }, uSeed: { value: place.l }, uA: { value: new THREE.Color(...colors[0]) },
        uB: { value: new THREE.Color(...colors[1]) }, uC: { value: new THREE.Color(...colors[2]) },
      }, `
        uniform float uR; varying vec3 vRay, vEye;
        void main() {
          vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float d = length(c.xyz), grow = d / sqrt(max(d * d - uR * uR, d * d * 0.08));
          vec3 f = normalize(-c.xyz), side = normalize(cross(vec3(0.0, 1.0, 0.0), f)), up = cross(f, side);
          vec3 p = c.xyz + (side * position.x + up * position.y) * 2.0 * uR * grow;
          mat3 back = transpose(mat3(viewMatrix)); // into the fixed directions of the galaxy
          vRay = back * p; vEye = back * -c.xyz / uR;
          gl_Position = projectionMatrix * vec4(p, 1.0);
        }`, `
        varying vec3 vRay, vEye; uniform float uSeed, uTime; uniform vec3 uA, uB, uC;
        float hash(vec3 p) { p = fract(p * vec3(0.3183099, 0.3678794, 0.2718281) + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 x) {
          vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) { return 0.53 * noise(p) + 0.27 * noise(p * 2.1 + 5.0) + 0.14 * noise(p * 4.3 + 9.0) + 0.07 * noise(p * 8.7); }
        void main() {
          vec3 d = normalize(vRay);
          float b = dot(vEye, d), h = b * b - dot(vEye, vEye) + 1.0;
          if (h <= 0.0) discard;
          h = sqrt(h);
          float t = max(-b - h, 0.0), len = (-b + h - t) / 16.0, through = 1.0;
          t += len * hash(vec3(gl_FragCoord.xy, 1.0));
          vec3 sum = vec3(0.0);
          for (int i = 0; i < 16; i++) {
            vec3 p = vEye + d * t; float r = length(p);
            vec3 q = p * 2.3 + uSeed;
            float n = fbm(q + 0.7 * noise(q * 0.8)), wisp = 1.0 - abs(2.0 * noise(q * 2.7 + 3.0) - 1.0);
            #if SHELL == 1
              float where = exp(-pow((r - 0.68 - (n - 0.5) * 0.35) * 6.5, 2.0)) + 0.16 * smoothstep(0.75, 0.1, r);
              float gas = where * (0.12 + 3.2 * wisp * wisp * wisp * wisp * n);
              vec3 c = mix(uA, uB, smoothstep(0.52, 0.78, r + (n - 0.5) * 0.2)); c = mix(c, uC, smoothstep(0.75, 0.95, wisp) * 0.6);
            #else
              float gas = smoothstep(0.40, 0.72, n + 0.16 - r * 0.32) * (1.0 - smoothstep(0.55, 1.0, r)) * (0.6 + 0.8 * wisp);
              vec3 c = mix(uA, uC, smoothstep(0.35, 0.65, noise(q * 1.3 + 11.0))); c = mix(uB * 1.25 + 0.12, c, smoothstep(0.05, 0.55, r));
              c *= 0.55 + 1.5 * exp(-r * r * 6.0);
            #endif
            sum += c * gas * through * len;
            through *= exp(-len * (gas * 1.1 + 5.0 * smoothstep(0.54, 0.66, noise(q * 1.9 + 21.0)) * gas));
            t += len;
          }
          sum *= SHELL == 1 ? 2.1 : 1.9;
          gl_FragColor = vec4(1.0 - exp(-sum * 1.5), 1.0);
        }`);
      m.defines = { SHELL: place.shape === 'shell' ? 1 : 0 };
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      mesh.position.set(...place.pos);
      mesh.frustumCulled = false;
      return mesh;
    }
    const holes = [];
    for (const place of PLACES) {
      const at = (place.pos = Astro.fromGalactic(place.l, place.b, place.dist)), S = place.size, list = [];
      const colors = (place.colors || []).map(rgb), pick = () => colors[Math.floor(rnd() * colors.length)];
      const put = (dx, dy, dz, color, alpha, size) => list.push([[at[0] + dx, at[1] + dy, at[2] + dz], color, alpha, size]);
      if (place.shape === 'hole') {
        const hole = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
          uniforms: { uTime: shared.uTime, uSize: { value: S * 2.6 }, uAlpha: { value: 1 } },
          transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
          vertexShader: `
            uniform float uSize; varying vec2 vP;
            void main() {
              vP = position.xy * 2.0;
              vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
              mv.xy += position.xy * uSize;
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: `
            varying vec2 vP; uniform float uTime, uAlpha;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float noise(vec2 p) {
              vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
              return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
            }
            float swirl(vec2 p, float r) {
              float a = atan(p.y, p.x) + uTime * 0.5 / (r + 0.15);
              return 0.45 + 0.75 * noise(vec2(cos(a), sin(a)) * 4.0 + r * 22.0) * noise(vec2(r * 60.0, a * 0.3));
            }
            void main() {
              float r = length(vP), shadow = smoothstep(0.19, 0.175, r);
              // Light bent around the hole: a ring, plus the disc in front and behind.
              float ring = exp(-pow((r - 0.205) * 55.0, 2.0)) * 1.3 + exp(-pow((r - 0.26) * 13.0, 2.0)) * 0.55 * swirl(vP, r);
              vec2 q = vec2(vP.x, vP.y * 5.2); float d = length(q);
              float disc = smoothstep(0.22, 0.30, d) * exp(-(d - 0.3) * 3.4) * swirl(q, d) * (1.0 - smoothstep(0.75, 0.98, r));
              float front = vP.y < 0.0 ? 1.0 : 1.0 - shadow;
              float beam = 1.0 + 0.55 * clamp(-vP.x * 2.0, -1.0, 1.0);
              float light = (ring * (1.0 - shadow) + disc * front * 1.5) * beam;
              vec3 c = mix(vec3(1.0, 0.36, 0.13), vec3(1.0, 0.93, 0.80), clamp(light, 0.0, 1.0)) * light;
              float dark = max(shadow, smoothstep(0.32, 0.19, r) * 0.7);
              gl_FragColor = vec4(c, clamp(dark, 0.0, 1.0)) * uAlpha;
            }`,
        }));
        hole.position.set(...at);
        hole.frustumCulled = false;
        hole.renderOrder = 3;
        holes.push(hole);
        scene.add(hole);
        continue;
      }
      if (place.shape === 'galaxy') {
        for (let i = 0; i < 2600; i++) {
          const long = gauss() * S * 0.42, w = gauss() * S * 0.2;
          put(long, gauss() * S * 0.1 + long * 0.3, w + long * 0.4, pick(), 0.35 + rnd() * 0.3, 26);
        }
      } else if (place.shape === 'cloud') {
        scene.add(nebula(place, colors));
        for (let i = 0; i < 160; i++) put(gauss() * S * 0.4, gauss() * S * 0.35, gauss() * S * 0.4, [0.9, 0.95, 1], 0.9, S * (0.008 + rnd() * 0.016));
      } else if (place.shape === 'shell') {
        scene.add(nebula(place, colors));
        put(0, 0, 0, [1, 1, 1], 1, S * 0.05);
      } else { // star clusters
        const n = place.shape === 'globular' ? 2600 : 170, tight = place.shape === 'globular' ? 2.2 : 1;
        for (let i = 0; i < n; i++) {
          const t = rnd() * TAU, u = rnd() * 2 - 1, s = Math.sqrt(1 - u * u), r = S * Math.pow(rnd(), tight);
          put(r * s * Math.cos(t), r * u, r * s * Math.sin(t), pick(), 0.5 + rnd() * 0.5, S * (0.006 + rnd() * rnd() * (n > 1000 ? 0.012 : 0.05)));
        }
        if (n < 1000) for (let i = 0; i < 30; i++) put(gauss() * S * 0.4, gauss() * S * 0.3, gauss() * S * 0.4, [0.35, 0.5, 1], 0.05, S * 0.7);
      }
      scene.add(cloud(list, dustMaterial(0.8, place.shape === 'galaxy' ? 6 : 420, S * 0.02)));
    }

    // ---- "we are here", and a measured ring around the galaxy ----
    const ring = [];
    for (let i = 0; i < 720; i++) {
      const a = (i / 720) * TAU, tick = i % 60 === 0 ? 700 : i % 12 === 0 ? 300 : 0;
      for (let k = 0; k <= tick; k += 100) ring.push([polar(17200 + k, a, 0), rgb('#7fa6ff'), 0.32, 40]);
    }
    const compass = cloud(ring, dustMaterial(1.2, 2.2, 1));
    scene.add(compass);

    // Names written along the arms: [text, angle from the Sun, radius at that angle].
    const armAt = (k, angle) => polar(ARM0 * Math.exp(-GAP * k - angle * TAN), angle, 0);
    const arms = [
      ['Perseus Arm', armAt(0, 1.15)], ['Sagittarius-Carina Arm', armAt(1, -1.2)],
      ['Scutum-Centaurus Arm', armAt(2, -2.1)], ['Outer Arm', armAt(-1, 0.75)], ['Norma Arm', armAt(3, -2.3)],
      ['Central bar', polar(3300, BAR + Math.PI, 0)],
    ].map(([name, pos]) => ({ name, pos }));

    const namedStars = STAR_DATA.names.map(([i, name, type, mag, lum]) => ({
      name, type, mag, lum, kelvin: starKelvin(i), abs: starTint[i * 4 + 3], pos: Array.from(starPos.subarray(i * 3, i * 3 + 3)),
    }));

    const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

    // view: camera distance from its target; slope: how far above the disc we look from.
    function update(view, slope, px, dpr, time, eye, target) {
      const octave = Math.log2(Math.max(1, view)), k = Math.floor(octave), R = Math.hypot(target[0] - C, target[2]);
      const wild = smooth(40, 110, view) * (1 - smooth(1500, 5000, view)) * smooth(500, 1100, Math.hypot(...target)) * (1 - 0.75 * smooth(13000, 19000, R));
      drift.forEach((d, i) => {
        const u = d.material.uniforms, L = 3.2 * 2 ** (k + i);
        d.visible = wild > 0.01;
        u.uL.value = L;
        u.uCam.value.copy(eye);
        u.uAlpha.value = wild * Math.sqrt(i ? octave - k : 1 - (octave - k));
        u.uTint.value.setRGB(...mix(WARM, BLUE, smooth(2500, 6500, R)));
      });
      shared.uPx.value = px * 1.0;
      shared.uDpr.value = dpr;
      shared.uView.value = view;
      shared.uTime.value = time;
      glow.material.uniforms.uAlpha.value = smooth(3500, 15000, view) * smooth(0.02, 0.4, Math.abs(slope));
      glow.visible = glow.material.uniforms.uAlpha.value > 0.003;
      galaxy.material.uniforms.uAlpha.value = 0.4 + 0.6 * smooth(1500, 9000, view);
      compass.material.uniforms.uAlpha.value = smooth(14000, 26000, view);
      compass.visible = view > 14000;
      starMaterial.uniforms.uLimit.value = 6.6 + 5 * Math.log10(Math.max(1, Math.min(view, 260) / 12));
      starMaterial.uniforms.uAlpha.value = Math.min(1, 260 / view) ** 0.8;
      hostMaterial.uniforms.uAlpha.value = 1 - 0.98 * smooth(2500, 24000, view);
      for (const h of holes) h.material.uniforms.uAlpha.value = 1;
    }
    function setDetail(part) { galaxy.geometry.setDrawRange(0, Math.floor(milky.length * part)); }

    return { scene, update, setDetail, arms, namedStars, count: milky.length };
  }

  root.MilkyWay = { create, polar, regionOf };
})(this);
