/* Luz, marea, tiempo e índice. Todo se calcula en local a partir de datos.js.
   El índice es ilustrativo: sirve para ver el diseño, no para decidir. */
'use strict';
const D = window.DATOS;
const AHORA = 15 * 60 + 20, FIN = 7 * 1440 - 10;
const E0 = Date.UTC(2026, 11, 26, 23, 0); // 27-12-2026 00:00 hora peninsular (UTC+1, sin cambio de hora esa semana)
const LAT = 43.72, LON = -7.5, RAD = Math.PI / 180;
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;
const suave = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const coma = (v, d = 1) => v.toFixed(d).replace('.', ',');
const hora = t => { t = ((Math.round(t) % 1440) + 1440) % 1440; return String(t / 60 | 0).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
const diaDe = t => clamp(Math.floor(t / 1440), 0, 6);
const numDia = d => d < 5 ? 27 + d : d - 4;

/* ---------- OKLCH -> sRGB ---------- */
const lab = (L, C, H) => [L, C * Math.cos(H * RAD), C * Math.sin(H * RAD)];
function rgb([L, a, b]) {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    .map(v => Math.round(255 * clamp(v <= .0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - .055, 0, 1)));
}
const css = (c, a) => a == null ? `rgb(${c[0]} ${c[1]} ${c[2]})` : `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;
const lum = c => { const f = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
const contraste = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

/* ---------- Sol y luna (fórmulas de baja precisión, error < 2 min) ---------- */
function sol(t) {
  const d = (E0 + t * 6e4 - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const g = (357.529 + .98560028 * d) * RAD, q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const H = ((18.697374558 + 24.06570982441908 * d) * 15 + LON) * RAD - ra;
  const alt = Math.asin(Math.sin(LAT * RAD) * Math.sin(dec) + Math.cos(LAT * RAD) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(LAT * RAD) - Math.sin(LAT * RAD) * Math.cos(H));
  return { alt: alt / RAD, az: (az / RAD + 360) % 360, sube: Math.sin(H) < 0 };
}
const cruce = (d, h, sube) => { let a = d * 1440 + (sube ? 180 : 810), b = a + 630; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; (sol(m).alt > h) === sube ? b = m : a = m; } return (a + b) / 2; };
const SOL = Array.from({ length: 7 }, (_, d) => ({ alba: cruce(d, -6, true), sale: cruce(d, -.83, true), dia: cruce(d, 7, true), tarde: cruce(d, 7, false), pone: cruce(d, -.83, false), noche: cruce(d, -6, false) }));
function luna(t) {
  const edad = (((E0 + t * 6e4 - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % 29.530588 + 29.530588) % 29.530588;
  const luz = Math.round(50 * (1 - Math.cos(2 * Math.PI * edad / 29.530588)));
  const f = edad / 29.530588, n = f < .03 || f > .97 ? 'nueva' : f < .22 ? 'creciente' : f < .28 ? 'cuarto creciente' : f < .47 ? 'gibosa creciente' : f < .53 ? 'llena' : f < .72 ? 'gibosa menguante' : f < .78 ? 'cuarto menguante' : 'menguante';
  return { luz, n, f };
}
const momento = t => { const s = SOL[diaDe(t)]; return t < s.alba || t > s.noche ? 'noche' : t < s.dia ? 'alba' : t < s.tarde ? 'día' : 'ocaso'; };

/* ---------- Marea ---------- */
const T = [[5 - 372, 4.3, 1], ...D.tides]; { const u = T[T.length - 1]; while (T[T.length - 1][0] < 7 * 1440 + 400) { const a = T[T.length - 2], z = T[T.length - 1]; T.push([z[0] + 373, a[1], a[2]]); } }
function marea(t) {
  let i = 1; while (i < T.length - 1 && T[i][0] < t) i++;
  const a = T[i - 1], b = T[i], k = (t - a[0]) / (b[0] - a[0]);
  return { h: lerp(a[1], b[1], (1 - Math.cos(Math.PI * k)) / 2), ritmo: Math.sin(Math.PI * k), sube: b[2] === 1, prox: b, ant: a, k, rango: Math.abs(b[1] - a[1]), parada: Math.min(t - a[0], b[0] - t) < 20 };
}
function coef(t) {
  const A = T.map((v, i) => [v, i]).filter(([v]) => v[2] === 1);
  const R = A.map(([v, i]) => v[1] - ((T[i - 1] || T[i + 1])[1] + (T[i + 1] || T[i - 1])[1]) / 2);
  let j = 0; A.forEach(([v], i) => { if (Math.abs(v[0] - t) < Math.abs(A[j][0][0] - t)) j = i; });
  const c = Math.round(100 * ((R[j - 1] ?? R[j]) + 2 * R[j] + (R[j + 1] ?? R[j])) / 4 / 3.71 / 5) * 5;
  return { c, n: c < 45 ? 'muy muerta' : c < 70 ? 'muerta' : c < 95 ? 'viva' : 'muy viva' };
}

/* ---------- Tiempo y mar ---------- */
const RUMBO = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const rumbo = g => RUMBO[Math.round(g / 45) % 8];
const en = (a, t) => { const x = clamp(t / 60, 0, a.length - 1.001), i = x | 0; return lerp(a[i], a[i + 1], x - i); };
const enDir = (a, t) => a[Math.round(clamp(t / 60, 0, a.length - 1))];
const S = { t: AHORA, modo: 'claro', estado: 'normal', especie: 'lubina', desde: 'costa', capas: { indice: true, fondo: true, corriente: false, nombres: true }, sel: 0, hoja: 'baja' };
/* En "normal" las olas reales de la muestra se reducen al 42 %; en "temporal" van tal cual. */
function mar(t) {
  const m = D.met, k = S.estado === 'temporal' ? 1 : .42;
  return { hs: en(m.hs, t) * k, tp: en(m.tp, t), dw: enDir(m.dw, t), sst: en(m.sst, t), cu: en(m.cu, t), cd: enDir(m.cd, t), w: en(m.w, t), wd: enDir(m.wd, t), g: en(m.g, t), p: en(m.p, t), nube: en(m.cl, t) };
}
const LIM = { costa: { ojo: 1.5, no: 2, racha: 65 }, barco: { ojo: 1.2, no: 1.8, racha: 45 } };
function seguridad(t) {
  const m = mar(t), l = LIM[S.desde];
  if (m.hs >= l.no) return { n: 2, por: 'olas' }; if (m.g >= l.racha) return { n: 2, por: 'rachas' };
  return m.hs >= l.ojo || m.g >= l.racha * .8 ? { n: 1 } : { n: 0 };
}
const HORIZONTE_OFF = 2 * 1440 + 6 * 60; // en "sin conexión" lo descargado llega hasta aquí
const sinDatos = t => S.estado === 'offline' && t > HORIZONTE_OFF;
function confianza(t) {
  if (sinDatos(t)) return { n: 0, w: 'ninguna', c: 'La previsión descargada termina antes de esta hora.' };
  if (S.estado === 'incierto') return { n: 1, w: 'muy baja', c: 'Faltan la corriente y el tipo de fondo, y el viento es de hace 14 h.', corta: 'faltan corriente y fondo' };
  const h = (t - AHORA) / 60;
  if (h > 84) return { n: 2, w: 'baja', c: `Es una previsión a ${Math.round(h / 24)} días.`, corta: `previsión a ${Math.round(h / 24)} días` };
  return { n: 3, w: 'media', c: 'El oleaje se calcula en un punto a 15 km, no en esta roca.', corta: 'oleaje calculado a 15 km' };
}

/* ---------- Índice ---------- */
const ESP = {
  lubina: { n: 'Lubina', pl: 'la lubina', prof: [1, 14], ola: [.7, 1.6], luz: { noche: .5, alba: .96, 'día': .46, ocaso: 1 }, temp: [12, 22] },
  sargo: { n: 'Sargo', pl: 'el sargo', prof: [1, 11], ola: [.9, 1.8], luz: { noche: .4, alba: .95, 'día': .66, ocaso: 1 }, temp: [13, 21] },
  calamar: { n: 'Calamar', pl: 'el calamar', prof: [6, 40], ola: [0, .8], luz: { noche: .75, alba: .85, 'día': .28, ocaso: 1 }, temp: [12, 20] },
};
const PESO = { oleaje: .2, luz: .2, marea: .16, prof: .14, relieve: .2, viento: .1, temp: .05, luna: .03 };
const curva = (v, a, b, s) => v < a ? Math.max(.05, 1 - (a - v) / s) : v > b ? Math.max(.05, 1 - (v - b) / (s * 1.4)) : 1;
const inflar = async b64 => new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const GR = { w: D.w, h: D.h, W: D.hw, H: D.hh };
async function cargar() {
  const [z, d, az, sl] = await Promise.all([D.z, D.d, D.az, D.sl].map(inflar));
  const q = new Int16Array(z.buffer); GR.z = new Float32Array(q.length);
  for (let y = 0; y < D.h; y++) for (let x = 0, a = 0; x < D.w; x++) { a = (a + q[y * D.w + x]) << 16 >> 16; GR.z[y * D.w + x] = a / 2; }
  GR.d = d; GR.az = az; GR.sl = sl;
}
const LUZW = t => { // luz continua, sin saltos al arrastrar
  const s = sol(t).alt, L = ESP[S.especie].luz, cre = Math.exp(-(((s - 1) / 9) ** 2));
  const base = lerp(L.noche, L['día'], suave(-6, 8, s)); return base + (Math.max(L.alba, L.ocaso) - base) * cre * (sol(t).sube ? L.alba : 1);
};
function comunes(t) {
  const m = mar(t), ma = marea(t), e = ESP[S.especie];
  const incluye = S.estado !== 'incierto';
  return { m, ma, e, luz: LUZW(t), marea: (ma.sube ? .42 : .34) + .58 * ma.ritmo, temp: curva(m.sst, ...e.temp, 5), luna: .8, incluye };
}
function parciales(c, p) {
  const ex = Math.cos((p.az - c.m.dw) * RAD), v = Math.cos((p.az - c.m.wd) * RAD);
  const f = {
    oleaje: curva(c.m.hs * (.72 + .28 * Math.max(0, ex)), ...c.e.ola, 1.1), luz: c.luz, marea: c.marea,
    prof: curva(p.prof, ...(S.desde === 'barco' ? [c.e.prof[0] + 6, c.e.prof[1] + 22] : c.e.prof), 14),
    relieve: .34 + .66 * Math.min(1, p.sl * 1.15), viento: clamp(1 - Math.max(0, c.m.w - 14) / 45 - (v > .4 ? .06 : 0), .1, 1), temp: c.temp, luna: c.luna,
  };
  return { f, ex, vt: v };
}
function media(f) { let s = 0, w = 0; for (const k in PESO) { s += PESO[k] * Math.log(f[k]); w += PESO[k]; } return Math.exp(1.55 * s / w); }
const alcance = d => S.desde === 'costa' ? 1 - .75 * suave(250, 1500, d) : suave(100, 500, d) * (1 - .5 * suave(5000, 9000, d));
const calidad = v => v >= 80 ? 'Muy buenas condiciones' : v >= 65 ? 'Buenas condiciones' : v >= 50 ? 'Condiciones normales' : v >= 35 ? 'Condiciones flojas' : 'Malas condiciones';
const relViento = v => v > .5 ? 'de mar' : v < -.5 ? 'de tierra' : 'cruzado';

/* ---------- Zonas ---------- */
const ZONAS = [['Punta Roncadoira', -7.524, 43.737], ['Punta de Morás', -7.467, 43.7235], ['Cabo de San Cibrao', -7.434, 43.7015], ['Punta do Faro', -7.584, 43.7125], ['Cabo Burela', -7.357, 43.6715]];
const XY = (lo, la) => [(lo - D.ext[0]) * D.k[0], (D.ext[3] - la) * D.k[1]];
const cs = [D.k[0] / 960, D.k[1] / 960];
function punto(x, y, nombre) {
  const X = clamp(x / cs[0] | 0, 0, D.w - 1), Y = clamp(y / cs[1] | 0, 0, D.h - 1), i = (Y >> 1) * GR.W + (X >> 1);
  return { nombre, x, y, z: GR.z[Y * D.w + X], sl: GR.sl[i] / 255, az: GR.az[i] / 255 * 360, d: GR.d[i] * 25 };
}
let SPOTS = [];
function zonas() { // en barco la zona se mide mar adentro, a más de 600 m de la costa
  const mb = S.desde === 'barco', R = mb ? 16 : 7, dmin = mb ? 600 : 75;
  SPOTS = ZONAS.map(([n, lo, la]) => {
    const [x, y] = XY(lo, la); let best = null, bd = 1e9;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const p = punto(x + dx * cs[0], y + dy * cs[1], n); if (p.z < -3 && p.d >= dmin) { const q = Math.hypot(dx * cs[0], dy * cs[1]); if (q < bd) { bd = q; best = p; } } }
    return best;
  });
}
function indice(p, t) {
  const c = comunes(t), prof = -p.z + marea(t).h, r = parciales(c, { ...p, prof });
  return { v: Math.round(100 * media(r.f) * alcance(p.d)), prof, c, ...r };
}
/* Mejor ventana del día: de 2 a 3 h, sin aviso de mar y con motivo (R3). */
const memo = new Map();
function ventana(p, d) {
  const k = [p.nombre, p.x | 0, d, S.estado, S.especie, S.desde].join(); if (memo.has(k)) return memo.get(k);
  const a = [], ini = Math.max(d * 1440, d === 0 ? Math.ceil(AHORA / 30) * 30 : 0);
  for (let t = ini; t <= (d + 1) * 1440; t += 30) a.push({ t, v: indice(p, t).v, ok: seguridad(t).n < 2 && !sinDatos(t) });
  let b = null;
  for (let i = 0; i + 4 < a.length; i++) { const w = a.slice(i, i + 5); if (w.every(q => q.ok)) { const v = w.reduce((s, q) => s + q.v, 0) / 5; if (!b || v > b.v) b = { v, a: w[0].t, b: w[4].t, i }; } }
  if (b) { const n = a[b.i + 5]; if (n && n.ok && n.v >= b.v - 2) b.b = n.t; b.v = Math.max(...a.filter(q => q.t >= b.a && q.t <= b.b).map(q => q.v)); const s = a.map(q => q.v).sort((x, y) => x - y); b.plana = b.v - s[s.length >> 1] < 6 && a.length > 12; }
  memo.set(k, b); return b;
}
function mejor(d) {
  const r = SPOTS.map((p, i) => ({ p, i, w: ventana(p, d) })).filter(q => q.w).sort((x, y) => y.w.v - x.w.v);
  return r[0] || null;
}
