// Programmes 2027 — fond WebGL du moment de défilement de la home (chargé seulement sur la home, par js/app.js).
// Écrit à la main, sans bibliothèque. Il occupe tout le fond du moment (les cartes deviennent des voiles
// translucides, voir css/style.css) :
//   - un flux de bandes claires qui avance avec la frise (dans le sens de la frise : horizontal sur ordinateur,
//     vertical sur téléphone) et un halo qui suit le curseur de la frise ;
//   - à l'arrivée des blocs, le fond se sépare en zones de couleur, une par bord, autour de la boîte de chaque
//     bloc (zone la plus proche : sa taille vient de la boîte, jamais du nombre de candidats). Toutes les zones
//     apparaissent en même temps, depuis le centre de leur bloc : l'ordre gauche → droite n'est pas un ordre
//     d'apparition ;
//   - la trame de points du site (22 px), calée sur celle de la page.
// Couleurs : variables CSS du site (--jaune, --jaune-fonce, --creme, --encre) et couleur de chaque bord (--cb des
// blocs, une seule définition dans js/app.js). Les couleurs extrêmes que le shader peut produire sont publiées
// dans data-extremes : le contrôle de rendu y vérifie le contraste du texte posé sur les voiles.
//
// Garde-fous : ne dessine que si la zone est visible (IntersectionObserver) ; densité de pixels plafonnée à 1,5
// et réduite sur téléphone ; cadence mesurée après une chauffe (pas sur la première image) : si elle est trop
// basse, la résolution est d'abord divisée par deux, puis, si cela ne suffit pas, repli sur le fond CSS statique.
// Repli aussi si WebGL manque, si le contexte est perdu ou s'il y a plus de bords que le shader n'en prévoit.
// État lisible dans data-fond (actif, pause, repli), data-raison, data-palier, data-intervalle.

const MAX_ZONES = 12;
const ZONE_CREME = 0.4; // part de crème dans la couleur d'une zone (teinte pastel, dans l'esprit du site)
const ZONE_FORCE = 0.55; // intensité maximale d'une zone sur le flux
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FRAG = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define MAX_ZONES ${MAX_ZONES}
#define ZONE_CREME ${ZONE_CREME.toFixed(2)}
#define ZONE_FORCE ${ZONE_FORCE.toFixed(2)}
uniform vec2 u_taille;   // taille du canevas en px CSS
uniform float u_echelle; // pixels du tampon par px CSS
uniform vec2 u_origine;  // position du canevas dans la page, modulo 22 px (cale la trame sur celle du site)
uniform float u_temps;
uniform float u_frise;   // progression de la frise, 0 → 1
uniform float u_blocs;   // progression des blocs, 0 → 1
uniform vec2 u_tete;     // curseur de la frise (px dans le canevas)
uniform vec2 u_sens;     // sens de la frise : (1, 0) horizontal, (0, 1) vertical
uniform float u_basFrise;// bas du panneau de la frise (px) : les zones commencent en dessous
uniform vec4 u_zones[MAX_ZONES];   // boîtes des blocs : centre (x, y), demi-taille (x, y)
uniform vec3 u_couleurs[MAX_ZONES];
uniform float u_nb;
uniform vec3 u_jaune, u_jauneFonce, u_creme, u_encre;
void main(){
  vec2 p = vec2(gl_FragCoord.x, u_taille.y * u_echelle - gl_FragCoord.y) / u_echelle;
  // Flux : bandes qui avancent dans le sens de la frise quand on défile (u_frise) et, lentement, avec le temps
  float s = dot(p, u_sens), o = dot(p, vec2(-u_sens.y, u_sens.x));
  float onde = sin(s / 140.0 - u_frise * 9.0 - u_temps * 0.55 + sin(o / 190.0 + u_temps * 0.3) * 1.4);
  float crete = smoothstep(0.55, 1.0, onde);
  vec3 c = mix(u_jaune, u_jauneFonce, 0.5 + 0.5 * onde);
  c = mix(c, u_creme, 0.65 * crete);
  // Halo qui suit le curseur de la frise
  vec2 dt = (p - u_tete) / 170.0;
  float halo = exp(-dot(dt, dt) * 1.6);
  c = mix(c, u_creme, 0.6 * halo);
  // Zones de couleur des bords : zone la plus proche (distance à la boîte du bloc), apparition simultanée.
  // Calculées seulement là où elles apparaissent (sous la frise, une fois les blocs en approche).
  float zone = smoothstep(0.1, 0.85, u_blocs) * smoothstep(u_basFrise, u_basFrise + 90.0, p.y);
  if (u_nb > 0.5 && zone > 0.0) {
    float d1 = 1e5, d2 = 1e5, rayon = 0.0;
    vec3 z = u_jaune;
    for (int i = 0; i < MAX_ZONES; i++) {
      if (float(i) >= u_nb) break;
      vec4 b = u_zones[i];
      vec2 q = abs(p - b.xy) - b.zw;
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      if (d < d1) { d2 = d1; d1 = d; z = u_couleurs[i]; rayon = length(p - b.xy); }
      else if (d < d2) { d2 = d; }
    }
    c = mix(c, mix(z, u_creme, ZONE_CREME), ZONE_FORCE * zone);
    // Onde qui part du centre de chaque bloc pendant l'arrivée (même onde pour tous)
    float e = (rayon - u_blocs * 520.0) / 40.0;
    float anneau = exp(-e * e) * (1.0 - smoothstep(0.7, 1.0, u_blocs));
    c = mix(c, u_creme, 0.45 * anneau * zone);
    // Liseré entre deux zones
    c = mix(c, u_encre, 0.18 * zone * (1.0 - smoothstep(0.0, 3.0, d2 - d1)));
  }
  // Trame de points du site, qui grossit sur les crêtes et sous le halo
  vec2 q = mod(p + u_origine, 22.0) - 11.0;
  float r = 1.25 + 1.3 * crete + 1.1 * halo;
  float flou = 0.75 / u_echelle;
  c = mix(c, vec3(0.0), 0.14 * (1.0 - smoothstep(r - flou, r + flou, length(q))));
  // Fondu en haut et en bas : raccord invisible avec le fond de la page (même trame en dessous)
  float a = smoothstep(0.0, 70.0, p.y) * smoothstep(0.0, 70.0, u_taille.y - p.y);
  gl_FragColor = vec4(c * a, a);
}`;

const hexVersRvb = (hex, repli = [0.8, 0.8, 0.8]) => {
  const h = String(hex || '').trim().replace('#', '');
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) return repli;
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
};
const rvbVersHex = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const melange = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);

const PREMIERE_IMAGE_MAX = 1000; // ms : seulement un seuil catastrophique (compilation + première image)
// Mesure de cadence, bornée en images ET en temps (un appareil très lent est jugé en quelques secondes) :
const CHAUFFE = [60, 1000];      // chauffe ignorée après chaque (re)démarrage : 60 images ou 1 s, au premier atteint
const MESURE = [60, 1500];       // puis mesure : 60 images ou 1,5 s (10 images au moins)
const INTERVALLE_MAX = 40;       // ms : intervalle médian au-delà duquel la cadence est jugée trop basse (25 images/s)
const PALIERS = [1, 0.5];        // résolution : pleine, puis divisée par deux avant de renoncer

export function demarrer(cadre) {
  const moment = cadre.closest('.moment') || cadre.parentElement;
  const repli = (raison) => {
    cadre.dataset.fond = 'repli'; cadre.dataset.raison = raison; delete cadre.dataset.extremes;
    cadre.classList.remove('moment__fond--gl'); moment?.classList.remove('moment--gl');
    return () => {};
  };
  const frise = document.querySelector('.frise');
  const blocs = document.querySelector('.blocs');
  const curseur = document.querySelector('.frise__curseur');
  const nbZones = blocs ? blocs.querySelectorAll('.bloc').length : 0;
  if (nbZones > MAX_ZONES) return repli('zones'); // jamais une partie des bords seulement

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
  const u = Object.fromEntries(['u_taille', 'u_echelle', 'u_origine', 'u_temps', 'u_frise', 'u_blocs', 'u_tete', 'u_sens', 'u_basFrise',
    'u_zones', 'u_couleurs', 'u_nb', 'u_jaune', 'u_jauneFonce', 'u_creme', 'u_encre'].map((n) => [n, gl.getUniformLocation(prog, n)]));

  // Palette du site
  const css = getComputedStyle(document.documentElement);
  const pal = {
    jaune: hexVersRvb(css.getPropertyValue('--jaune'), hexVersRvb('#FFD23F')),
    jauneFonce: hexVersRvb(css.getPropertyValue('--jaune-fonce'), hexVersRvb('#F5C211')),
    creme: hexVersRvb(css.getPropertyValue('--creme'), hexVersRvb('#FFF7D6')),
    encre: hexVersRvb(css.getPropertyValue('--encre'), hexVersRvb('#121212')),
  };
  gl.uniform3fv(u.u_jaune, pal.jaune); gl.uniform3fv(u.u_jauneFonce, pal.jauneFonce);
  gl.uniform3fv(u.u_creme, pal.creme); gl.uniform3fv(u.u_encre, pal.encre);
  // Couleurs des bords, dans l'ordre des blocs du DOM
  const couleurs = blocs ? [...blocs.querySelectorAll('.bloc')].map((b) => hexVersRvb(getComputedStyle(b).getPropertyValue('--cb'))) : [];
  const tab = new Float32Array(MAX_ZONES * 3);
  couleurs.forEach((c, i) => tab.set(c, i * 3));
  gl.uniform3fv(u.u_couleurs, tab);
  gl.uniform1f(u.u_nb, couleurs.length);
  // Couleurs extrêmes (mêmes formules que le shader, majorées) : la plus claire est le crème ; les plus sombres
  // sont le jaune foncé et chaque zone à pleine intensité, assombris par la trame et le liseré (× 0,70).
  const sombre = (c) => c.map((v) => v * 0.7);
  const extremes = [pal.creme, pal.jaune, sombre(pal.jauneFonce), ...couleurs.map((z) => sombre(melange(pal.jauneFonce, melange(z, pal.creme, ZONE_CREME), ZONE_FORCE)))];
  cadre.dataset.extremes = JSON.stringify(extremes.map(rvbVersHex));

  let largeur = 0, hauteur = 0, echelle = 1, palier = 0;
  const dimensionner = () => {
    const r = cadre.getBoundingClientRect();
    const telephone = innerWidth < 720;
    echelle = Math.min(window.devicePixelRatio || 1, 1.5) * (telephone ? 0.6 : 1) * PALIERS[palier];
    echelle = Math.min(echelle, Math.sqrt(4e6 / Math.max(1, r.width * r.height))); // au plus ~4 millions de pixels
    largeur = r.width; hauteur = r.height;
    canevas.width = Math.max(1, Math.round(largeur * echelle));
    canevas.height = Math.max(1, Math.round(hauteur * echelle));
    gl.viewport(0, 0, canevas.width, canevas.height);
    gl.uniform2f(u.u_taille, largeur, hauteur);
    gl.uniform1f(u.u_echelle, echelle);
    gl.uniform2f(u.u_origine, (r.left + scrollX) % 22, (r.top + scrollY) % 22);
    gl.uniform2f(u.u_sens, telephone ? 0 : 1, telephone ? 1 : 0);
    cadre.dataset.palier = String(palier);
    placerZones(r);
  };
  // Boîtes des blocs et bas de la frise, en px dans le canevas (relus au redimensionnement et toutes les 30 images)
  const zones = new Float32Array(MAX_ZONES * 4);
  const placerZones = (r = cadre.getBoundingClientRect()) => {
    if (blocs) [...blocs.querySelectorAll('.bloc')].forEach((b, i) => {
      const x = b.getBoundingClientRect();
      zones.set([x.left - r.left + x.width / 2, x.top - r.top + x.height / 2, x.width / 2, x.height / 2], i * 4);
    });
    gl.uniform4fv(u.u_zones, zones);
    gl.uniform1f(u.u_basFrise, frise ? frise.getBoundingClientRect().bottom - r.top : 0);
  };

  let pf = 0, pb = 0, tx = 0, ty = 0, images = 0;
  const debut = performance.now();
  const dessiner = (maintenant) => {
    if (++images % 30 === 0) placerZones();
    const r = cadre.getBoundingClientRect();
    // Progressions écrites par js/app.js (data-p), lissées : le fond suit le défilement sans à-coups
    pf += ((+frise?.dataset.p || 0) - pf) * 0.1;
    pb += ((+blocs?.dataset.p || 0) - pb) * 0.1;
    const c = curseur?.getBoundingClientRect();
    const cx = c && c.width ? c.left + c.width / 2 - r.left : (frise ? frise.getBoundingClientRect().left - r.left + 40 : 0);
    const cy = c && c.width ? c.top + c.height / 2 - r.top : (frise ? frise.getBoundingClientRect().top - r.top + 200 : 0);
    tx += (cx - tx) * 0.2; ty += (cy - ty) * 0.2;
    gl.uniform1f(u.u_temps, (maintenant - debut) / 1000);
    gl.uniform1f(u.u_frise, pf);
    gl.uniform1f(u.u_blocs, pb);
    gl.uniform2f(u.u_tete, tx, ty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  cadre.appendChild(canevas);
  dimensionner();
  dessiner(performance.now());
  gl.finish();
  if (performance.now() - t0 > PREMIERE_IMAGE_MAX) { canevas.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); return repli('premiere-image-lente'); }
  cadre.classList.add('moment__fond--gl');
  moment?.classList.add('moment--gl');

  let raf = 0, visible = false, arrete = false, precedent = 0, vues = 0, depuis = 0, mesureDepuis = 0;
  let intervalles = [];
  const remettreMesure = () => { precedent = 0; vues = 0; depuis = 0; mesureDepuis = 0; intervalles = []; };
  const liberer = () => { canevas.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
  const arreter = (raison) => {
    arrete = true; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
    document.removeEventListener('visibilitychange', remettreMesure);
    if (raison) {
      // Repli en cours de visite : les classes partent d'abord (fondu CSS de 0,8 s du canevas et des voiles),
      // le canevas et son contexte ensuite. Le fond ne change donc jamais d'un coup derrière le texte.
      repli(raison);
      setTimeout(liberer, 850);
    } else { liberer(); cadre.classList.remove('moment__fond--gl'); moment?.classList.remove('moment--gl'); }
  };
  const boucle = (maintenant) => {
    if (arrete || !visible) return;
    if (!depuis) depuis = maintenant;
    const chauffee = ++vues > CHAUFFE[0] || maintenant - depuis > CHAUFFE[1];
    if (precedent && chauffee && mesureDepuis >= 0) {
      if (!mesureDepuis) mesureDepuis = maintenant;
      intervalles.push(maintenant - precedent);
      if (intervalles.length >= MESURE[0] || (intervalles.length >= 10 && maintenant - mesureDepuis > MESURE[1])) {
        const med = [...intervalles].sort((a, b) => a - b)[intervalles.length >> 1];
        cadre.dataset.intervalle = med.toFixed(1);
        mesureDepuis = -1; // mesure faite (jusqu'à la prochaine pause)
        if (med > INTERVALLE_MAX) {
          if (palier + 1 < PALIERS.length) { palier++; dimensionner(); remettreMesure(); }
          else return arreter('cadence-basse');
        }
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
    remettreMesure(); // une pause ne compte pas comme une image lente ; la mesure reprend après une chauffe
    if (visible && !arrete) raf = requestAnimationFrame(boucle);
  });
  io.observe(cadre);
  document.addEventListener('visibilitychange', remettreMesure); // onglet en arrière-plan : mesure faussée
  const ro = new ResizeObserver(() => { if (!arrete) { dimensionner(); if (!visible) dessiner(performance.now()); } });
  ro.observe(cadre);
  if (blocs) ro.observe(blocs);
  if (frise) ro.observe(frise);
  canevas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!arrete) arreter('contexte-perdu'); });
  return () => arreter();
}
