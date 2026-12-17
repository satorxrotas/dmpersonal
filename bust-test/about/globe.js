// ABOUT: a slowly turning 3D globe — country borders and coastlines as glowing dots (no fills),
// with yellow stars on Los Angeles and Paris. Starts the first time About opens; only draws while it's open.
import * as THREE from 'three';

const box = document.getElementById('about'), host = document.querySelector('.ed-globe');
if (box && host) {
  let started = false;
  const start = () => {
    if (started) return; started = true;
    const s = document.createElement('script');
    s.src = new URL('globe-dots.js', import.meta.url).href; s.onload = build; document.head.appendChild(s);
  };
  new MutationObserver(() => { if (box.classList.contains('open')) start(); }).observe(box, { attributes: true, attributeFilter: ['class'] });
  if (box.classList.contains('open')) start();

  function build() {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 20);
    cam.position.set(0, 0, 4.25);
    const globe = new THREE.Group(); globe.rotation.x = .2;   // tipped towards us a little: LA and Paris (both north) stay in view
    scene.add(globe);

    const ll = (lon, lat, r = 1) => { const R = Math.PI / 180;
      return new THREE.Vector3(r * Math.cos(lat * R) * Math.cos(lon * R), r * Math.sin(lat * R), -r * Math.cos(lat * R) * Math.sin(lon * R)); };

    // shared shader: front dots bright, the far side a faint ghost, soft round glow
    const mat = (size, color, tex) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uSize: { value: size }, uDpr: { value: 1 }, uColor: { value: new THREE.Color(color) }, uTex: { value: tex || null }, uPulse: { value: 1 } },
      vertexShader: `
        uniform float uSize, uDpr, uPulse; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * position);
          float front = smoothstep(-0.2, 0.35, n.z);
          vA = mix(${tex ? '0.0' : '0.16'}, 1.0, front);
          gl_PointSize = uSize * uDpr * mix(0.7, 1.0, front) * uPulse;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: tex ? `
        uniform sampler2D uTex; varying float vA;
        void main() { vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(t.rgb, t.a * vA); }`
      : `
        uniform vec3 uColor; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.17, 0.02, d), halo = smoothstep(0.5, 0.0, d);
          float a = min(1.0, (core * 1.1 + halo * halo * 0.6) * vA);
          gl_FragColor = vec4(uColor * (0.75 + core * 0.5), a);
        }`
    });

    // border / coastline dots
    const D = window.DM_GLOBE_DOTS, pos = new Float32Array(D.length / 2 * 3);
    for (let i = 0, j = 0; i < D.length; i += 2, j += 3) { const v = ll(D[i] / 10, D[i + 1] / 10); pos[j] = v.x; pos[j + 1] = v.y; pos[j + 2] = v.z; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dotMat = mat(4.6, 0xfff6ea);
    globe.add(new THREE.Points(g, dotMat));

    // location pins (yellow, glowing): the tip sits on the city. The sprite's tip is its centre, the pin rises above it.
    const PLACES = [
      { name: 'LOS ANGELES, USA', role: 'BASED', lat: 34.0522, lon: -118.2437 },
      { name: 'PARIS, FRANCE',    role: 'RAISED', lat: 48.8566, lon: 2.3522 },
      { name: 'LOMÉ, TOGO',       role: 'BORN',  lat: 6.1375,  lon: 1.2125 },
    ];
    const fmt = (v, p, n) => Math.abs(v).toFixed(4) + '° ' + (v >= 0 ? p : n);
    PLACES.forEach(P => { P.v = ll(P.lon, P.lat, 1.008); P.coords = fmt(P.lat, 'N', 'S') + ', ' + fmt(P.lon, 'E', 'W'); });
    const pc = document.createElement('canvas'); pc.width = pc.height = 128;
    const c = pc.getContext('2d');
    const glow = c.createRadialGradient(64, 40, 0, 64, 40, 40); glow.addColorStop(0, 'rgba(255,210,63,.45)'); glow.addColorStop(1, 'rgba(255,210,63,0)');
    c.fillStyle = glow; c.fillRect(0, 0, 128, 70);
    c.shadowColor = 'rgba(255,190,30,.9)'; c.shadowBlur = 8;
    c.beginPath(); c.moveTo(64, 63);                       // tip, at the sprite's centre
    c.bezierCurveTo(56, 52, 46, 42, 46, 31); c.arc(64, 31, 18, Math.PI, 0); c.bezierCurveTo(82, 42, 72, 52, 64, 63);
    c.fillStyle = '#ffd23f'; c.fill(); c.shadowBlur = 0;
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(64, 31, 7, 0, Math.PI * 2); c.fill();   // the hole
    const tex = new THREE.CanvasTexture(pc); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
    const sp = new Float32Array(PLACES.flatMap(P => P.v.toArray()));
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const starMat = mat(34, 0xffd23f, tex); starMat.blending = THREE.NormalBlending;
    globe.add(new THREE.Points(sg, starMat));

    // HUD callout on a pin: city + coordinates (hover with a mouse, tap on touch screens)
    const hud = document.createElement('div'); hud.className = 'globe-hud'; hud.setAttribute('aria-hidden', 'true');
    hud.innerHTML = '<div class="hb"><i></i><i></i><i></i><i></i></div><svg><line/></svg><div class="ht"><span class="n"></span><span class="d"></span></div>';
    document.body.appendChild(hud);
    const hb = hud.querySelector('.hb'), ln = hud.querySelector('line'), ht = hud.querySelector('.ht');
    const M = { x: -1e4, y: -1e4 }; let tapUntil = 0, hot = null, hotT = 0;
    addEventListener('pointermove', e => { if (e.pointerType !== 'touch') { M.x = e.clientX; M.y = e.clientY; } }, { passive: true });
    box.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { M.x = e.clientX; M.y = e.clientY; tapUntil = performance.now() + 2600; } }, { passive: true });
    const wp = new THREE.Vector3(), nv = new THREE.Vector3();
    const ro = document.createElement('div'); ro.className = 'globe-coord'; host.appendChild(ro);
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), sph = new THREE.Sphere(new THREE.Vector3(), 1), hit = new THREE.Vector3(), inv = new THREE.Matrix4();
    const pointAt = (rect) => {   // the lat / lon under the pointer, or null off the globe
      if (M.x < rect.left || M.x > rect.right || M.y < rect.top || M.y > rect.bottom) return null;
      ndc.set((M.x - rect.left) / rect.width * 2 - 1, -((M.y - rect.top) / rect.height * 2 - 1));
      ray.setFromCamera(ndc, cam);
      if (!ray.ray.intersectSphere(sph, hit)) return null;
      hit.applyMatrix4(inv.copy(globe.matrixWorld).invert());
      const R = 180 / Math.PI;
      return { lat: Math.asin(Math.max(-1, Math.min(1, hit.y))) * R, lon: Math.atan2(-hit.z, hit.x) * R };
    };
    const pinScreen = (P, rect) => {   // where the pin's head is on screen, and whether it faces us
      wp.copy(P.v).applyMatrix4(globe.matrixWorld);
      nv.copy(wp).normalize(); const facing = nv.dot(new THREE.Vector3().copy(cam.position).normalize());
      wp.project(cam);
      const x = rect.left + (wp.x + 1) / 2 * rect.width, y = rect.top + (1 - wp.y) / 2 * rect.height;
      const s = starMat.uniforms.uSize.value * Math.min(1, .7 + .3 * Math.max(0, facing));   // css px of the sprite
      return { x, y: y - s * .26, r: s * .2 + 6, facing };
    };
    const hudFrame = (now) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const touchOff = M.x > -1e3 && tapUntil && now > tapUntil;
      let pick = null, best = 1e9;
      if (!touchOff) PLACES.forEach(P => { const q = pinScreen(P, rect); if (q.facing < .25) return;
        const d = Math.hypot(M.x - q.x, M.y - q.y); if (d < q.r && d < best) { best = d; pick = { P, q }; } });
      const at = touchOff ? null : pick ? { lat: pick.P.lat, lon: pick.P.lon } : pointAt(rect);
      if (at) { ro.textContent = fmt(at.lat, 'N', 'S') + ', ' + fmt(at.lon, 'E', 'W'); ro.classList.add('on'); } else ro.classList.remove('on');
      if (!pick) { if (hot) { hot = null; hud.classList.remove('on'); } return; }
      if (!hot || hot !== pick.P) { hot = pick.P; hotT = now; ht.querySelector('.n').textContent = hot.name; ht.querySelector('.d').textContent = hot.role; }
      hud.classList.add('on');
      const e = 1 - Math.pow(1 - Math.min(1, (now - hotT) / 160), 3), q = pick.q, half = q.r + 2 + (1 - e) * 10;
      Object.assign(hb.style, { left: (q.x - half) + 'px', top: (q.y - half) + 'px', width: half * 2 + 'px', height: half * 2 + 'px' });
      const right = q.x < innerWidth - 230, ax = right ? q.x + half : q.x - half, ay = q.y, L = 26 * e;   // leader straight out to the side
      const lx = ax + (right ? L : -L), ly = ay;
      ln.setAttribute('x1', ax); ln.setAttribute('y1', ay); ln.setAttribute('x2', lx); ln.setAttribute('y2', ly);
      hud.classList.toggle('r', !right);
      ht.style.left = (right ? lx + 6 : lx - 6 - ht.offsetWidth) + 'px'; ht.style.top = (ly - ht.offsetHeight / 2) + 'px';
      ht.style.opacity = Math.min(1, (now - hotT) / 100);
    };

    const size = () => {
      const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      const k = w / 300;   // dot / star sizes follow the globe's size
      dotMat.uniforms.uSize.value = Math.max(3, 4.6 * k); starMat.uniforms.uSize.value = Math.max(24, 36 * k);
      dotMat.uniforms.uDpr.value = starMat.uniforms.uDpr.value = dpr;
    };
    new ResizeObserver(size).observe(host); size();

    let last = performance.now(), ang = -1.0, vel = 0;   // starts with the Atlantic in front: LA and Paris both on show
    // scrolling (wheel / trackpad, or a swipe on phones) spins the globe; it coasts to a stop, then keeps its slow turn
    const kick = (dy) => { vel = Math.max(-9, Math.min(9, vel + dy * .0045)); };
    box.addEventListener('wheel', (e) => { if (box.classList.contains('open')) kick(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY); }, { passive: true });
    let ty = null;
    box.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchmove', (e) => { if (ty == null) return; const y = e.touches[0].clientY; kick((ty - y) * 2.2); ty = y; }, { passive: true });
    box.addEventListener('touchend', () => { ty = null; }, { passive: true });
    const tick = (now) => {
      requestAnimationFrame(tick);
      if (!box.classList.contains('open')) { last = now; vel = 0; ro.classList.remove('on'); if (hot) { hot = null; hud.classList.remove('on'); } return; }
      const dt = Math.min(.1, (now - last) / 1000); last = now;
      if (!reduce && !hot) ang += dt * (Math.PI * 2 / 48);   // one turn every 48 seconds (holds still while a pin is being read)
      ang += vel * dt; vel *= Math.exp(-dt * (hot ? 9 : 2.2));    // the scroll's spin, easing off over a second or two
      globe.rotation.y = ang;
      starMat.uniforms.uPulse.value = reduce ? 1 : 1 + .06 * Math.sin(now / 420);
      renderer.render(scene, cam);
      globe.updateMatrixWorld(); hudFrame(now);
    };
    requestAnimationFrame(tick);
    host.classList.add('on');
  }
}
