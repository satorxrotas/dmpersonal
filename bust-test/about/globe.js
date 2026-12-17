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

    // yellow stars: Los Angeles, Paris
    const st = document.createElement('canvas'); st.width = st.height = 128;
    const c = st.getContext('2d'), star = (r1, r2) => { c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? r2 : r1; c.lineTo(64 + r * Math.cos(a), 64 + r * Math.sin(a)); } c.closePath(); };
    const glow = c.createRadialGradient(64, 64, 0, 64, 64, 64); glow.addColorStop(0, 'rgba(255,214,64,.55)'); glow.addColorStop(1, 'rgba(255,214,64,0)');
    c.fillStyle = glow; c.fillRect(0, 0, 128, 128);
    c.shadowColor = 'rgba(255,200,40,.9)'; c.shadowBlur = 10; star(44, 18); c.fillStyle = '#ffd23f'; c.fill();
    const tex = new THREE.CanvasTexture(st); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new Float32Array([...ll(-118.24, 34.05, 1.012).toArray(), ...ll(2.35, 48.86, 1.012).toArray()]);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const starMat = mat(30, 0xffd23f, tex); starMat.blending = THREE.NormalBlending;
    globe.add(new THREE.Points(sg, starMat));

    const size = () => {
      const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      const k = w / 300;   // dot / star sizes follow the globe's size
      dotMat.uniforms.uSize.value = Math.max(3, 4.6 * k); starMat.uniforms.uSize.value = Math.max(18, 30 * k);
      dotMat.uniforms.uDpr.value = starMat.uniforms.uDpr.value = dpr;
    };
    new ResizeObserver(size).observe(host); size();

    let last = performance.now(), ang = -0.8, vel = 0;   // starts with the Atlantic in front: LA and Paris both on show
    // scrolling (wheel / trackpad, or a swipe on phones) spins the globe; it coasts to a stop, then keeps its slow turn
    const kick = (dy) => { vel = Math.max(-9, Math.min(9, vel + dy * .0045)); };
    box.addEventListener('wheel', (e) => { if (box.classList.contains('open')) kick(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY); }, { passive: true });
    let ty = null;
    box.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchmove', (e) => { if (ty == null) return; const y = e.touches[0].clientY; kick((ty - y) * 2.2); ty = y; }, { passive: true });
    box.addEventListener('touchend', () => { ty = null; }, { passive: true });
    const tick = (now) => {
      requestAnimationFrame(tick);
      if (!box.classList.contains('open')) { last = now; vel = 0; return; }
      const dt = Math.min(.1, (now - last) / 1000); last = now;
      if (!reduce) ang += dt * (Math.PI * 2 / 48);   // one turn every 48 seconds
      ang += vel * dt; vel *= Math.exp(-dt * 2.2);    // the scroll's spin, easing off over a second or two
      globe.rotation.y = ang;
      starMat.uniforms.uPulse.value = reduce ? 1 : 1 + .08 * Math.sin(now / 420);
      renderer.render(scene, cam);
    };
    requestAnimationFrame(tick);
    host.classList.add('on');
  }
}
