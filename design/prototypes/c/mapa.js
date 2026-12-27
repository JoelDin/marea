/* La luz como sistema. Regla de color:
   - la luz vive en azules y rosas fríos con croma OKLCH <= 0,05;
   - el índice vive en amarillo-verde (tojo y laminaria) con croma >= 0,06.
   Así ninguna hora se puede leer como una puntuación. */
'use strict';
const LUZ = { // [agua honda, tierra, papel] según la altura del sol
  claro: {
    noche: [[.76, .03, 244], [.825, .012, 245], [.94, .008, 244]],
    azul: [[.785, .036, 250], [.845, .014, 252], [.945, .009, 250]],
    alba: [[.86, .024, 240], [.905, .024, 15], [.968, .006, 20]],
    ocaso: [[.805, .018, 262], [.87, .03, 45], [.96, .008, 40]],
    dia: [[.885, .02, 225], [.93, .004, 200], [.982, .003, 220]],
  },
  oscuro: {
    noche: [[.175, .028, 248], [.255, .012, 250], [.205, .014, 248]],
    azul: [[.215, .044, 262], [.29, .018, 265], [.22, .02, 262]],
    alba: [[.27, .032, 240], [.345, .024, 12], [.24, .01, 250]],
    ocaso: [[.24, .02, 262], [.335, .024, 42], [.228, .008, 260]],
    dia: [[.315, .03, 228], [.415, .006, 225], [.26, .012, 228]],
  },
};
const mezcla = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
function tono(modo, t, i) {
  const T = LUZ[modo], s = sol(t), h = s.alt, f = s.sube ? T.alba : T.ocaso, L = v => lab(...v[i]);
  if (h <= -12) return L(T.noche);
  if (h <= -5) return mezcla(L(T.noche), L(T.azul), (h + 12) / 7);
  if (h <= 1.5) return mezcla(L(T.azul), L(f), (h + 5) / 6.5);
  if (h <= 12) return mezcla(L(f), L(T.dia), (h - 1.5) / 10.5);
  return L(T.dia);
}
const R = v => [v, 0, 0];
function paleta(t, modo = S.modo) {
  if (modo === 'rojo') return { agua: [0, 0, 0], tierra: R(34), papel: [0, 0, 0], papel2: R(18), tinta: R(255), tinta2: R(238), regla: R(120), borde: R(190), costa: R(200), espuma: R(150), iso: R(112), foco: R(255), alarma: R(255), sobre: [0, 0, 0], dia: 0, honda: 0 };
  const a = tono(modo, t, 0), l = tono(modo, t, 1), p = tono(modo, t, 2), o = modo === 'oscuro';
  const ink = o ? lab(.955, .008, 225) : lab(.225, .03, 245), ink2 = o ? lab(.82, .014, 230) : lab(.36, .03, 245);
  return {
    agua: rgb(a), tierra: rgb(l), papel: rgb(p), papel2: rgb([p[0] + (o ? .05 : -.045), p[1], p[2]]), tinta: rgb(ink), tinta2: rgb(ink2),
    regla: rgb([p[0] + (o ? .14 : -.13), p[1], p[2]]), borde: rgb(o ? lab(.63, .015, 235) : lab(.465, .02, 240)),
    costa: rgb(o ? lab(.72, .012, 230) : lab(.33, .03, 245)), espuma: rgb(o ? [a[0] + .33, a[1] * .4, a[2] * .4] : lab(.99, .003, 220)),
    iso: rgb([a[0] + (o ? .17 : -.2), a[1] * 1.1, a[2] * 1.1]), foco: rgb(o ? lab(.9, .1, 225) : lab(.4, .13, 255)),
    alarma: rgb(o ? lab(.68, .19, 32) : lab(.45, .17, 29)), sobre: rgb(o ? lab(.16, .02, 30) : lab(.99, .005, 30)),
    La: a, Ll: l, honda: o ? -.045 : -.05,
  };
}
/* Escala del índice: pasos iguales de luminosidad en OKLab, un solo sentido. */
const RAMPA = {}; function rampa(modo = S.modo) {
  return RAMPA[modo] ||= Array.from({ length: 101 }, (_, i) => {
    const k = clamp((i - 30) / 65, 0, 1);
    if (modo === 'rojo') return R(Math.round(60 + 195 * k));
    return rgb(modo === 'claro' ? lab(.93 - .55 * k, .085 + .04 * Math.sin(Math.PI * k), 100 + 52 * k) : lab(.36 + .54 * k, .062 + .095 * k, 158 - 58 * k));
  });
}
/* Fondo y tinta de una placa con número: siempre AA. En rojo, relleno = bueno, hueco = flojo. */
const fondoRampa = v => { const c = rampa()[clamp(v, 0, 100)]; return S.modo === 'rojo' && contraste(c, [0, 0, 0]) < 4.5 ? [0, 0, 0] : c; };
const sobreRampa = v => { const c = fondoRampa(v), n = S.modo === 'rojo' ? [0, 0, 0] : [0, 0, 0], b = S.modo === 'rojo' ? [255, 0, 0] : [255, 255, 255]; return contraste(c, n) >= contraste(c, b) ? n : b; };

const M = { cx: 0, cy: 0, s: 1 / 38, w: 0, h: 0, dpr: 1, velo: null, vista: null };
const cv = document.getElementById('lienzo'), cx = cv.getContext('2d');
const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let cAgua, cTierra, cCalor, cPuntos, tierraP, isoP = {}, NX, NY, NZ, campo;
const abre = (e, p) => { let x = e[0], y = e[1]; p.moveTo(x, y); for (let i = 2; i < e.length; i += 2) p.lineTo(x += e[i], y += e[i + 1]); };
function prepararMapa() {
  cAgua = mk(D.w, D.h); cTierra = mk(D.w, D.h); cCalor = mk(GR.W, GR.H); cPuntos = mk(8, 8);
  tierraP = new Path2D(); for (const r of D.land) for (const q of r) { abre(q, tierraP); tierraP.closePath(); }
  for (const [lv, q] of D.cont) abre(q, isoP[lv] ||= new Path2D());
  const n = D.w * D.h; NX = new Float32Array(n); NY = new Float32Array(n); NZ = new Float32Array(n);
  for (let y = 0; y < D.h; y++) for (let x = 0; x < D.w; x++) {
    const i = y * D.w + x, z = GR.z, ve = z[i] < 0 ? 7 : 1.9, same = j => (z[j] < 0) === (z[i] < 0) ? z[j] : z[i];
    const gx = (same(y * D.w + Math.min(x + 1, D.w - 1)) - same(y * D.w + Math.max(x - 1, 0))) / (2 * cs[0]) * ve;
    const gy = (same(Math.min(y + 1, D.h - 1) * D.w + x) - same(Math.max(y - 1, 0) * D.w + x)) / (2 * cs[1]) * ve;
    const l = Math.hypot(gx, gy, 1); NX[i] = -gx / l; NY[i] = -gy / l; NZ[i] = 1 / l;
  }
  campo = new Uint8Array(GR.W * GR.H);
}
/* Relieve iluminado por la posición real del sol; de noche queda una luz ambiente mínima. */
let kRaster = '';
function pintarRelieve(P) {
  const s = sol(S.t), rojo = S.modo === 'rojo', nube = mar(S.t).nube;
  const k = [S.modo, rojo ? 0 : Math.round(s.alt * 3), rojo ? 0 : Math.round(s.az / 2), rojo ? 0 : Math.round(nube / 8)].join(); if (k === kRaster) return; kRaster = k;
  const alt = Math.max(16, s.alt) * RAD, fz = rojo ? .22 : lerp(.2, 1 - .35 * nube / 100, suave(-7, 3, s.alt)), az = rojo ? 315 * RAD : lerp(s.az, s.az, 1) * RAD;
  const lx = Math.sin(az) * Math.cos(alt), ly = -Math.cos(az) * Math.cos(alt), lz = Math.sin(alt);
  const A = cAgua.getContext('2d'), B = cTierra.getContext('2d'), ia = A.createImageData(D.w, D.h), ib = B.createImageData(D.w, D.h), a = ia.data, b = ib.data;
  const lut = Array.from({ length: 65 }, (_, i) => rojo ? R(Math.round(14 * (1 - i / 64))) : rgb([P.La[0] - P.honda * (1 - i / 64), P.La[1], P.La[2]]));
  const amp = S.modo === 'claro' ? 46 : rojo ? 34 : 50, z = GR.z, T = P.tierra;
  // sol bajo: la cara iluminada se templa y la sombra se enfría
  const ca = rojo ? 0 : suave(14, 2, s.alt) * suave(-6, 0, s.alt), hr = 1 + .35 * ca, hb = 1 - .5 * ca;
  for (let i = 0, j = 0; i < z.length; i++, j += 4) {
    const sh = (NX[i] * lx + NY[i] * ly + NZ[i] * lz - lz) * fz * amp;
    const w = z[i] < 0, c = lut[w ? Math.min(64, Math.sqrt(-z[i]) * 5.2 | 0) : 0], g = w ? sh * .5 : 0;
    a[j] = c[0] + g; a[j + 1] = rojo ? 0 : c[1] + g; a[j + 2] = rojo ? 0 : c[2] + g; a[j + 3] = 255;
    const q = w ? 0 : sh; b[j] = T[0] + q * (q > 0 ? hr : 1); b[j + 1] = rojo ? 0 : T[1] + q; b[j + 2] = rojo ? 0 : T[2] + q * hb; b[j + 3] = 255;
  }
  A.putImageData(ia, 0, 0); B.putImageData(ib, 0, 0);
}
function pintarCalor() {
  const c = comunes(S.t), h = c.ma.h, ra = rampa(), im = cCalor.getContext('2d').createImageData(GR.W, GR.H), o = im.data, p = { prof: 0, sl: 0, az: 0 };
  const lim = S.desde === 'costa' ? 1700 : 6000;
  for (let y = 0, i = 0; y < GR.H; y++) for (let x = 0; x < GR.W; x++, i++) {
    const z = GR.z[y * 2 * D.w + x * 2], d = GR.d[i] * 25; campo[i] = 0;
    if (d > lim || z < -75) continue;
    p.prof = Math.max(.5, -Math.min(z, -.5) + h); p.sl = GR.sl[i] / 255; p.az = GR.az[i] / 255 * 360;
    const v = Math.min(100, 100 * media(parciales(c, p).f) * alcance(d)) | 0; campo[i] = v;
    const q = ra[v], j = i * 4; o[j] = q[0]; o[j + 1] = q[1]; o[j + 2] = q[2]; o[j + 3] = 240 * suave(28, 46, v);
  }
  cCalor.getContext('2d').putImageData(im, 0, 0);
}
const aPx = (x, y) => [(x - M.cx) * M.s + M.w / 2, (y - M.cy) * M.s + M.h / 2];
const aM = (px, py) => [(px - M.w / 2) / M.s + M.cx, (py - M.h / 2) / M.s + M.cy];
const campoEn = (x, y) => { const X = x / cs[0] / 2 | 0, Y = y / cs[1] / 2 | 0; return X < 0 || Y < 0 || X >= GR.W || Y >= GR.H ? 0 : campo[Y * GR.W + X]; };
const WM = D.w * cs[0], HM = D.h * cs[1];
function limitar() {
  M.s = clamp(M.s, Math.max(M.w / WM, M.h / HM), 1 / 6);
  M.cx = clamp(M.cx, M.w / 2 / M.s, WM - M.w / 2 / M.s); M.cy = clamp(M.cy, M.h / 2 / M.s, HM - M.h / 2 / M.s);
}
function trama(color, paso, ancho, dpr) { // rayado diagonal para "no recomendado"
  const n = Math.round(paso * dpr), c = mk(n, n), g = c.getContext('2d'); g.strokeStyle = color; g.lineWidth = ancho * dpr; g.beginPath();
  for (const k of [-n, 0, n]) { g.moveTo(k - 2, n + 2); g.lineTo(k + n + 2, -2); } g.stroke(); return c;
}
function dibujar(P) {
  const { w, h, dpr, s } = M, g = cx, U = 4 * s;
  pintarRelieve(P);
  const seg = seguridad(S.t).n, baja = confianza(S.t).n, hayIndice = S.capas.indice && seg < 2 && baja > 0;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low';
  const [ox, oy] = aPx(0, 0), gw = WM * s, gh = HM * s, mundo = () => g.setTransform(dpr * U, 0, 0, dpr * U, ox * dpr, oy * dpr), pant = () => g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = css(P.agua); g.fillRect(0, 0, w, h); g.drawImage(cAgua, ox, oy, gw, gh);
  // índice
  if (hayIndice) {
    pintarCalor();
    if (baja === 1) { // confianza muy baja: la mancha se rompe en franjas
      g.save(); g.beginPath(); for (let y = 0; y < h; y += 8) g.rect(0, y, w, 4); g.clip(); g.drawImage(cCalor, ox, oy, gw, gh); g.restore();
    } else g.drawImage(cCalor, ox, oy, gw, gh);
    // puntos: a partir de 65; más gruesos desde 80. No dependen del color.
    const paso = 10 / s, q = 2 ** Math.round(Math.log2(paso / 260)) * 260, [x0, y0] = aM(0, 0), [x1, y1] = aM(w, h);
    g.beginPath();
    for (let y = Math.floor(y0 / q) * q, f = Math.floor(y0 / q); y < y1; y += q, f++) for (let x = Math.floor(x0 / q) * q + (f & 1 ? q / 2 : 0); x < x1; x += q) {
      const v = campoEn(x, y); if (v >= 65) { const r = v >= 80 ? 1.9 : 1.05, [a, b] = aPx(x, y); g.moveTo(a + r, b); g.arc(a, b, r, 0, 7); }
    }
    g.fillStyle = css(S.modo === 'claro' ? [255, 255, 255] : S.modo === 'rojo' ? [0, 0, 0] : rgb(lab(.2, .03, 200)), .9); g.fill();
  }
  // curvas de profundidad
  if (S.capas.fondo) {
    mundo(); g.strokeStyle = css(P.iso, S.modo === 'rojo' ? 1 : .75);
    for (const lv in isoP) { g.lineWidth = (lv == 20 || lv == 50 || lv == 100 ? 1.15 : .6) / U; g.stroke(isoP[lv]); } pant();
  }
  // mar peligrosa: franja costera rayada
  if (seg === 2) {
    const t = trama(css(P.alarma), 9, 2.2, dpr);
    mundo(); g.save(); const fuera = new Path2D(); fuera.rect(-1e4, -1e4, 4e4, 4e4); fuera.addPath(tierraP); g.clip(fuera, 'evenodd'); g.lineWidth = Math.max(15, 850 * s) * 2 / U; g.lineJoin = 'round';
    const pt = g.createPattern(t, 'repeat'); pt.setTransform(new DOMMatrix().scale(1 / U / dpr)); g.strokeStyle = pt; g.stroke(tierraP); g.restore(); pant();
  }
  // espuma: su anchura sigue la altura de ola
  mundo(); g.lineJoin = 'round'; g.strokeStyle = css(P.espuma); g.lineWidth = (2 + 2.6 * Math.min(4, mar(S.t).hs)) / U; g.stroke(tierraP);
  g.save(); g.clip(tierraP); pant(); g.drawImage(cTierra, ox, oy, gw, gh); g.restore();
  mundo(); g.strokeStyle = css(P.costa); g.lineWidth = 1.1 / U; g.stroke(tierraP); pant();
  if (S.capas.corriente && !sinDatos(S.t)) corriente(P);
  rotulos(P);
  if (M.velo) { // el titular va compuesto sobre agua limpia, como el título de una carta
    const v = M.velo, c = P.agua;
    g.fillStyle = css(c); g.fillRect(0, 0, v.w, v.h);
    const G = v.lado ? g.createLinearGradient(v.w, 0, v.w + 44, 0) : g.createLinearGradient(0, v.h, 0, v.h + 30); G.addColorStop(0, css(c)); G.addColorStop(1, css(c, 0));
    g.fillStyle = G; v.lado ? g.fillRect(v.w, 0, 44, h) : g.fillRect(0, v.h, w, 30);
  }
}
function corriente(P) { // una flecha por celda del modelo (8 km): más sería inventar detalle
  const m = mar(S.t), g = cx, n = 8000;
  for (let x = 4000; x < WM; x += n) for (let y = 3000; y < HM; y += n) {
    const p = punto(x, y); if (p.z > -6) continue; const [a, b] = aPx(x, y); if (a < 0 || b < 0 || a > M.w || b > M.h) continue;
    M.estorbos.push([a - 30, b - 42, a + 30, b + 24]);
    g.save(); g.translate(a, b); g.rotate(m.cd * RAD); g.beginPath(); if (m.cu < .3) g.arc(0, 0, 6, 0, 7); else { g.moveTo(0, 22); g.lineTo(0, -20); g.moveTo(-8, -10); g.lineTo(0, -20); g.lineTo(8, -10); } // casi nula: círculo, sin rumbo
   
    g.lineCap = 'square'; g.strokeStyle = css(P.agua); g.lineWidth = 6; g.stroke(); g.strokeStyle = css(P.tinta); g.lineWidth = 2.2; g.stroke(); g.restore();
    g.font = '600 12px Archivo'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = css(P.agua); g.strokeText(coma(m.cu) + ' km/h', a, b - 30); g.fillStyle = css(P.tinta); g.fillText(coma(m.cu) + ' km/h', a, b - 30);
  }
}
function rotulos(P) {
  const g = cx, v = M.velo, cajas = [...(M.estorbos || [])], libre = r => !cajas.some(c => r[0] < c[2] && r[2] > c[0] && r[1] < c[3] && r[3] > c[1]) && !(v && (v.lado ? r[0] < v.w + 20 : r[1] < v.h + 14));
  g.lineJoin = 'round'; g.textBaseline = 'middle'; const km = 1 / M.s;
  if (S.capas.nombres) for (const [n, k, r, x, y] of D.places) {
    if (r === 3 && km > 20 || r === 2 && km > 34 && k !== 's' || k === 's' && km > 30) continue;
    const [a, b] = aPx(x * 4, y * 4), t = k === 't';
    g.font = t ? `${r === 1 ? 650 : 550} ${r === 1 ? 14 : 13}px Archivo` : `italic 500 ${k === 's' ? 14 : 14}px Piazzolla`;
    const w = g.measureText(n).width; let q = null;
    for (const [dx, dy] of k === 's' ? [[-w / 2, 0]] : t ? [[8, 0], [-w - 8, 0], [-w / 2, 15]] : [[10, -11], [-w - 8, -11], [10, 11], [-w / 2, -20]]) { const c = [a + dx - 3, b + dy - 9, a + dx + w + 3, b + dy + 9]; if (c[0] > 2 && c[2] < M.w - 2 && libre(c)) { q = c; break; } }
    if (!q) continue; cajas.push(q);
    if (t) { g.beginPath(); g.arc(a, b, r === 1 ? 3 : 2.300, 0, 7); g.fillStyle = css(P.tinta); g.fill(); }
    g.textAlign = 'left'; g.lineWidth = 4; g.strokeStyle = css(t ? P.tierra : P.agua, .9); g.strokeText(n, q[0] + 3, (q[1] + q[3]) / 2); g.fillStyle = css(P.tinta); g.fillText(n, q[0] + 3, (q[1] + q[3]) / 2);
  }
  if (S.capas.fondo) {
    g.font = '500 11.5px Archivo'; g.textAlign = 'center'; g.fillStyle = css(S.modo === 'rojo' ? P.tinta2 : P.tinta2);
    for (const [lv, x, y, an] of D.labs) { if (km > 24 && lv !== 20 && lv !== 50 && lv !== 100) continue; const [a, b] = aPx(x * 4, y * 4), c = [a - 24, b - 24, a + 24, b + 24]; if (a < 14 || a > M.w - 14 || !libre(c) || campoEn(x * 4, y * 4) > 40) continue; cajas.push(c);
      g.save(); g.translate(a, b); g.rotate(an * RAD); g.lineWidth = 5; g.strokeStyle = css(P.agua); g.strokeText(lv, 0, 0); g.fillText(lv, 0, 0); g.restore(); }
  }
}
