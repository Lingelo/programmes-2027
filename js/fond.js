// Programmes 2027 — fond WebGL du moment de défilement de la home (chargé seulement sur la home, par js/app.js).
// Écrit à la main, sans bibliothèque. Il reproduit le fond du site (jaune, trame de points de 22 px) et y ajoute
// une onde lente et un front clair qui suit la progression du défilement : de gauche à droite pendant que la frise
// se dessine, puis vers le bas quand les blocs arrivent. Couleurs : les variables CSS du site, passées en uniforms.
// Le texte est toujours posé sur les cartes opaques (panneau, carte blanche), jamais directement sur le fond.
//
// Garde-fous : ne dessine que si la zone est visible (IntersectionObserver) ; densité de pixels plafonnée à 1,5
// et réduite sur téléphone ; repli sur le fond CSS statique si WebGL manque, si le contexte est perdu, si la
// première image est trop lente ou si la cadence reste trop basse. État lisible dans data-fond : actif, pause, repli.

const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FRAG = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_taille;   // taille du canevas en px CSS
uniform float u_echelle; // pixels du tampon par px CSS
uniform vec2 u_origine;  // position du canevas dans la page, modulo 22 px (cale la trame sur celle du site)
uniform float u_temps;
uniform float u_progres; // 0 → 1 au fil du moment
uniform vec3 u_jaune, u_jauneFonce, u_creme;
void main(){
  vec2 p = vec2(gl_FragCoord.x, u_taille.y * u_echelle - gl_FragCoord.y) / u_echelle;
  vec2 uv = p / u_taille;
  // Onde lente entre le jaune et le jaune foncé du site
  float onde = sin(uv.x * 3.0 + u_temps * 0.25 + sin(uv.y * 2.2 - u_temps * 0.17) * 1.4);
  vec3 c = mix(u_jaune, u_jauneFonce, 0.25 + 0.2 * onde);
  // Front clair (crème) : suit la frise de gauche à droite, puis descend vers les blocs
  vec2 centre = vec2(mix(0.08, 0.92, smoothstep(0.0, 0.5, u_progres)), mix(0.18, 0.8, smoothstep(0.35, 1.0, u_progres)));
  vec2 d = (uv - centre) * vec2(1.5, 2.2);
  float lum = exp(-dot(d, d) * 3.0);
  c = mix(c, u_creme, 0.5 * lum);
  // Trame de points du site (pas de 22 px, noir à 13 %), qui grossit un peu sous le front
  vec2 q = mod(p + u_origine, 22.0) - 11.0;
  float r = 1.25 + 1.2 * lum + 0.2 * onde;
  float flou = 0.75 / u_echelle;
  c = mix(c, vec3(0.0), 0.13 * (1.0 - smoothstep(r - flou, r + flou, length(q))));
  // Fondu en haut et en bas : raccord invisible avec le fond de la page (même trame en dessous)
  float a = smoothstep(0.0, 70.0, p.y) * smoothstep(0.0, 70.0, u_taille.y - p.y);
  gl_FragColor = vec4(c * a, a);
}`;

const hexVersRvb = (hex) => {
  const h = hex.trim().replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
};

const PREMIERE_IMAGE_MAX = 150; // ms : compilation + première image ; au-delà, l'appareil est jugé lent
const INTERVALLE_MAX = 45; // ms : intervalle médian entre images (≈ 22 images/s) au-delà duquel on renonce

export function demarrer(cadre) {
  const repli = (raison) => { cadre.dataset.fond = 'repli'; cadre.dataset.raison = raison; cadre.classList.remove('moment__fond--gl'); return () => {}; };
  const canevas = document.createElement('canvas');
  canevas.setAttribute('aria-hidden', 'true');
  const t0 = performance.now();
  let gl;
  try { gl = canevas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); } catch { gl = null; }
  if (!gl) return repli('webgl-indisponible');

  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
  const vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, FRAG);
  const prog = vs && fs && gl.createProgram();
  if (!prog) return repli('compilation');
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return repli('edition-de-liens');
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // un triangle couvre l'écran
  const att = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(att);
  gl.vertexAttribPointer(att, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['u_taille', 'u_echelle', 'u_origine', 'u_temps', 'u_progres', 'u_jaune', 'u_jauneFonce', 'u_creme'].map((n) => [n, gl.getUniformLocation(prog, n)]));
  const css = getComputedStyle(document.documentElement);
  gl.uniform3fv(u.u_jaune, hexVersRvb(css.getPropertyValue('--jaune') || '#FFD23F'));
  gl.uniform3fv(u.u_jauneFonce, hexVersRvb(css.getPropertyValue('--jaune-fonce') || '#F5C211'));
  gl.uniform3fv(u.u_creme, hexVersRvb(css.getPropertyValue('--creme') || '#FFF7D6'));

  let largeur = 0, hauteur = 0, echelle = 1;
  const dimensionner = () => {
    const r = cadre.getBoundingClientRect();
    const telephone = innerWidth < 720;
    echelle = Math.min(window.devicePixelRatio || 1, 1.5) * (telephone ? 0.6 : 1);
    echelle = Math.min(echelle, Math.sqrt(4e6 / Math.max(1, r.width * r.height))); // au plus ~4 millions de pixels
    largeur = r.width; hauteur = r.height;
    canevas.width = Math.max(1, Math.round(largeur * echelle));
    canevas.height = Math.max(1, Math.round(hauteur * echelle));
    gl.viewport(0, 0, canevas.width, canevas.height);
    gl.uniform2f(u.u_taille, largeur, hauteur);
    gl.uniform1f(u.u_echelle, echelle);
    gl.uniform2f(u.u_origine, (r.left + scrollX) % 22, (r.top + scrollY) % 22);
  };

  let progres = 0;
  const debut = performance.now();
  const dessiner = (maintenant) => {
    const r = cadre.getBoundingClientRect();
    const cible = Math.min(1, Math.max(0, (innerHeight * 0.62 - r.top) / Math.max(1, r.height * 0.85)));
    progres += (cible - progres) * 0.08; // lissage : le fond suit le défilement sans à-coups
    gl.uniform1f(u.u_temps, (maintenant - debut) / 1000);
    gl.uniform1f(u.u_progres, progres);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  cadre.appendChild(canevas);
  dimensionner();
  dessiner(performance.now());
  gl.finish();
  if (performance.now() - t0 > PREMIERE_IMAGE_MAX) { canevas.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); return repli('premiere-image-lente'); }
  cadre.classList.add('moment__fond--gl');

  let raf = 0, visible = false, arrete = false, precedent = 0;
  const intervalles = [];
  const arreter = (raison) => {
    arrete = true; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
    canevas.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (raison) repli(raison);
  };
  const boucle = (maintenant) => {
    if (arrete || !visible) return;
    if (precedent && intervalles.length < 30) {
      intervalles.push(maintenant - precedent);
      if (intervalles.length === 30) {
        const med = [...intervalles].slice(5).sort((a, b) => a - b)[12];
        cadre.dataset.intervalle = med.toFixed(1);
        if (med > INTERVALLE_MAX) return arreter('cadence-basse');
      }
    }
    precedent = maintenant;
    dessiner(maintenant);
    raf = requestAnimationFrame(boucle);
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    cadre.dataset.fond = visible ? 'actif' : 'pause';
    cancelAnimationFrame(raf);
    precedent = 0; // une pause ne compte pas comme une image lente
    if (visible && !arrete) raf = requestAnimationFrame(boucle);
  });
  io.observe(cadre);
  const ro = new ResizeObserver(() => { if (!arrete) { dimensionner(); if (!visible) dessiner(performance.now()); } });
  ro.observe(cadre);
  canevas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!arrete) arreter('contexte-perdu'); });
  return () => arreter();
}
