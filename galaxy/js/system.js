// One star with its planets, drawn close up. Sizes and orbits are squeezed to fit
// the screen (see Astro.orbitScale), but order, shape and rhythm are real.
(function (root) {
  const TAU = Math.PI * 2;
  const NOISE = `
    float hash(vec3 p) { p = fract(p * vec3(0.3183099, 0.3678794, 0.2718281) + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x) {
      vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.02 + 3.7; a *= 0.5; } return s; }`;

  // Nobody has seen these worlds up close, so their looks are an educated guess
  // from size and temperature. The planet's name picks the exact shades.
  const LOOKS = {
    lava: [['#1a0f0e', '#4a2018', '#ff6a1f'], ['#150d12', '#3a1a22', '#ff8a3a']],
    desert: [['#5a3a26', '#b98452', '#ecc78f'], ['#54423a', '#a3806a', '#dcc0a4'], ['#6a3524', '#c07048', '#f0b487']],
    temperate: [['#0f3a66', '#5d7a4a', '#f2f6fa'], ['#134a5c', '#8a7350', '#eef4f4'], ['#1c3560', '#6f6a55', '#f4f1ea']],
    ice: [['#6f8fae', '#bcd6e8', '#ffffff'], ['#7a86a8', '#c4cbe4', '#ffffff']],
    super: [['#3d6f86', '#7fb3bd', '#cfeaea'], ['#5a5f8e', '#9aa3cc', '#dfe3f5'], ['#6f6257', '#b7a48f', '#e8dccb']],
    neptune: [['#2b55b4', '#5c93e6', '#bcd9ff'], ['#2f8a9c', '#74c8cf', '#d2f4f0'], ['#5a50a8', '#9d92dd', '#dcd6ff']],
    giant: [['#8a6246', '#cfa77c', '#f3e2c6'], ['#6f6a86', '#b3aac4', '#ebe4f0'], ['#8f5a4a', '#d79d7c', '#f7dcc0']],
    hotgiant: [['#2a1a3e', '#8a3b4e', '#ff9a5c'], ['#14224f', '#3b56a8', '#9fc0ff'], ['#3a1a16', '#a34a2a', '#ffb870']],
  };
  const KNOWN_LOOKS = { 'HD 189733': { type: 3, a: '#0d1f5c', b: '#2a5fc4', c: '#a9d2ff', bands: 8, turb: 1.5, seed: 3, air: '#7fb4ff' } };
  function lookOf(p) {
    for (const name in KNOWN_LOOKS) if (p.name.startsWith(name)) return KNOWN_LOOKS[name];
    let h = 7;
    for (const ch of p.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const [a, b, c] = LOOKS[p.kind][h % LOOKS[p.kind].length], seed = (h % 1000) / 7;
    const base = { a, b, c, seed };
    switch (p.kind) {
      case 'lava': return { ...base, type: 2, air: '#ff7a3c' };
      case 'desert': return { ...base, type: 0, air: '#ffc79a', craters: h % 2 };
      case 'temperate': return { ...base, type: 1, air: '#8fc4ff' };
      case 'ice': return { ...base, type: 0, air: '#bfe0ff' };
      case 'super': return { ...base, type: 3, bands: 5, turb: 1.1, air: b };
      case 'neptune': return { ...base, type: 3, bands: 6, turb: 0.5, air: b };
      case 'hotgiant': return { ...base, type: 3, bands: 9, turb: 1.3, air: c };
      default: return { ...base, type: 3, bands: 13, turb: 0.6, air: c };
    }
  }

  function create(THREE, sys, { earthMap }) {
    const scene = new THREE.Scene(), trash = [], bodies = [];
    const keep = (x) => { trash.push(x); return x; };
    const color = (hex) => new THREE.Color(hex);
    const time = { value: 0 }, width = { value: 1 }, ambient = { value: 0.3 }, zoneFade = { value: 1 };
    const kelvin = new THREE.Color(...Astro.starColor(sys.star.teff));
    const sphere = keep(new THREE.SphereGeometry(1, 64, 40));
    const amax = sys.planets.length ? Math.max(...sys.planets.filter((p) => !p.dwarf).map((p) => p.a)) : 1;
    const toScreen = Astro.orbitScale(amax);
    const R0 = Astro.starSize(sys.star.radius) * (sys.star.two ? 0.72 : 1);

    // ---- the star, or two ----
    const starMaterial = (tint) => keep(new THREE.ShaderMaterial({
      uniforms: { uTime: time, uColor: { value: tint } },
      vertexShader: 'varying vec3 vP, vN, vV; void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `varying vec3 vP, vN, vV; uniform float uTime; uniform vec3 uColor; ${NOISE}
        void main() {
          float boil = fbm(vP * 5.0 + vec3(0.0, uTime * 0.06, uTime * 0.04)), spots = fbm(vP * 2.2 - uTime * 0.015);
          float edge = pow(max(dot(vN, vV), 0.0), 0.45);
          vec3 c = mix(uColor * uColor * 0.75, mix(uColor, vec3(1.0), 0.55), smoothstep(0.25, 0.75, boil) * 0.75 + 0.25);
          c *= mix(0.65, 1.0, smoothstep(0.28, 0.42, spots)) * (0.45 + 0.75 * edge);
          gl_FragColor = vec4(c * 1.15, 1.0);
        }`,
    }));
    const glowMaterial = (tint, strength) => keep(new THREE.ShaderMaterial({
      uniforms: { uTime: time, uColor: { value: tint }, uS: { value: strength } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float uTime; varying vec2 vP; varying float vNear; void main() { vP = position.xy * 2.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); vNear = mix(0.12, 1.0, smoothstep(0.15, 1.1, length(mv.xyz) / length(modelMatrix[0].xyz))); mv.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `varying vec2 vP; varying float vNear; uniform float uTime, uS; uniform vec3 uColor; ${NOISE}
        void main() {
          float r = length(vP); if (r > 1.0) discard;
          float a = atan(vP.y, vP.x), rays = fbm(vec3(cos(a) * 2.5, sin(a) * 2.5, uTime * 0.05));
          float g = 0.055 / (r * r + 0.02) * (0.65 + 0.7 * rays) * pow(1.0 - r, 2.0);
          gl_FragColor = vec4(mix(uColor, vec3(1.0), clamp(g * 0.25, 0.0, 0.7)) * g * uS * vNear, 1.0);
        }`,
    }));
    const quad = keep(new THREE.PlaneGeometry(1, 1));
    const suns = (sys.star.two ? [1, 0.62] : [1]).map((k, i) => {
      const tint = i ? new THREE.Color(...Astro.starColor(Math.max(3000, sys.star.teff * 0.72))) : kelvin;
      const mesh = new THREE.Mesh(sphere, starMaterial(tint)), halo = new THREE.Mesh(quad, glowMaterial(tint, i ? 0.7 : 1));
      mesh.scale.setScalar(R0 * k);
      halo.scale.setScalar(R0 * k * 13);
      halo.frustumCulled = false;
      scene.add(mesh, halo);
      return { mesh, halo, k };
    });
    const clearance = sys.star.two ? R0 * 2.9 : R0;

    // ---- planets ----
    const planetMaterial = (look) => keep(new THREE.ShaderMaterial({
      uniforms: {
        uTime: time, uA: { value: color(look.a) }, uB: { value: color(look.b) }, uC: { value: color(look.c) },
        uAir: { value: look.air ? color(look.air) : color('#000000') }, uMap: { value: look.type === 4 ? earthMap : null },
        uSun: { value: kelvin.clone().lerp(new THREE.Color(1, 1, 1), 0.6) }, uSeed: { value: look.seed || 0 },
        uBands: { value: look.bands || 0 }, uTurb: { value: look.turb || 0 }, uSpot: { value: look.spot || 0 },
        uCaps: { value: look.caps || 2 }, uCraters: { value: look.craters || 0 }, uRing: { value: new THREE.Vector4(0, 0, 0, 0) }, uAmb: ambient,
      },
      defines: { TYPE: look.type },
      vertexShader: `varying vec3 vP, vN, vW, vC; varying vec2 vUv;
        void main() {
          vP = position; vUv = uv;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz; vC = modelMatrix[3].xyz; vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `varying vec3 vP, vN, vW, vC; varying vec2 vUv;
        uniform vec3 uA, uB, uC, uAir, uSun; uniform float uAmb, uTime, uSeed, uBands, uTurb, uSpot, uCaps, uCraters; uniform vec4 uRing;
        uniform sampler2D uMap; ${NOISE}
        void main() {
          vec3 q = vP + uSeed * vec3(1.0, 0.37, 0.71), c, glow = vec3(0.0);
          vec3 L = normalize(-vC), V = normalize(cameraPosition - vW), N = normalize(vN);
          float shine = 0.0;
          #if TYPE == 0
            float h = fbm(q * 2.4), f = fbm(q * 9.0);
            c = mix(uA, uB, smoothstep(0.32, 0.62, h)); c = mix(c, uC, smoothstep(0.52, 0.78, f) * 0.55);
            c *= 1.0 - uCraters * 0.35 * smoothstep(0.62, 0.72, noise(q * 11.0));
            c = mix(c, vec3(0.95, 0.96, 1.0), smoothstep(uCaps - 0.03, uCaps + 0.02, abs(vP.y) + (f - 0.5) * 0.08));
          #elif TYPE == 1
            float h = fbm(q * 1.9), land = smoothstep(0.50, 0.53, h), f = fbm(q * 7.0);
            c = mix(uA * (0.7 + 0.6 * h), mix(uB, uB * 1.5, f), land);
            c = mix(c, uC, smoothstep(0.78, 0.86, abs(vP.y) + (f - 0.5) * 0.2));
            float cloud = smoothstep(0.50, 0.72, fbm(q * 3.0 + vec3(uTime * 0.01, 0.0, 4.0) + 0.8 * fbm(q * 5.0)));
            c = mix(c, vec3(1.0), cloud * 0.85); shine = (1.0 - land) * (1.0 - cloud);
          #elif TYPE == 2
            float h = fbm(q * 3.0 + 0.6 * fbm(q * 4.0)), crack = 1.0 - smoothstep(0.0, 0.09, abs(h - 0.47));
            c = mix(uA, uB, fbm(q * 8.0));
            glow = uC * (crack * crack * 1.5 + smoothstep(0.58, 0.72, h) * 0.9) * (0.85 + 0.15 * sin(uTime * 0.7 + h * 30.0));
          #elif TYPE == 3
            float w = fbm(vec3(q.x * 2.0 + uTime * 0.01, q.y * 5.0, q.z * 2.0)) - 0.5;
            float y = vP.y + w * 0.16 * uTurb;
            float b = 0.5 + 0.5 * sin(y * uBands * 1.7 + uSeed), d = noise(vec3(uSeed, y * uBands * 1.3, 1.0));
            c = mix(uA, uB, smoothstep(0.1, 0.8, b * 0.6 + d * 0.5)); c = mix(c, uC, smoothstep(0.55, 0.95, d + w * 0.5) * 0.8);
            vec2 s = vec2(atan(vP.z, vP.x) - 1.2, (vP.y + 0.36) * 2.1);
            c = mix(c, vec3(0.72, 0.27, 0.16), uSpot * smoothstep(0.30, 0.20, length(s + w * 0.1)) * 0.9);
          #else
            c = pow(texture2D(uMap, vUv).rgb, vec3(0.92)) * 1.25;
            float cloud = smoothstep(0.52, 0.76, fbm(q * 2.6 + vec3(uTime * 0.008, 0.0, 9.0) + 0.9 * fbm(q * 5.0)));
            shine = step(c.r * 1.25, c.b) * (1.0 - cloud);
            c = mix(c, vec3(1.0), cloud * 0.8);
          #endif
          float day = dot(N, L), lit = smoothstep(-0.06, 0.35, day) * (0.35 + 0.65 * max(day, 0.0)) + uAmb;
          if (uRing.w > 0.0) { // shadow of the rings on the planet
            float t = dot(vC - vW, uRing.xyz) / dot(L, uRing.xyz); vec3 hit = vW + L * t - vC;
            float r = length(hit) / uRing.w;
            if (t > 0.0) lit *= 1.0 - 0.6 * smoothstep(1.2, 1.3, r) * (1.0 - smoothstep(2.2, 2.3, r));
          }
          vec3 H = normalize(L + V);
          c = c * lit * uSun * 1.25 + shine * pow(max(dot(N, H), 0.0), 60.0) * 0.55 * uSun;
          float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6);
          c += uAir * rim * smoothstep(-0.25, 0.5, day) * 0.75 + glow * (1.15 - 0.4 * clamp(day, 0.0, 1.0));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));

    function ringMaterial(style) {
      return keep(new THREE.ShaderMaterial({
        uniforms: { uSize: { value: 1 } }, transparent: true, side: THREE.DoubleSide, depthWrite: false,
        defines: { SATURN: style === 'saturn' ? 1 : 0 },
        vertexShader: 'varying float vR; varying vec3 vW, vC; void main() { vR = length(position.xy); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = modelMatrix[3].xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `varying float vR; varying vec3 vW, vC; uniform float uSize; ${NOISE}
          void main() {
            float a, n = noise(vec3(vR * 60.0, 1.0, 2.0)) * 0.6 + noise(vec3(vR * 190.0, 4.0, 2.0)) * 0.4;
            vec3 c = mix(vec3(0.62, 0.52, 0.40), vec3(0.96, 0.89, 0.76), n);
            #if SATURN == 1
              a = smoothstep(1.24, 1.5, vR) * (1.0 - smoothstep(2.2, 2.27, vR)) * (0.35 + 0.65 * n);
              a *= 1.0 - 0.92 * smoothstep(1.93, 1.95, vR) * (1.0 - smoothstep(2.01, 2.03, vR));
            #else
              a = 0.55 * (exp(-pow((vR - 2.0) * 60.0, 2.0)) + 0.4 * exp(-pow((vR - 1.8) * 90.0, 2.0)) + 0.3 * exp(-pow((vR - 1.65) * 90.0, 2.0)));
              c = vec3(0.75, 0.85, 0.9);
            #endif
            vec3 L = normalize(-vC), d = vW - vC; float along = dot(d, L);
            float off = length(d - L * along) / uSize;
            float shade = along < 0.0 ? smoothstep(0.93, 1.03, off) : 1.0;
            gl_FragColor = vec4(c * (0.1 + 0.95 * shade), a);
          }`,
      }));
    }

    // Orbits: a thin band whose light trails behind the planet, like a comet.
    function orbitLine(at, tint, strength) {
      const n = 256, pos = [], side = [], angle = [], index = [], P = new THREE.Vector3(), Q = new THREE.Vector3();
      for (let i = 0; i <= n; i++) {
        const E = (i / n) * TAU;
        at(E, P); at(E + 0.001, Q);
        const way = Q.sub(P).normalize();
        for (const s of [-1, 1]) { pos.push(P.x, P.y, P.z); side.push(way.x * s, way.y * s, way.z * s); angle.push(E, s); }
        if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('side', new THREE.Float32BufferAttribute(side, 3));
      g.setAttribute('angle', new THREE.Float32BufferAttribute(angle, 2));
      g.setIndex(index);
      const m = keep(new THREE.ShaderMaterial({
        uniforms: { uNow: { value: 0 }, uW: width, uColor: { value: color(tint) }, uS: { value: strength }, uPing: { value: 0 } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec3 side; attribute vec2 angle; varying vec2 vA; uniform float uW;
          void main() { vA = angle; vec4 c = modelViewMatrix * vec4(position, 1.0);
            vec3 across = normalize(cross(mat3(modelViewMatrix) * side, c.xyz)); // always faces the camera
            gl_Position = projectionMatrix * vec4(c.xyz + across * uW * -c.z, 1.0); }`,
        fragmentShader: `varying vec2 vA; uniform float uNow, uS, uPing; uniform vec3 uColor;
          void main() {
            float behind = mod(uNow - vA.x, ${TAU.toFixed(6)}) / ${TAU.toFixed(6)};
            float line = exp(-vA.y * vA.y * 26.0), haze = exp(-vA.y * vA.y * 3.5) - 0.03;
            float tail = pow(1.0 - behind, 3.5);
            float a = line * (0.20 + 0.95 * tail + uPing) + haze * (tail * tail * 0.40 + uPing * 0.5);
            gl_FragColor = vec4(mix(uColor, vec3(1.0), line * tail * 0.6), a * uS);
          }`,
      }));
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return m;
    }

    const shortest = Math.min(...sys.planets.map((p) => p.period));
    sys.planets.forEach((p, i) => {
      const a = toScreen(p.a), size = Astro.planetSize(p.radius);
      const e = Math.max(0, Math.min(p.e, 1 - (clearance + size + 2) / a)), b = a * Math.sqrt(1 - e * e);
      const tilt = ((p.tilt || 0) * Math.PI) / 180, node = i * 2.4, turn = i * 1.7;
      const place = (E, out) => {
        const x = a * (Math.cos(E) - e), z = -b * Math.sin(E); // anticlockwise seen from the north
        const x2 = x * Math.cos(turn) - z * Math.sin(turn), z2 = x * Math.sin(turn) + z * Math.cos(turn);
        const y = z2 * Math.sin(tilt), z3 = z2 * Math.cos(tilt);
        return out.set(x2 * Math.cos(node) - z3 * Math.sin(node), y, x2 * Math.sin(node) + z3 * Math.cos(node));
      };
      const look = p.look || lookOf(p);
      const group = new THREE.Group(), tipped = new THREE.Group(), ball = new THREE.Mesh(sphere, planetMaterial(look));
      ball.scale.setScalar(size);
      tipped.rotation.z = -({ Uranus: 97.8, Saturn: 26.7, Earth: 23.4, Mars: 25.2, Neptune: 28.3, Jupiter: 3.1 }[p.name] ?? 8) * Math.PI / 180;
      tipped.add(ball);
      group.add(tipped);
      if (p.rings) {
        const m = ringMaterial(p.rings), ring = new THREE.Mesh(keep(new THREE.RingGeometry(1.2, 2.3, 160, 1)), m);
        m.uniforms.uSize.value = size;
        ring.scale.setScalar(size);
        ring.rotation.x = Math.PI / 2;
        tipped.add(ring);
        if (p.rings === 'saturn') {
          const up = new THREE.Vector3(0, 1, 0).applyEuler(tipped.rotation);
          ball.material.uniforms.uRing.value.set(up.x, up.y, up.z, size);
        }
      }
      const moons = (p.moons || []).map(([name, radius, tint], k) => {
        const mesh = new THREE.Mesh(sphere, planetMaterial({ type: 0, a: tint, b: tint, c: '#ffffff', craters: 1, seed: k * 3 + 1 }));
        mesh.scale.setScalar(Math.max(0.08, 0.3 * radius * (size > 1.5 ? 0.55 : 1)));
        group.add(mesh);
        return { name, mesh, r: size * (p.rings ? 2.9 : 1.9 + k * 0.62), speed: 0.35 / (1 + k * 0.7), phase: k * 2 + 1 };
      });
      scene.add(group);
      const tint = p.habitable && !p.look ? '#7dffb0' : p.look ? look.air || look.b : '#86b4ff';
      const orbit = orbitLine(place, tint, 1);
      // Squeezed too: the fastest planet laps in 14 seconds, the others keep their order.
      const speed = (TAU / 14) * Math.pow(shortest / p.period, 0.55);
      bodies.push({ planet: p, group, ball, size, a, e, place, orbit, moons, speed, M: (i * 2.399) % TAU, laps: 0, ping: 0, shown: 1, spin: 0.12 * Math.sign(p.spin || 1) });
    });

    // ---- habitable zone ----
    const zone = Astro.habitableZone(sys.star.lum).map(toScreen);
    if (sys.planets.length && zone[0] < Astro.OUTER * 1.6) {
      const g = keep(new THREE.RingGeometry(Math.max(zone[0], clearance + 1), Math.min(zone[1], Astro.OUTER * 2), 160, 1));
      const ring = new THREE.Mesh(g, keep(new THREE.ShaderMaterial({
        uniforms: { uR: { value: new THREE.Vector2(...zone) }, uF: zoneFade }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vP; uniform vec2 uR; uniform float uF;
          void main() { float t = clamp((length(vP) - uR.x) / (uR.y - uR.x), 0.0, 1.0);
            float edge = exp(-pow(min(t, 1.0 - t) * 22.0, 2.0)); gl_FragColor = vec4(0.25, 1.0, 0.55, (0.07 + 0.16 * edge) * uF); }`,
      })));
      ring.rotation.x = Math.PI / 2;
      ring.renderOrder = -2;
      scene.add(ring);
    }

    // ---- asteroid belts of the Solar System, and a measured outer ring ----
    function dots(n, make, px, opacity, tint) {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) pos.set(make(i), i * 3);
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const points = new THREE.Points(g, keep(new THREE.PointsMaterial({ size: px, sizeAttenuation: false, color: tint, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending })));
      scene.add(points);
      return points;
    }
    const belts = [];
    if (sys.solar) {
      for (const [n, near, far, thick, tint, op] of [[2600, 2.1, 3.3, 0.8, '#c9b8a0', 0.7], [3200, 36, 50, 3.2, '#8fb0e8', 0.45]]) {
        belts.push(dots(n, () => {
          const r = toScreen(near + (far - near) * (Math.random() + Math.random()) / 2), t = Math.random() * TAU;
          return [r * Math.cos(t), (Math.random() - 0.5) * thick, r * Math.sin(t)];
        }, 1.5, op, tint));
      }
    }
    const rim = Astro.OUTER * (sys.solar ? 1.42 : 1.16);
    const dial = dots(1080, (i) => {
      const a = (i % 720) / 720 * TAU, r = i < 720 ? rim : rim + 1.2 + (i % 4) * 1.2 * (i % 5 ? 0.5 : 1);
      const t = i < 720 ? a : Math.floor((i - 720) / 5) / 72 * TAU;
      return [r * Math.cos(t), 0, r * Math.sin(t)];
    }, 1.4, 0.4, '#7fa6ff');

    // ---- every frame. Returns the planets that have just finished a lap ----
    function update(t, dt, camera, px, dpr, world) {
      time.value = t;
      width.value = Math.max(2.4, 3.4 * dpr) / px; // half the band, in pixels
      dial.rotation.y = t * 0.01;
      belts.forEach((b, i) => { b.rotation.y = t * (i ? 0.002 : 0.012); });
      if (suns.length > 1) {
        suns.forEach(({ mesh, halo }, i) => {
          const a = t * 0.5 + i * Math.PI, r = R0 * (i ? 1.55 : 0.75);
          mesh.position.set(r * Math.cos(a), 0, r * Math.sin(a));
          halo.position.copy(mesh.position);
        });
      }
      const rang = [], k = 1 - Math.exp(-dt * 2.2);
      ambient.value += ((world < 0 ? 0.3 : 0.035) - ambient.value) * k;
      zoneFade.value += ((world < 0 ? 1 : 0.3) - zoneFade.value) * k;
      for (const o of bodies) {
        o.M += o.speed * dt;
        if (o.M >= TAU) { o.M -= TAU; o.laps++; o.ping = 1; rang.push(o); }
        let E = o.M;
        for (let k = 0; k < 5; k++) E -= (E - o.e * Math.sin(E) - o.M) / (1 - o.e * Math.cos(E));
        o.place(E, o.group.position);
        // In the overview small planets grow enough to be seen; beside one planet the
        // others shrink, so that they look as far away as they are.
        const seen = (4.5 * o.group.position.distanceTo(camera.position)) / px / o.size;
        const size = world < 0 ? Math.max(1, Math.min(seen, 4)) : bodies.indexOf(o) === world ? 1 : 0.3;
        o.shown += (size - o.shown) * k;
        o.group.scale.setScalar(o.shown);
        o.orbit.uniforms.uNow.value = E;
        o.ping *= Math.exp(-dt * 1.6);
        o.orbit.uniforms.uPing.value = o.ping * 0.8;
        o.ball.rotation.y += o.spin * dt;
        for (const m of o.moons) {
          const a = m.phase + t * m.speed;
          m.mesh.position.set(m.r * Math.cos(a), m.r * 0.12 * Math.sin(a), -m.r * Math.sin(a));
        }
      }
      return rang;
    }
    function dispose() { for (const x of trash) x.dispose(); }

    return { sys, scene, bodies, suns, update, dispose, radius: sys.solar ? 112 : Astro.OUTER, starRadius: clearance };
  }

  root.SystemView = { create, lookOf };
})(this);
