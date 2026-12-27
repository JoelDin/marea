'use strict';
/* Marea, prototipo B. Un solo reloj (S.t, minutos desde el 27-12-2026 00:00 hora local)
   mueve mapa, mira de marea, regla y lecturas. */
const $ = s => document.querySelector(s), app = $('#app'), root = document.documentElement;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, k) => a + (b - a) * k;
const T1 = 10080, AHORA = 14 * 60 + 20, FIN_OFF = 3 * 1440, D0 = Date.UTC(2026, 11, 26, 23);
const LAT = 43.73, LON = -7.48;
const quieto = matchMedia('(prefers-reduced-motion:reduce)');
const ancho = () => innerWidth >= 1100, tablet = () => innerWidth >= 700;
const q = new URLSearchParams(location.search);
const S = { t: AHORA, sel: 0, punto: null, hoja: 'baja', tema: 'claro', estado: 'normal', modo: 'costa', especie: 'lubina', capa: 'indice', panel: true };
try { const g = JSON.parse(localStorage.mareaB || '{}'); for (const k of ['tema', 'modo', 'especie', 'capa']) if (g[k]) S[k] = g[k]; } catch (e) { }
for (const k of ['tema', 'estado', 'modo', 'especie', 'capa', 'hoja']) if (q.get(k)) S[k] = q.get(k);
if (q.get('t')) S.t = clamp(+q.get('t'), 0, T1);
const guarda = () => { try { localStorage.mareaB = JSON.stringify({ tema: S.tema, modo: S.modo, especie: S.especie, capa: S.capa }); } catch (e) { } };

/* ---------- Formatos ---------- */
const nf = (x, d = 1) => x.toFixed(d).replace('.', ',');
const p2 = n => String(n).padStart(2, '0');
const hhmm = t => { t = Math.round(t); return p2(Math.floor((((t % 1440) + 1440) % 1440) / 60)) + ':' + p2(((t % 60) + 60) % 60); };
const DS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], DC = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const dia = t => clamp(Math.floor(t / 1440), 0, 6);
const fecha = d => d < 5 ? `${27 + d} dic` : `${d - 4} ene`;
const diaTxt = d => d === 0 ? 'hoy' : d === 1 ? 'mañana' : `${DS[d % 7]} ${d < 5 ? 27 + d : d - 4}`;
const dura = m => { m = Math.round(m); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + m % 60 + ' min' : ''}`; };
const RUM = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const rumbo = d => RUM[Math.round(d / 22.5) % 16];
const ico = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;

/* ---------- Marea ---------- */
const EX = [[-345, 4, 1], ...DATA.tide, [T1 + 65, 3.2, 1]];
function marea(t) {
  let i = 0; while (i < EX.length - 2 && t >= EX[i + 1][0]) i++;
  const a = EX[i], b = EX[i + 1], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  return { h: a[1] + (b[1] - a[1]) * (1 - Math.cos(Math.PI * k)) / 2, sube: b[1] > a[1], v: Math.sin(Math.PI * k) * Math.abs(b[1] - a[1]) / (b[0] - a[0]) * 60 * Math.PI / 2, sig: b, ant: a, falta: b[0] - t, desde: t - a[0] };
}
function mareaTxt(t) {
  const m = marea(t), q = m.sig[2] ? 'pleamar' : 'bajamar';
  if (m.falta < 20) return { a: 'Marea parada', b: `${q} a las ${hhmm(m.sig[0])}`, m };
  if (m.desde < 20) return { a: 'Marea parada', b: `${m.ant[2] ? 'pleamar' : 'bajamar'} a las ${hhmm(m.ant[0])}`, m };
  return { a: m.sube ? 'Marea subiendo' : 'Marea bajando', b: `${q} ${hhmm(m.sig[0])}, en ${dura(m.falta)}`, m };
}
function coef(d) { // R5: amplitud suavizada / U(Foz) = 3,71 m
  const R = []; EX.forEach((e, i) => { if (e[2] && i && i < EX.length - 1) R.push({ t: e[0], r: e[1] - (EX[i - 1][1] + EX[i + 1][1]) / 2 }); });
  const c = R.map((x, i) => ({ t: x.t, c: 100 * ((R[i - 1] || x).r + 2 * x.r + (R[i + 1] || x).r) / 4 / 3.71 })).filter(x => dia(x.t) === d);
  const v = Math.round(c.reduce((a, x) => a + x.c, 0) / c.length / 5) * 5;
  return { v, n: v < 45 ? 'marea muy muerta' : v < 70 ? 'marea muerta' : v < 95 ? 'marea viva' : 'marea muy viva' };
}
/* ---------- Sol y luna ---------- */
const rad = Math.PI / 180;
function solAlt(t) {
  const n = (D0 + t * 6e4) / 864e5 - 10957.5, L = 280.46 + .9856474 * n, g = (357.528 + .9856003 * n) * rad;
  const l = (L + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), de = Math.asin(Math.sin(e) * Math.sin(l));
  const ha = ((280.46062 + 360.9856474 * n + LON) % 360) * rad - ra;
  return Math.asin(Math.sin(LAT * rad) * Math.sin(de) + Math.cos(LAT * rad) * Math.cos(de) * Math.cos(ha)) / rad;
}
const SOL = [...Array(7)].map((_, d) => { const o = {}; for (let m = 1; m < 1440; m++) { const a = solAlt(d * 1440 + m - 1), b = solAlt(d * 1440 + m); if (a < -.833 && b >= -.833) o.orto = d * 1440 + m; if (a >= -.833 && b < -.833) o.ocaso = d * 1440 + m; if (a < -6 && b >= -6) o.alba = d * 1440 + m; if (a >= -6 && b < -6) o.noche = d * 1440 + m; } return o; });
function luna(t) { const e = ((D0 + t * 6e4 - Date.UTC(2026, 11, 24, 1, 28)) / 864e5 / 29.530589 + .5) % 1; return { e, il: Math.round((1 - Math.cos(2 * Math.PI * e)) * 50), n: e < .53 && e > .47 ? 'Luna llena' : e > .72 && e < .78 ? 'Cuarto menguante' : e >= .5 ? 'Menguante' : 'Creciente' }; }

/* ---------- Previsión ---------- */
const FC = DATA.fc;
function en(k, t) { const x = clamp(t / 60, 0, 168), i = Math.floor(x), f = x - i, a = FC[k][i], b = FC[k][i + 1]; if ('hd wd cd'.includes(k)) return (a + (((b - a + 540) % 360) - 180) * f + 360) % 360; return a + (b - a) * f; }
function cond(t) {
  const real = S.estado === 'peligro'; // "Mar peligrosa" usa la previsión real; el resto, olas y viento reducidos
  return { hs: en('hs', t) * (real ? 1 : .42), tp: en('tp', t) * (real ? 1 : .86), hd: en('hd', t), sst: en('sst', t), cv: en('cv', t) / 3.6, cd: en('cd', t), ws: en('ws', t) * (real ? 1 : .6), wg: en('wg', t) * (real ? 1 : .6), wd: en('wd', t), pr: en('pr', t), ta: en('ta', t), nub: en('cc', t) };
}
const sinDatos = t => S.estado === 'offline' && t >= FIN_OFF;
const LIM = { costa: { h: 2, g: 50, n: 'desde roca' }, barco: { h: 1.5, g: 38, n: 'en barco' } };
function peligro(t) { if (sinDatos(t)) return null; const c = cond(t), l = LIM[S.modo], a = c.hs >= l.h, b = c.wg >= l.g; return a || b ? { ola: a, racha: b, c } : null; }

/* ---------- Índice (ilustrativo): media geométrica ponderada ---------- */
const ESP = {
  todas: ['Cualquier especie', 1, 12, 20, .8, .5], lubina: ['Lubina', 1.25, 7, 13, .75, .6], dorada: ['Dorada', .6, 12, 14, .7, .3], sargo: ['Sargo', 1, 6, 10, .7, .8], maragota: ['Maragota', .5, 12, 14, .3, .9], caballa: ['Caballa', .6, 30, 26, .5, .2], jurel: ['Jurel', .7, 25, 24, .8, .2], abadejo: ['Abadejo', .9, 26, 20, .8, .9], congrio: ['Congrio', .8, 22, 22, 1, .9], calamar: ['Calamar', .5, 16, 14, 1, .3], pulpo: ['Pulpo', .5, 15, 16, .6, .8]
};
const GAMA = 1.9; // abre el recorrido de la media geométrica
const PESO = { ola: .26, prof: .17, marea: .15, luz: .14, fondo: .11, viento: .09, temp: .08 };
const fOla = h => { const x = Math.log(Math.max(h, .05) / ESP[S.especie][1]); return clamp(Math.exp(-x * x / .75), .06, 1); };
const fProf = d => { const [, , o, s] = ESP[S.especie], x = Math.max(0, Math.abs(d - o) - s * .35) / s; return clamp(Math.exp(-x * x * .9), .03, 1); };
const fFondo = s => 1 - ESP[S.especie][5] * (1 - s) * .55;
const fMarea = t => { const m = marea(t); return .5 + .5 * clamp(m.v / .95, 0, 1) * (m.sube ? 1 : .93); };
const fLuz = t => { const a = solAlt(t), n = ESP[S.especie][4]; return a > 0 ? lerp(1, .56, clamp(a / 9, 0, 1)) : lerp(1, n, clamp((-a - 7) / 6, 0, 1)); };
const fViento = w => clamp(1 - Math.abs(w - 14) / 60, .4, 1);
function tiempo(t) { // parte común a todo el mapa
  const c = cond(t), P = PESO, baja = S.estado === 'baja', tot = baja ? 1 - P.temp : 1;
  return { c, tot, k: Math.exp(GAMA * (P.marea * Math.log(fMarea(t)) + P.luz * Math.log(fLuz(t)) + P.viento * Math.log(fViento(c.ws)) + (baja ? 0 : P.temp * Math.log(.95))) / tot) };
}
const b64 = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++)a[i] = b.charCodeAt(i); return a; };
const G = DATA.grid; for (const k of ['dep', 'depf', 'st', 'ex', 'cd']) G[k] = b64(G[k]);
const celda = (x, y) => clamp(Math.round(y / G.s), 0, G.h - 1) * G.w + clamp(Math.round(x / G.s), 0, G.w - 1);
const profEn = i => G.depf[i] < 250 ? G.depf[i] / 10 : G.dep[i];
const local = ex => .3 + .7 * ex;
function sitioEn(x, y) { const i = celda(x, y); return { i, dep: profEn(i), st: G.st[i] / 255, ex: G.ex[i] / 255 }; }
DATA.spots = DATA.spots.filter(s => s.n !== 'Cabo Burela'); // queda a más de 10 km de Xove
DATA.spots.forEach(s => { // celda de lance: unos 200 m mar adentro
  Object.assign(s, sitioEn(s.x + Math.sin(s.b * rad) * 200, s.y - Math.cos(s.b * rad) * 200));
});
function indice(s, t, T = tiempo(t)) { if (sinDatos(t)) return null; const P = PESO, h = T.c.hs * local(s.ex); return Math.round(100 * T.k * Math.exp(GAMA * (P.ola * Math.log(fOla(h)) + P.prof * Math.log(fProf(s.dep + marea(t).h)) + P.fondo * Math.log(fFondo(s.st))) / T.tot)); }
function ranking(t) { const T = tiempo(t); return DATA.spots.map((s, i) => ({ s, i, v: indice(s, t, T) })).sort((a, b) => b.v - a.v); }
function confianza(t) {
  const d = Math.floor(t / 1440), por = ['el modelo de olas queda a 17 km de la costa']; let v = .66 - .075 * d;
  if (d >= 3) por.unshift(`es una previsión a ${d} días`);
  if (S.estado === 'baja') { v -= .34; por.unshift('falta la temperatura del agua', 'falta la corriente'); }
  if (S.estado === 'offline') { v -= .1; por.unshift('la previsión es de hace 15 h'); }
  return { n: v >= .68 ? 3 : v >= .38 ? 2 : 1, v, por };
}
const CN = ['', 'baja', 'media', 'alta'];
const pips = n => `<span class="pips" aria-hidden="true">${[1, 2, 3].map(i => `<u class="${i <= n ? 'on' : ''}"></u>`).join('')}</span>`;

/* Mejor ventana de cada día: de 1 a 3 h, con motivo */
let VEN = {};
function ventana(d, sitio) {
  const key = [d, sitio ?? '*', S.estado, S.modo, S.especie, S.punto && sitio === 'p' ? S.punto.x : ''].join(); if (VEN[key] !== undefined) return VEN[key];
  let best = null, min = 101, vet = 0, n = 0; const F = [];
  for (let t = d * 1440; t < (d + 1) * 1440; t += 15) {
    if (d === 0 && t < AHORA) continue; const hd = t % 1440; if (hd < 360 || hd > 1380) continue; n++; // de 6:00 a 23:00
    if (sinDatos(t)) { F.push(null); continue; } if (peligro(t)) { vet++; F.push(null); continue; }
    let v, i; if (sitio === undefined) { const r = ranking(t)[0]; v = r.v; i = r.i; } else { v = indice(sitio === 'p' ? S.punto : DATA.spots[sitio], t); i = sitio; }
    F.push({ t, v, i }); min = Math.min(min, v); if (!best || v > best.v) best = F[F.length - 1];
  }
  let r = null;
  if (best) { let a = F.indexOf(best), b = a, i = a; const ok = k => F[k] && F[k].v >= best.v - 5; while (b - a < 10) { const l = ok(a - 1) ? F[a - 1].v : -1, u = ok(b + 1) ? F[b + 1].v : -1; if (l < 0 && u < 0) break; l > u ? a-- : b++; } while (b - a < 4) { if (F[b + 1]) b++; else if (F[a - 1]) a--; else break; } r = { a: F[a].t, b: F[b].t, t: F[i].t, v: best.v, i: best.i, plana: best.v - min < 6 }; if (r.b - r.a < 60) r = null; }
  return VEN[key] = r || { nada: 1, vet: vet > 0 };
}
function motivo(t) {
  const m = marea(t), a = solAlt(t), c = cond(t);
  const fase = m.v > .35 ? (m.sube ? 'Marea subiendo' : 'Marea bajando') : (m.falta < m.desde ? m.sig[2] : m.ant[2]) ? 'Pleamar' : 'Bajamar', s = SOL[dia(t)];
  const luz = Math.abs(t - s.ocaso) < 75 ? ' al anochecer' : Math.abs(t - s.orto) < 75 ? ' al amanecer' : a < -8 ? ' de noche' : '';
  return `${fase}${luz}, con olas de ${nf(c.hs)}\u00a0m.`;
}

/* ---------- Color: rampas en OKLCH, luminosidad monótona ---------- */
function oklch(L, C, h) { const a = C * Math.cos(h * rad), b = C * Math.sin(h * rad), l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3; return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s].map(v => Math.round(255 * clamp(v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055, 0, 1))); }
const RAMPA = {
  claro: k => oklch(lerp(.88, .34, k), lerp(.1, .085, k) + .05 * Math.sin(Math.PI * k), lerp(112, 158, k)),
  oscuro: k => oklch(lerp(.34, .95, k), lerp(.05, .17, k), lerp(185, 118, k)),
  rojo: k => [Math.round(lerp(64, 214, k)), Math.round(18 * k * k), Math.round(10 * k * k)]
};
let RAMP = [], V = {};
const norma = v => clamp((v - 20) / 70, 0, 1);
function tema() {
  root.dataset.tema = S.tema; const cs = getComputedStyle(root);
  for (const k of ['esfera', 'esfera2', 'tinta', 'tinta2', 'raya', 'raya2', 'borde', 'agua', 'agua2', 'sobreagua', 'agua-pas', 'aguja', 'aguja-t', 'peligro', 'sobrepeligro', 'noche', 'mar', 'tierra', 'tierra-raya', 'topo', 'iso', 'halo']) V[k] = cs.getPropertyValue('--' + k).trim();
  RAMP = [...Array(256)].map((_, i) => RAMPA[S.tema](i / 255));
  const sig = { claro: ['oscuro', 'oscura'], oscuro: ['rojo', 'roja de noche'], rojo: ['claro', 'clara'] }[S.tema];
  $('#b-tema').innerHTML = ico(S.tema); $('#b-tema').setAttribute('aria-label', `Pantalla ${{ claro: 'clara', oscuro: 'oscura', rojo: 'roja' }[S.tema]}. Cambiar a pantalla ${sig[1]}`); $('#b-tema').dataset.sig = sig[0];
  document.querySelectorAll('[name=tema]').forEach(r => r.checked = r.value === S.tema);
}
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/* ---------- Lienzos ---------- */
const DPR = Math.min(devicePixelRatio || 1, 2);
function lienzo(c, w, h) { w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const W = Math.round(w * DPR), H = Math.round(h * DPR); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = w + 'px'; c.style.height = h + 'px'; } const x = c.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, 0, 0); return x; }
const mapa = $('#mapa'), campo = document.createElement('canvas'); campo.width = G.w; campo.height = G.h;
const cx2 = campo.getContext('2d'), img = cx2.createImageData(G.w, G.h), SC = new Float32Array(G.w * G.h);
const camino = (r, cierra) => { const p = new Path2D(); for (const a of r) { p.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2)p.lineTo(a[i], a[i + 1]); if (cierra) p.closePath(); } return p; };
const TIERRA = camino(DATA.land, true), ISO = Object.entries(DATA.iso).map(([k, v]) => ({ k: +k, p: camino(v), v }));
/* rótulos de isóbata, colocados una vez */
const ROT = []; for (const o of ISO) for (const a of o.v) { let ac = 1400; for (let i = 2; i < a.length - 2; i += 2) { const dx = a[i] - a[i - 2], dy = a[i + 1] - a[i - 1]; ac += Math.hypot(dx, dy); if (ac > 4600) { ac = 0; let r = Math.atan2(a[i + 3] - a[i - 1], a[i + 2] - a[i - 2]); if (r > Math.PI / 2) r -= Math.PI; if (r < -Math.PI / 2) r += Math.PI; ROT.push([a[i], a[i + 1], r, o.k]); } } }

const vista = { x: 17600, y: 15000, s: .034, ini: 0 };
let zona = { l: 0, t: 0, r: 0, b: 0 };
function medidas() {
  const st = getComputedStyle(app), px = n => parseFloat(st.getPropertyValue(n)) || 0;
  const A = ancho(), m = px('--muelle'), h = S._h || 0, mi = px('--mira');
  zona = { l: mi, t: A ? 0 : px('--placa'), r: innerWidth - (A && S.panel ? 440 : 0), b: innerHeight - m - (A ? 0 : h), mi, m, placa: px('--placa') };
}
const centro = () => [(zona.l + zona.r) / 2, ((ancho() ? zona.placa * .45 : zona.t) + zona.b) / 2];
const aPx = (x, y) => { const c = centro(); return [(x - vista.x) * vista.s + c[0], (y - vista.y) * vista.s + c[1]]; };
const aM = (px, py) => { const c = centro(); return [(px - c[0]) / vista.s + vista.x, (py - c[1]) / vista.s + vista.y]; };
function encuadra() {
  const w = zona.r - zona.l, h = zona.b - zona.t; const s = Math.min(w / 11000, h / 6500);
  vista.s = clamp(s, .02, .074); vista.x = 18500; vista.y = 14200; S.mov = false; acota();
}
function acota() {
  const c = centro(); vista.s = clamp(vista.s, Math.max(innerWidth / DATA.w, innerHeight / DATA.h, .024), .3);
  vista.x = clamp(vista.x, c[0] / vista.s, DATA.w - (innerWidth - c[0]) / vista.s); vista.y = clamp(vista.y, c[1] / vista.s, DATA.h - (innerHeight - c[1]) / vista.s);
}
function calculaCampo() {
  const t = S.t, nd = sinDatos(t); if (nd) { SC.fill(0); img.data.fill(0); cx2.putImageData(img, 0, 0); return; }
  const T = tiempo(t), P = PESO, h = marea(t).h, LE = new Float32Array(256), LF = new Float32Array(256), LD = new Float32Array(256), LS = new Float32Array(256);
  for (let i = 0; i < 256; i++) { LE[i] = fOla(T.c.hs * local(i / 255)) ** (GAMA * P.ola / T.tot); LF[i] = fProf(i / 10 + h) ** (GAMA * P.prof / T.tot); LD[i] = fProf(i + h) ** (GAMA * P.prof / T.tot); LS[i] = fFondo(i / 255) ** (GAMA * P.fondo / T.tot); }
  const k = T.k * 100, d = img.data, gris = peligro(t);
  for (let i = 0, j = 0; i < SC.length; i++, j += 4) {
    const de = G.depf[i], lejos = 1 - clamp((G.dep[i] - 24) / 34, 0, 1), v = k * LE[G.ex[i]] * (de < 250 ? LF[de] : LD[G.dep[i]]) * LS[G.st[i]]; SC[i] = v * lejos;
    const c = RAMP[Math.round(norma(v) * 255)]; d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = 255 * clamp(lejos * 1.6, 0, 1);
  }
  cx2.putImageData(img, 0, 0);
}
const PASO = 6;
const grosor = v => { const k = clamp((v - 28) / 60, 0, 1); return k <= 0 ? 0 : .7 + k * 4.5; };
function muestra(x, y) { x = clamp(x / G.s, 0, G.w - 1.01); y = clamp(y / G.s, 0, G.h - 1.01); const i = x | 0, j = y | 0, f = x - i, g = y - j, o = j * G.w + i; return (SC[o] * (1 - f) + SC[o + 1] * f) * (1 - g) + (SC[o + G.w] * (1 - f) + SC[o + G.w + 1] * f) * g; }
const NIV = 14; // tonos de línea: un trazo por tono evita componer un segundo lienzo
function trama(x) { // líneas grabadas: más gruesas cuanto mayor es el índice
  const P = [...Array(NIV)].map(() => new Path2D()), [ox, oy] = aM(0, 0), s = vista.s, dx = 7, baja = confianza(S.t).n === 1, fase = zona.t - ((((oy * s + zona.t) % PASO) + PASO) % PASO), x0 = zona.l - ((((ox * s + zona.l) % 28) + 28) % 28);
  for (let y = fase; y < zona.b + PASO; y += PASO) {
    const my = oy + y / s; if (my < 0 || my > DATA.h) continue; const n = Math.round((my * s) / PASO) % 2 * 2; let a = null, pg = 0, lv = -1;
    for (let X = x0, i = 0; X <= zona.r + dx; X += dx, i++) {
      const v = muestra(ox + X / s, my), g = baja && (i + n) % 4 === 3 ? 0 : grosor(v) / 2, l = g ? Math.min(NIV - 1, Math.floor(norma(v) * NIV)) : -1;
      if (a !== null && g && pg) { const p = P[lv]; p.moveTo(a, y - pg); p.lineTo(X + .3, y - g); p.lineTo(X + .3, y + g); p.lineTo(a, y + pg); p.closePath(); }
      a = g ? X : null; pg = g; lv = l;
    }
  }
  P.forEach((p, k) => { x.fillStyle = rgb(RAMP[Math.round((k + .5) / NIV * 255)]); x.fill(p); });
}
const fijo = document.createElement('canvas'); let fijoK = '';
function capaFija(W, H, vet, ox, oy) { // isóbatas y tierra: solo se redibujan si cambia la vista
  const s = vista.s, k = [W, H, vet, ox, oy, s, S.tema].join(); if (k === fijoK) return fijo; fijoK = k; const x = lienzo(fijo, W, H); x.clearRect(0, 0, W, H); x.setTransform(DPR * s, 0, 0, DPR * s, -ox * s * DPR, -oy * s * DPR);
  for (const o of ISO) { x.lineWidth = (o.k === 10 || o.k === 50 || o.k === 100 ? 1.5 : .9) / s; x.strokeStyle = V.iso; x.stroke(o.p); }
  x.fillStyle = V.tierra; x.fill(TIERRA); x.lineJoin = 'round';
  if (vet) { x.strokeStyle = V.peligro; x.lineWidth = 13 / s; x.stroke(TIERRA); x.fill(TIERRA); } // borde de peligro
  x.lineWidth = 1.8 / s; x.strokeStyle = V['tierra-raya']; x.stroke(TIERRA); return fijo;
}
function pintaMapa() {
  const W = innerWidth, H = innerHeight, x = lienzo(mapa, W, H), s = vista.s, [ox, oy] = aM(0, 0), vet = !!peligro(S.t);
  x.fillStyle = V.mar; x.fillRect(0, 0, W, H);
  const mundo = c => c.setTransform(DPR * s, 0, 0, DPR * s, -ox * s * DPR, -oy * s * DPR), plano = c => c.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (S.capa === 'prof') { mundo(x); x.imageSmoothingEnabled = true; x.drawImage(tinteProf(), -G.s / 2, -G.s / 2, G.w * G.s, G.h * G.s); plano(x); }
  else if (!sinDatos(S.t)) { x.globalAlpha = vet ? .1 : S.tema === 'claro' ? .3 : .26; mundo(x); x.drawImage(campo, -G.s / 2, -G.s / 2, G.w * G.s, G.h * G.s); plano(x); x.globalAlpha = 1; if (!vet) trama(x); }
  x.drawImage(capaFija(W, H, vet, ox, oy), 0, 0, W, H);
  // rótulos
  const tx = (t, X, Y, f, c, al = 'center') => { x.font = f; x.textAlign = al; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 4; x.strokeStyle = V.halo; x.strokeText(t, X, Y); x.fillStyle = c; x.fillText(t, X, Y); };
  const minK = s < .045 ? [10, 20, 50, 100] : [5, 10, 20, 30, 50, 75, 100, 125], ocup = [];
  for (const r of ROT) { if (!minK.includes(r[3])) continue; const [X, Y] = aPx(r[0], r[1]); if (X < zona.l + 60 || X > zona.r - 20 || Y < zona.t + 20 || Y > zona.b - 20 || ocup.some(o => Math.hypot(o[0] - X, o[1] - Y) < 70)) continue; if (CAJAS.some(b => X > b[0] - 14 && X < b[2] + 14 && Y > b[1] - 10 && Y < b[3] + 10)) continue; ocup.push([X, Y]); x.save(); x.translate(X, Y); x.rotate(r[2]); tx(r[3], 0, 0, '650 14px SofiaC', V.topo); x.restore(); }
  for (const l of DATA.places) {
    if (l.k === 'cape' || ['Vilachá', 'Celeiro'].includes(l.n) && s < .06 || l.k === 'island' && s < .055) continue; const [X, Y] = aPx(l.x, l.y), pu = l.k === 'town';
    if (X < zona.l + 30 || X > zona.r - 30 || CAJAS.some(b => X + 14 + l.n.length * 8 > b[0] && X - 6 < b[2] && Y > b[1] - 14 && Y < b[3] + 14)) continue;
    if (l.k === 'island') { tx(l.n, X, Y - 14, '600 14px SofiaC', V.topo); continue; }
    x.fillStyle = V.topo; x.fillRect(X - 3, Y - 3, 6, 6); x.font = (pu ? '750 18px' : '600 16px') + ' SofiaC'; x.lineWidth = 4; x.strokeStyle = V.tierra; x.textAlign = 'left'; x.textBaseline = 'middle'; x.lineJoin = 'round'; const n = l.n; x.strokeText(n, X + 8, Y); x.fillText(n, X + 8, Y);
  }
  if (S.punto) { const [X, Y] = aPx(S.punto.x, S.punto.y); x.strokeStyle = V.halo; x.lineWidth = 7; x.beginPath(); x.arc(X, Y, 11, 0, 7); x.stroke(); x.strokeStyle = V.aguja; x.lineWidth = 3; x.beginPath(); x.arc(X, Y, 11, 0, 7); x.moveTo(X, Y - 18); x.lineTo(X, Y - 5); x.moveTo(X, Y + 5); x.lineTo(X, Y + 18); x.moveTo(X - 18, Y); x.lineTo(X - 5, Y); x.moveTo(X + 5, Y); x.lineTo(X + 18, Y); x.stroke(); }
  escalaMapa(x, tx);
}
function escalaMapa(x, tx) {
  if (!tablet() || S.hoja !== 'baja' && !ancho()) return; const km = vista.s * 1000 > 90 ? .5 : vista.s * 1000 > 45 ? 1 : 2, w = km * 1000 * vista.s, X = zona.l + 102, Y = zona.b - 64;
  x.strokeStyle = V.halo; x.lineWidth = 6; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + w, Y); x.stroke(); x.strokeStyle = V.topo; x.lineWidth = 2; x.beginPath(); x.moveTo(X, Y - 5); x.lineTo(X, Y); x.lineTo(X + w, Y); x.lineTo(X + w, Y - 5); x.stroke(); tx(nf(km, km < 1 ? 1 : 0) + ' km', X + w + 8, Y - 1, '650 14px SofiaC', V.topo, 'left');
}
let TP = null, TPt = ''; function tinteProf() { if (TPt === S.tema) return TP; TPt = S.tema; TP = document.createElement('canvas'); TP.width = G.w; TP.height = G.h; const c = TP.getContext('2d'), im = c.createImageData(G.w, G.h); for (let i = 0; i < G.dep.length; i++) { const k = [5, 10, 20, 30, 50, 75, 100, 125].filter(z => profEn(i) >= z).length / 8; const c3 = S.tema === 'claro' ? oklch(lerp(.95, .62, k), .055, 228) : S.tema === 'oscuro' ? oklch(lerp(.5, .2, k), .06, 230) : [Math.round(lerp(125, 12, k)), 0, 0]; im.data.set([...c3, 255], i * 4); } c.putImageData(im, 0, 0); return TP; }

/* ---------- Marcas ---------- */
let CAJAS = [];
function marcas() {
  const nd = sinDatos(S.t), vet = !!peligro(S.t), rk = vet || nd ? DATA.spots.map((s, i) => ({ s, i, v: 0 })) : ranking(S.t), caja = $('#marcas'), n = tablet() ? 5 : 4; caja.className = confianza(S.t).n === 1 && !vet ? 'baja' : '';
  if (!caja.children.length) DATA.spots.forEach((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'marca'; b.onclick = () => { S.sel = i; S.punto = null; if (S.hoja === 'baja' && !ancho()) hoja('media'); else centra(); pide(); }; caja.append(b); });
  CAJAS = []; if (ancho()) CAJAS.push([zona.l, 0, zona.l + 540, zona.placa]); CAJAS.push(tablet() ? [zona.r - 66, zona.b - 240, zona.r, zona.b] : [zona.r - 124, zona.b - 62, zona.r, zona.b], [zona.l + 80, zona.b - (tablet() ? 80 : 56), zona.l + (tablet() ? 290 : 222), zona.b]); if (!ancho()) CAJAS.push([zona.r - 150, zona.t, zona.r, zona.t + 36]);
  const fl = yMira(marea(S.t).h); CAJAS.push([zona.l, fl - 20, zona.l + 88, fl + 20]);
  const vis = []; rk.forEach((r, o) => { const b = caja.children[r.i], sel = !S.punto && S.sel === r.i, ve = (o < n || sel); b.hidden = !ve; if (!ve) return; const [X, Y] = aPx(r.s.x, r.s.y); const f = X > zona.l + 12 && X < zona.r - 12 && Y > zona.t + 12 && Y < zona.b - 12; b.hidden = !f; if (f) { vis.push({ r, o, b, X, Y, sel }); CAJAS.push([X - 17, Y - 17, X + 17, Y + 17]); } });
  vis.sort((a, b) => (b.sel - a.sel) || a.o - b.o);
  for (const { r, o, b, X, Y, sel } of vis) {
    b.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; b.classList.toggle('primera', o === 0 && !vet && !nd); b.classList.toggle('vetada', vet); b.setAttribute('aria-pressed', sel);
    b.style.zIndex = sel ? 3 : o === 0 ? 2 : 1;
    const wn = r.s.n.length * 7.3 + (vet || nd ? 0 : 34), libre = (L) => L[0] > zona.l + 4 && L[2] < zona.r - 4 && !CAJAS.some(c => L[0] < c[2] && L[2] > c[0] && L[1] < c[3] && L[3] > c[1]);
    let lado = '', con = false; for (const [l, w, nom] of [['d', wn, 1], ['i', wn, 1], ['a', wn, 1], ['d', 26, 0], ['i', 26, 0], ['a', 26, 0]]) { if (!nom && (vet || nd)) break; const L = l === 'd' ? [X + 19, Y - 11, X + 21 + w, Y + 11] : l === 'i' ? [X - 21 - w, Y - 11, X - 19, Y + 11] : [X - w / 2, Y - 44, X + w / 2, Y - 21]; if (libre(L)) { lado = l; con = !!nom; CAJAS.push(L); break; } }
    const h = `<i>${vet ? '!' : nd ? '' : o + 1}</i>` + (lado ? `<span class="et ${lado}">${vet || nd ? '' : `<b>${r.v}</b>`}${con ? r.s.n : ''}</span>` : ''); if (b._h !== h) { b.innerHTML = h; b._h = h; }
    b.setAttribute('aria-label', vet ? `${r.s.n}: no recomendado, mar peligrosa` : nd ? `${r.s.n}: sin previsión` : `${o + 1}.º, ${r.s.n}, índice ${r.v} de 100`);
  }
}

/* ---------- Mira de marea: la regleta de puerto ---------- */
const mira = $('#mira'); const yMira = h => { const H = zona.b - (ancho() ? 0 : zona.t); return (ancho() ? 0 : zona.t) + H - 14 - (h / 4.7) * (H - 40); };
function pintaMira() {
  const m = marea(S.t), top = ancho() ? 0 : zona.t, H = zona.b - top, w = zona.mi, x = lienzo(mira, w + 100, Math.max(1, H)), y = h => yMira(h) - top; x.clearRect(0, 0, w + 100, H); if (H < 60) return;
  const L = y(m.h), g = tablet();
  const cara = (fondo, tinta) => { // graduación en decímetros, como una mira pintada
    x.fillStyle = fondo; x.fillRect(0, 0, w, H); x.fillStyle = tinta; const d = y(0) - y(.1);
    for (let i = 0; i < 47; i++) { const yy = y(i / 10); if (i % 2 === 0) x.fillRect(w - (i % 10 === 0 ? 14 : 14), yy - d, 14, d); }
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${g ? 34 : 25}px SofiaX`; for (let i = 0; i < 5; i++) if (H > 230 || i % 2 === 0) x.fillText(i, (w - 14) / 2, y(i) + (i ? 0 : -8)); x.font = '650 14px SofiaC';
  };
  cara(V.esfera, V.tinta); x.save(); x.beginPath(); x.rect(0, L, w, H); x.clip(); cara(V.agua, V.sobreagua); x.restore();
  x.fillStyle = V.raya; x.fillRect(w - 1, 0, 2, H);
  // próximas pleamar y bajamar
  const marcaH = (e) => { const yy = y(e[1]); if (Math.abs(yy - L) < 30) return; x.fillStyle = V.topo; x.fillRect(w, yy - 1, 10, 2.5); x.font = '700 15px SofiaC'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 4; x.strokeStyle = V.halo; const s = hhmm(e[0]); x.strokeText(s, w + 13, yy); x.fillText(s, w + 13, yy); };
  if (!(ancho() && y(m.sig[1]) < zona.placa + 16)) marcaH(m.sig);
  if (!ancho() || y(m.ant[1]) > zona.placa + 16) marcaH(m.ant);
  // línea de agua
  const f = g ? 26 : 23, a = g ? 88 : 74; x.fillStyle = V.agua; x.strokeStyle = V.esfera; x.lineWidth = 2; const X0 = w + 1;
  x.beginPath(); x.moveTo(0, L - 1.5); x.lineTo(X0, L - 1.5); x.lineTo(X0 + 8, L - f / 2 - 3); x.lineTo(X0 + a, L - f / 2 - 3); x.lineTo(X0 + a, L + f / 2 + 3); x.lineTo(X0 + 8, L + f / 2 + 3); x.lineTo(X0, L + 1.5); x.lineTo(0, L + 1.5); x.closePath(); x.stroke(); x.fill();
  x.fillStyle = V.sobreagua; x.font = `800 ${f}px SofiaX`; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(nf(m.h) + ' m', X0 + 13, L + 1);
  const px = X0 + a - 12; x.beginPath(); if (m.falta < 20 || m.desde < 20) x.rect(px - 6, L - 1.5, 12, 3); else if (m.sube) { x.moveTo(px, L - 7); x.lineTo(px + 6, L + 5); x.lineTo(px - 6, L + 5); } else { x.moveTo(px, L + 7); x.lineTo(px + 6, L - 5); x.lineTo(px - 6, L - 5); } x.fill();
}

/* ---------- Regla de tiempo: la escala corre bajo una aguja fija ---------- */
const regla = $('#regla'); const pxh = () => ancho() ? 30 : tablet() ? 30 : 23, agujaX = () => regla.clientWidth * (ancho() ? .3 : .38);
let RAY = null; function rayado() { if (RAY && RAY.t === S.tema) return RAY.p; const c = document.createElement('canvas'); c.width = c.height = 8 * DPR; const k = c.getContext('2d'); k.scale(DPR, DPR); k.fillStyle = V.esfera; k.fillRect(0, 0, 8, 8); k.strokeStyle = V.peligro; k.lineWidth = 3; k.beginPath(); for (const o of [-8, 0, 8]) { k.moveTo(o, 8); k.lineTo(o + 8, 0); } k.stroke(); const p = regla.getContext('2d').createPattern(c, 'repeat'); p.setTransform(new DOMMatrix().scale(1 / DPR)); RAY = { t: S.tema, p }; return p; }
let TIRA = {}; // índice máximo por cuarto de hora
function tira(t) { const k = Math.round(t / 15), z = S.estado + S.modo + S.especie; TIRA[z] ||= []; if (TIRA[z][k] === undefined) TIRA[z][k] = peligro(k * 15) ? -1 : sinDatos(k * 15) ? -2 : ranking(k * 15)[0].v; return TIRA[z][k]; }
function pintaRegla() {
  const W = regla.parentElement.clientWidth, H = regla.parentElement.clientHeight - $('#lectura').offsetHeight - 2; regla.style.height = H + 'px'; const x = lienzo(regla, W, H), ph = pxh(), ax = agujaX(), X = t => ax + (t - S.t) / 60 * ph;
  const hr = 24, ti = S.hoja === 'baja' || ancho() ? 14 : 10, yb = H - hr - ti, y = h => yb - 3 - (h / 4.5) * (yb - 10), t0 = S.t - ax / ph * 60, t1 = S.t + (W - ax) / ph * 60;
  x.fillStyle = V.esfera; x.fillRect(0, 0, W, H);
  for (let d = -1; d < 8; d++) { const s = SOL[clamp(d, 0, 6)], o = (d < 0 ? -1440 : d > 6 ? 1440 : 0), a = X((d < 1 ? s.ocaso - 1440 + o : SOL[d - 1].ocaso)), b = X(s.orto + o); x.fillStyle = V.noche; x.fillRect(a, 0, b - a, yb); }
  // agua
  const curva = (a, b) => { const p = new Path2D(); let f = 1; for (let t = a; ; t = Math.min(t + 10, b)) { const px = X(t), py = y(marea(clamp(t, -300, T1 + 60)).h); f ? p.moveTo(px, py) : p.lineTo(px, py); f = 0; if (t >= b) break; } return p; };
  const area = (a, b, c) => { if (b <= a) return; const p = curva(a, b); p.lineTo(X(b), yb); p.lineTo(X(a), yb); p.closePath(); x.fillStyle = c; x.fill(p); };
  const lo = Math.max(t0, 0), hi = Math.min(t1, T1); area(lo, Math.min(hi, AHORA), V['agua-pas']); area(Math.max(lo, AHORA), hi, V.agua);
  if (hi > lo) { x.strokeStyle = V.agua2; x.lineWidth = 2; x.stroke(curva(lo, hi)); }
  // horas de pleamar y bajamar
  x.font = '700 15px SofiaC'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const e of EX) { if (e[0] < 0 || e[0] > T1) continue; const px = X(e[0]); if (px < 20 || px > W - 20 || Math.abs(px - ax) < 26 || yb < 60) continue; const py = y(e[1]); if (e[2]) { x.fillStyle = V.sobreagua; if (e[0] < AHORA) x.fillStyle = S.tema === 'claro' ? V.tinta : V.sobreagua; x.fillText(hhmm(e[0]), px, py + 14); } else { x.fillStyle = V.tinta; x.fillText(hhmm(e[0]), px, py - 12); } }
  // tira de índice: el grosor es el valor
  x.fillStyle = V.esfera; x.fillRect(0, yb, W, ti);
  if (!sinDatos(0)) for (let k = Math.floor(lo / 15); k * 15 < hi; k++) { const v = tira(k * 15), a = X(k * 15), w = ph / 4 + .6; if (v === -1) { x.fillStyle = rayado(); x.fillRect(a, yb, w, ti); } else if (v >= 0) { const g = 1.5 + clamp((v - 45) / 47, 0, 1) * (ti - 3); x.fillStyle = rgb(RAMP[Math.round(norma(v) * 255)]); x.fillRect(a, yb + ti - g, w, g); } }
  x.fillStyle = V.raya; x.fillRect(0, yb - 1, W, 1.5); x.fillRect(X(0), yb + ti, X(T1) - X(0), 1.5);
  // mejor ventana de cada día
  for (let d = 0; d < 7; d++) { const v = ventana(d); if (v.nada || v.plana) continue; const a = X(v.a), b = X(v.b); if (b < 0 || a > W) continue; x.fillStyle = V.tinta; x.fillRect(a, yb - 1, b - a, 3.5); x.fillRect(a - 1, yb - 1, 3, ti + 8); x.fillRect(b - 2, yb - 1, 3, ti + 8); }
  // graduación
  x.textBaseline = 'alphabetic'; x.fillStyle = V.tinta; const y0 = yb + ti;
  for (let q = Math.ceil(lo / 30); q * 30 <= hi; q++) { const t = q * 30, px = X(t), h = q / 2, L = t % 1440 === 0 ? hr : q % 2 ? 4 : h % 3 === 0 ? 9 : 6; x.fillStyle = V.raya; x.fillRect(px - (h % 3 === 0 ? 1 : .5), y0, h % 3 === 0 ? 2 : 1, L); if (q % 2 === 0 && h % 3 === 0) { x.fillStyle = V.tinta; if (t % 1440 === 0 && t < T1) { x.textAlign = 'left'; x.font = '800 16px SofiaC'; x.fillText(`${DC[dia(t) % 7]} ${dia(t) < 5 ? 27 + dia(t) : dia(t) - 4}`, px + 5, H - 3); } else if (h % 24 > 3 || pxh() > 28) { x.textAlign = 'center'; x.font = '650 15px SofiaC'; x.fillText(h % 24, px, H - 3); } } }
  // ahora
  const na = X(AHORA); if (na > -30 && na < W + 30 && Math.abs(na - ax) > 3) { x.strokeStyle = V['aguja-t']; x.lineWidth = 2; x.setLineDash([4, 3]); x.beginPath(); x.moveTo(na, 0); x.lineTo(na, yb); x.stroke(); x.setLineDash([]); x.font = '700 14px SofiaC'; x.textAlign = na < ax ? 'right' : 'left'; const tx = na + (na < ax ? -5 : 5); x.lineWidth = 3; x.strokeStyle = V.noche; if (Math.abs(na - ax) > 46 || na < ax) { x.strokeStyle = V.esfera; x.lineWidth = 4; x.strokeText('ahora', tx, 13); x.fillStyle = V['aguja-t']; x.fillText('ahora', tx, 13); } }
  // aguja fija
  const py = y(marea(S.t).h); x.fillStyle = V.esfera; x.fillRect(ax - 3.5, 0, 7, H - hr + 8); x.fillStyle = V.aguja; x.fillRect(ax - 1.75, 0, 3.5, H - hr + 8); x.beginPath(); x.moveTo(ax - 10, 0); x.lineTo(ax + 10, 0); x.lineTo(ax, 13); x.fill(); x.fillStyle = V.esfera; x.beginPath(); x.arc(ax, py, 7.5, 0, 7); x.fill(); x.fillStyle = V.aguja; x.beginPath(); x.arc(ax, py, 5, 0, 7); x.fill();
}

/* ---------- Leyenda ---------- */
function leyenda() {
  const W = tablet() ? 186 : 140, x = lienzo($('#ley'), W, 42), w = W - 12, X = v => 6 + (v - 20) / 80 * w; $('#leyenda').hidden = S.capa !== 'prof' && (!!peligro(S.t) || sinDatos(S.t));
  x.fillStyle = V.esfera; x.fillRect(0, 0, W, 42); x.strokeStyle = V.borde; x.lineWidth = 1; x.strokeRect(.5, .5, W - 1, 41); x.font = '650 14px SofiaC'; x.textBaseline = 'middle'; x.textAlign = 'left';
  if (S.capa === 'prof') { x.fillStyle = V.tinta; x.fillText('Profundidad (m)', 8, 13); x.fillText('Más oscuro, más hondo', 8, 30, W - 14); return; }
  for (let v = 20; v < 100; v += 1) { const c = RAMP[Math.round(norma(v) * 255)]; x.globalAlpha = S.tema === 'claro' ? .3 : .26; x.fillStyle = rgb(c); x.fillRect(X(v), 4, w / 80 + .5, 18); x.globalAlpha = 1; const g = grosor(v); if (g) for (const y of [7, 13, 19]) x.fillRect(X(v), y - g / 2, w / 80 + .5, g); }
  x.fillStyle = V.tinta; x.fillText('Índice 20', X(20), 33); for (const v of tablet() ? [60, 80, 100] : [100]) { x.textAlign = v === 100 ? 'right' : 'center'; x.fillText(v, X(v), 33); }
}

/* ---------- Textos: placa, lectura, hoja ---------- */
const pon = (e, h) => { if (e._h !== h) { e.innerHTML = h; e._h = h; } };
let compacta = false;
function proxima(t0) { for (let t = Math.ceil(t0 / 60) * 60; t < T1; t += 60) if (!peligro(t) && !peligro(t + 60) && !sinDatos(t)) return `Vuelve a bajar del límite ${dia(t) < 2 ? diaTxt(dia(t)) : 'el ' + diaTxt(dia(t))} a las ${hhmm(t)}.`; return 'No baja del límite en los próximos 7 días.'; }
function placa() {
  const d = dia(S.t), P = $('#placa'), pel = peligro(S.t), v = ventana(d), off = S.estado === 'offline', c = cond(S.t), l = LIM[S.modo];
  const edad = `<span class="edad">${off ? ico('sinred') + (tablet() || sinDatos(S.t) ? 'Sin conexión, datos de hace 15 h' : 'Sin red, hace 15 h') : compacta ? '' : 'hace 40 min'}</span>`; let h, dest = null; P.className = '';
  const cuandoD = d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : `El ${diaTxt(d)}`;
  if (sinDatos(S.t)) h = `<span class="seguro">${edad.replace('edad"', 'edad" style="margin:0"')}</span><span class="resp" style="display:block"><span class="donde solo">Sin previsión guardada para el ${diaTxt(d)}</span></span><span class="razon">Solo la marea sigue siendo válida. Conéctate antes de salir: no podemos valorar la seguridad.</span>`;
  else if (pel) {
    P.className = 'peligro'; const cau = [pel.ola && `olas de ${nf(c.hs)} m`, pel.racha && `rachas de ${Math.round(c.wg)} km/h`].filter(Boolean).join(' y ');
    h = `<span class="veto">${ico('peligro')}<span>${d < 2 ? cuandoD + ' no' : `${DS[d % 7][0].toUpperCase() + diaTxt(d).slice(1)}: no`} ${d < 2 ? 'recomendamos pescar' : 'recomendado'} ${l.n}</span></span><span class="razon">${cau[0].toUpperCase() + cau.slice(1)}${d === 0 || compacta ? '' : ' a las ' + hhmm(S.t)}. Nuestro límite ${S.modo === 'costa' ? 'desde costa' : 'en barco'} es ${[pel.ola && nf(l.h, l.h % 1 ? 1 : 0) + ' m', pel.racha && l.g + ' km/h'].filter(Boolean).join(' y ')}.</span><span class="seguro">${proxima(S.t)}</span>${off ? `<span class="seguro">${edad}</span>` : ''}`;
  } else {
    const seg = `<span class="seguro">${ico('ok')}<span>${off ? 'Sin aviso guardado' : 'Sin aviso de mar'}${off && !tablet() ? '' : `: olas ${nf(c.hs)} m`}</span>${edad}</span>`, cf = confianza(v.nada ? S.t : v.t), cft = `<span class="conf">${pips(cf.n)}Confianza ${CN[cf.n]}</span>`;
    if (v.nada) h = seg + `<span class="resp" style="display:block"><span class="donde solo">${v.vet ? `${cuandoD} no queda una ventana segura` : 'Hoy ya no queda una ventana clara'}</span></span><span class="razon">${v.vet ? 'El mar supera el límite durante parte del día. Mueve la regla a otro día.' : 'Mueve la regla para ver mañana.'}</span>`;
    else if (v.plana) h = seg + `<span class="resp" style="display:block"><span class="donde solo">${cuandoD}, sin una hora claramente mejor</span></span><span class="razon">${cft}</span>`;
    else { dest = v; h = seg + `<span class="resp"><span class="cuando ${cf.n === 1 ? 'hueco' : ''}"><small style="-webkit-text-stroke:0;color:var(--tinta)">Mejor ${compacta && d > 1 ? DC[d % 7] + ' ' + fecha(d).split(' ')[0] : diaTxt(d)}</small>${hhmm(v.a)}–${hhmm(v.b)}</span><span class="donde">${DATA.spots[v.i].n}</span></span><span class="razon">${cft}<span>${cf.n === 1 ? cf.por[0][0].toUpperCase() + cf.por[0].slice(1) + '.' : motivo(v.t)}</span></span>`; }
  }
  P._dest = dest; pon(P, h);
}
function lectura() {
  const d = dia(S.t), m = mareaTxt(S.t); pon($('#hora'), `<b>${hhmm(S.t)}</b><span>${DC[d % 7]} ${fecha(d)}</span>`); pon($('#marea-txt'), `<b>${m.a}, ${nf(m.m.h)} m</b>${m.b}`);
  const b = $('#b-ahora'), es = Math.abs(S.t - AHORA) < 3; b.disabled = es; regla.setAttribute('aria-valuenow', Math.round(S.t));
  const v = peligro(S.t); regla.setAttribute('aria-valuetext', `${DS[d % 7]} ${hhmm(S.t)}. ${m.a}, ${nf(m.m.h)} metros. ${v ? 'Mar peligrosa, no recomendado.' : ''}`);
}
const sitio = () => S.punto || DATA.spots[S.sel];
function cabecera() {
  const s = sitio(), v = indice(s, S.t), pel = peligro(S.t), cf = confianza(S.t), baja = S.hoja === 'baja' && !ancho(), tipo = s.k ? (s.k === 'cabo' ? 'Cabo rocoso' : 'Playa') + `, mira al ${rumbo(s.b)}` : 'Punto elegido en el mapa';
  pon($('#cab'), `<button type="button" class="tit" aria-expanded="${!baja}">${!baja && !pel ? '' : `<span class="num ${cf.n === 1 && !pel && v !== null ? 'hueco' : ''}">${pel ? ico('peligro') : v === null ? '–' : v}</span>`}<span style="min-width:0"><span class="nom">${s.n}</span><span class="sub">${pel ? 'No recomendado a esta hora' : v === null ? 'Sin previsión guardada' : tablet() ? !baja ? tipo : `Índice de condiciones <span class="conf">${pips(cf.n)}Confianza ${CN[cf.n]}</span>` : !baja ? tipo : `Índice <span class="conf">${pips(cf.n)}Confianza ${CN[cf.n]}</span>`}</span></span></button><span class="bot"><button type="button" class="exp" aria-label="${S.hoja === 'entera' ? 'Reducir el detalle' : 'Ampliar el detalle'}">${ico(S.hoja === 'entera' ? 'abajo' : 'arriba')}</button>${baja && !ancho() ? '' : `<button type="button" class="cer" aria-label="Cerrar el detalle">${ico('cerrar')}</button>`}</span>`);
}
const relativo = (w, b) => { const x = Math.abs(((w - b + 540) % 360) - 180); return x < 60 ? 'de mar' : x > 120 ? 'de tierra' : 'cruzado'; };
function cuerpo() {
  const s = sitio(), t = S.t, d = dia(t), v = indice(s, t), pel = peligro(t), cf = confianza(t), c = cond(t), m = marea(t), nd = sinDatos(t), baja = S.estado === 'baja', hl = c.hs * local(s.ex), L = luna(t), sol = SOL[d], co = coef(d), esp = ESP[S.especie][0];
  let h = '';
  if (pel) h += `<div class="vetado">${ico('peligro')}<b>No recomendado</b><span>${pel.ola ? `Olas de ${nf(c.hs)} m en mar abierto, periodo ${Math.round(c.tp)}\u00a0s.` : ''} ${pel.racha ? `Rachas de ${Math.round(c.wg)} km/h.` : ''} Mantente lejos de la orilla rocosa.</span><a class="enl" href="https://www.aemet.es/es/eltiempo/prediccion/avisos" target="_blank" rel="noopener">Avisos oficiales de AEMET</a></div>`;
  if (s.nota) h += `<p class="nota" style="margin:0 0 12px">${s.nota}</p>`;
  // índice y confianza, dos instrumentos distintos
  const F = [['Olas', fOla(hl), `${nf(hl)} m aquí, ${nf(c.hs)} m en mar abierto`], ['Marea', fMarea(t), `${m.sube ? 'subiendo' : 'bajando'} ${nf(m.v)} m por hora`], ['Luz', fLuz(t), solAlt(t) > 9 ? 'pleno día' : solAlt(t) > 0 ? 'sol bajo' : solAlt(t) > -8 ? 'crepúsculo' : 'noche'], ['Profundidad', fProf(s.dep + m.h), `${nf(s.dep + m.h, 0)} m con esta marea`], ['Fondo', fFondo(s.st), s.st > .45 ? 'escalones y piedra' : s.st > .2 ? 'algo de relieve' : 'poco relieve'], ['Viento', fViento(c.ws), `${Math.round(c.ws)} km/h${s.b != null ? ' ' + relativo(c.wd, s.b) : ''}`], ['Agua', .95, baja ? null : `${nf(c.sst)} °C`]];
  const pal = x => x >= .85 ? 'favorece' : x >= .65 ? 'acompaña' : x >= .45 ? 'resta algo' : 'limita';
  if (nd) h += `<section><h3>Sin previsión para esta hora</h3><p>La copia guardada llega hasta el martes 29 a las 24:00. La marea sí es válida, porque se calcula con antelación.</p></section>`;
  else if (!pel) {
    const o = F.filter(f => f[2]).slice().sort((a, b) => b[1] - a[1]), bu = o.slice(0, 2).map(f => f[0].toLowerCase()), pe = o[o.length - 1];
    h += `<section><div class="duo"><div><h3>Índice de condiciones</h3><div class="gran"><span class="${cf.n === 1 ? 'hueco' : ''}">${v}</span><small>de 100</small></div><canvas id="esc" role="img" aria-label="Índice ${v} de 100"></canvas></div><div><h3>Confianza</h3><p class="pal">${CN[cf.n][0].toUpperCase() + CN[cf.n].slice(1)}</p>${pips(cf.n)}</div></div><ul class="causas"><li>Confianza ${CN[cf.n]} porque ${cf.por.join('; ')}.</li></ul>
    <p class="frase">${esp}: ayudan ${{ olas: 'las olas', marea: 'la marea', luz: 'la luz', profundidad: 'la profundidad', fondo: 'el fondo', viento: 'el viento', agua: 'el agua' }[bu[0]]} y ${{ olas: 'las olas', marea: 'la marea', luz: 'la luz', profundidad: 'la profundidad', fondo: 'el fondo', viento: 'el viento', agua: 'el agua' }[bu[1]]}. ${pe[1] < .65 ? `Lo que más resta: ${pe[0].toLowerCase()} (${pe[2]}).` : 'Ningún factor resta mucho.'}</p></section>`;
  }
  // ventanas
  const vs = [...Array(7)].map((_, k) => [k, ventana(k, S.punto ? 'p' : S.sel)]), top = vs.filter(x => !x[1].nada && !x[1].plana).sort((a, b) => b[1].v - a[1].v).slice(0, 4).sort((a, b) => a[0] - b[0]), malos = vs.filter(x => x[1].nada && x[1].vet).map(x => x[0]);
  h += `<section><h3>${top.length ? 'Mejores ventanas aquí' : 'Próximos días'}</h3><ul class="ventanas">${top.map(([k, w]) => `<li><button type="button" data-ir="${w.t}"><span class="dia">${k < 2 ? diaTxt(k)[0].toUpperCase() + diaTxt(k).slice(1) : DC[k % 7] + ' ' + fecha(k)}</span><span><span class="hh">${hhmm(w.a)}–${hhmm(w.b)}</span><span class="pq">${motivo(w.t)}</span></span><span class="ix" aria-label="índice ${w.v}">${w.v}</span></button></li>`).join('')}${malos.length ? `<li><p class="no" style="border-top:1px solid var(--raya2);padding:12px 0 0">${ico('peligro')}<span>No recomendado por el mar: ${malos.map(k => k === 0 ? 'hoy' : DC[k % 7] + ' ' + fecha(k)).join(', ')}.</span></p></li>` : ''}</ul></section>`;
  // marea
  const am = EX.filter(e => dia(e[0]) === d && e[0] >= 0 && e[0] < T1).map(e => e[1]);
  h += `<section><h3>Marea ${d === 0 ? 'de hoy' : 'del ' + DS[d % 7]}</h3><canvas id="curva" role="img" aria-label="Curva de marea del día: ${EX.filter(e => dia(e[0]) === d && e[0] >= 0 && e[0] < T1).map(e => `${e[2] ? 'pleamar' : 'bajamar'} ${hhmm(e[0])}, ${nf(e[1])} metros`).join('; ')}"></canvas><p class="frase" style="margin-top:8px">Coeficiente ≈ ${co.v}, ${co.n}. Amplitud de ${nf(Math.max(...am) - Math.min(...am))} m.</p><p class="nota">Puerto de referencia: Ría de Foz (MeteoGalicia). Otras webs pueden dar un coeficiente distinto.</p></section>`;
  // lecturas
  const fl = a => `<span class="r">${ico('rumbo').replace('<svg', `<svg style="rotate:${Math.round(a + 180)}deg"`)}</span>`, FA = '<dd class="falta-t">Sin dato</dd>';
  h += `<section><h3>Lecturas a las ${hhmm(t)}</h3><dl class="lecturas"><div><dt>Olas</dt>${nd ? FA : `<dd>${nf(c.hs)} m</dd>${fl(c.hd)}<dd class="s">${Math.round(c.tp)} s, del ${rumbo(c.hd)}</dd>`}</div><div><dt>Viento</dt>${nd ? FA : `<dd>${Math.round(c.ws)} km/h</dd>${fl(c.wd)}<dd class="s">rachas ${Math.round(c.wg)}, del ${rumbo(c.wd)}${s.b != null ? ', ' + relativo(c.wd, s.b) : ''}</dd>`}</div><div><dt>Profundidad</dt><dd>${nf(s.dep + m.h, 0)} m</dd><dd class="s">${nf(s.dep, 0)} m en carta y ${nf(m.h)} m de marea</dd></div><div><dt>Temperatura del agua</dt>${baja || nd ? FA : `<dd>${nf(c.sst)} °C</dd><dd class="s">estable esta semana</dd>`}</div><div><dt>Corriente</dt>${baja || nd ? FA : `<dd>${c.cv < .05 ? '< 0,1' : nf(c.cv)} m/s</dd>${c.cv > .083 ? fl(c.cd + 180) : ''}<dd class="s">${c.cv > .083 ? 'hacia el ' + rumbo(c.cd) : 'muy débil, sin rumbo claro'}</dd>`}</div><div><dt>Aire</dt>${nd ? FA : `<dd>${Math.round(c.ta)} °C</dd><dd class="s">${Math.round(c.pr)} hPa, nubes ${Math.round(c.nub / 10) * 10} %</dd>`}</div></dl></section>`;
  // factores
  if (!pel && !nd) h += `<section><h3>De qué depende el índice</h3><ul class="factores">${F.map(([n, f, x]) => x ? `<li><span class="fn">${n}</span><span class="barra ${f < .65 ? 'lim' : ''}"><i style="width:${Math.round(f * 100)}%"></i></span><span class="fv">${x[0].toUpperCase() + x.slice(1)}: ${pal(f)}</span></li>` : `<li><span class="fn">${n}</span><span class="barra falta"></span><span class="fv">Falta el dato. No se rellena: baja la confianza.</span></li>`).join('')}</ul></section>`;
  // sol y luna
  const e = L.e, k = Math.cos(2 * Math.PI * e), rx = Math.abs(k) * 18, menguante = e > .5; // sombra a la derecha si mengua
  h += `<section><h3>Sol y luna</h3><canvas id="sol" role="img" aria-label="Amanece a las ${hhmm(sol.orto)} y anochece a las ${hhmm(sol.ocaso)}"></canvas><div class="luna"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" class="${S.tema === 'claro' ? 'fill' : ''}"/><path style="fill:${S.tema === 'claro' ? V.esfera : V.tinta}" stroke="none" d="M22 4A18 18 0 0 ${menguante ? 0 : 1} 22 40A${rx.toFixed(1)} 18 0 0 ${(k < 0) === menguante ? 0 : 1} 22 4z"/></svg><p>${L.n}, ${L.il} % iluminada.<br><span class="nota">Pesa muy poco en el índice: la evidencia es débil.</span></p></div></section>`;
  // otras zonas
  if (!pel && !nd) { const r = ranking(t), T0 = r[0].v; h += `<section><h3>Zonas a las ${hhmm(t)}</h3><ol class="sitios">${r.slice(0, 5).map((z, i) => `<li><button type="button" data-sitio="${z.i}"><span class="ord">${i + 1}.º</span><span>${z.s.n}${i && T0 - z.v <= 3 ? '<small>equivalente a la primera</small>' : ''}</span><span class="ix">${z.v}</span></button></li>`).join('')}</ol></section>`; }
  h += `<section><p class="nota" style="margin:0">Datos de demostración. No usar para navegar. El índice mide condiciones, no capturas. Consulta licencia, vedas, tallas y cupos en la <a href="https://www.xunta.gal" target="_blank" rel="noopener">Xunta de Galicia</a>.</p><p class="nota">Costa: © OpenStreetMap. Profundidad: EMODnet. Marea: MeteoGalicia. Olas y viento: Open-Meteo. Topónimos: IGN.</p></section>`;
  const C = $('#cuerpo'), y = C.scrollTop; pon(C, `<div class="cols">${h}</div>`); C.scrollTop = y; pintaEscala(v, cf); pintaCurva(d); pintaSol(d);
}
function pintaEscala(v, cf) { const c = $('#esc'); if (!c) return; const w = c.clientWidth || 200, x = lienzo(c, w, 44), X = k => 1 + k / 100 * (w - 2); for (let k = 0; k < 100; k++) { x.fillStyle = rgb(RAMP[Math.round(norma(k) * 255)]); const g = grosor(k) * 2.4; x.fillRect(X(k), 21 - Math.max(1.5, g), (w - 2) / 100 + .5, Math.max(1.5, g)); } x.fillStyle = V.raya; x.fillRect(0, 21, w, 1.5); for (let k = 0; k <= 100; k += 10) x.fillRect(X(k) - .5, 21, 1.2, k % 50 ? 4 : 7); x.font = '650 14px SofiaC'; x.fillStyle = V.tinta2; x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.fillText('0', 0, 42); x.textAlign = 'right'; x.fillText('100', w, 42); x.fillStyle = V.esfera; x.fillRect(X(v) - 4, 0, 8, 23); x.fillStyle = V.aguja; x.fillRect(X(v) - 2, 0, 4, 28); }
function pintaCurva(d) {
  const c = $('#curva'); if (!c) return; const w = c.parentElement.clientWidth, h = tablet() ? 200 : 176, x = lienzo(c, w, h), t0 = d * 1440, l = 24, X = t => l + (t - t0) / 1440 * (w - l), yb = h - 22, y = m => yb - m / 4.8 * (yb - 8); x.clearRect(0, 0, w, h);
  x.fillStyle = V.noche; x.fillRect(l, 0, X(SOL[d].orto) - l, yb); x.fillRect(X(SOL[d].ocaso), 0, w, yb);
  const p = new Path2D(); for (let t = t0; t <= t0 + 1440; t += 10) p.lineTo(X(t), y(marea(t).h)); const a = new Path2D(p); a.lineTo(w, yb); a.lineTo(l, yb); a.closePath(); x.fillStyle = V.agua; x.fill(a); x.strokeStyle = V.agua2; x.lineWidth = 2.5; x.stroke(p);
  x.font = '650 14px SofiaC'; x.textBaseline = 'middle'; for (let i = 0; i <= 4; i++) { x.fillStyle = V.tinta2; x.textAlign = 'left'; x.fillText(i, 4, y(i) - (i ? 0 : 6)); x.fillStyle = V.raya; x.fillRect(l - 6, y(i), 6, 1.5); }
  x.fillRect(l, 0, 1.5, yb); x.fillRect(l, yb, w, 1.5); for (let i = 0; i <= 24; i++) x.fillRect(X(t0 + i * 60) - .5, yb, 1.2, i % 6 ? 4 : 8); x.fillStyle = V.tinta; for (const i of [6, 12, 18]) { x.textAlign = 'center'; x.fillText(i, X(t0 + i * 60), h - 6); }
  for (const e of EX) if (e[0] >= t0 && e[0] < t0 + 1440) { const ag = X(S.t), pp = clamp(X(e[0]), l + 24, w - 24), px = Math.abs(ag - pp) < 27 ? (ag <= pp && ag + 27 < w - 22 || ag < l + 52 ? ag + 27 : ag - 27) : pp, py = y(e[1]); x.textAlign = 'center'; x.font = '750 16px SofiaC'; x.fillStyle = e[2] ? V.sobreagua : V.tinta; const o = e[2] ? 16 : -33, z = !e[2]; x.lineWidth = 4; x.lineJoin = 'round'; x.strokeStyle = V.esfera; z && x.strokeText(hhmm(e[0]), px, py + o); x.fillText(hhmm(e[0]), px, py + o); x.font = '600 14px SofiaC'; z && x.strokeText(nf(e[1]) + ' m', px, py + o + 15); x.fillText(nf(e[1]) + ' m', px, py + o + 15); }
  if (d === 0 && Math.abs(AHORA - S.t) > 8) { x.strokeStyle = V['aguja-t']; x.setLineDash([4, 3]); x.lineWidth = 2; x.beginPath(); x.moveTo(X(AHORA), 0); x.lineTo(X(AHORA), yb); x.stroke(); x.setLineDash([]); }
  const px = X(S.t), py = y(marea(S.t).h); x.fillStyle = V.esfera; x.fillRect(px - 3, 0, 6, yb + 6); x.fillStyle = V.aguja; x.fillRect(px - 1.5, 0, 3, yb + 6); x.fillStyle = V.esfera; x.beginPath(); x.arc(px, py, 8, 0, 7); x.fill(); x.fillStyle = V.aguja; x.beginPath(); x.arc(px, py, 5.5, 0, 7); x.fill();
  if (d === 0) { const xx = X(AHORA) - (Math.abs(X(AHORA) - px) < 12 ? 4 : 0), dr = xx > w - 60; x.font = '700 14px SofiaC'; x.textAlign = 'right'; x.lineWidth = 4; x.strokeStyle = V.esfera; x.strokeText('ahora', xx - 6, 10); x.fillStyle = V['aguja-t']; x.fillText('ahora', xx - 6, 10); }
}
function pintaSol(d) { const c = $('#sol'); if (!c) return; const w = c.parentElement.clientWidth, x = lienzo(c, w, 66), t0 = d * 1440, X = t => (t - t0) / 1440 * w, s = SOL[d], y = 26, a = 20; x.clearRect(0, 0, w, 66); x.fillStyle = V.noche; x.fillRect(0, y, w, a); x.strokeStyle = V.borde; x.lineWidth = 1; x.strokeRect(.5, y + .5, w - 1, a - 1); x.fillStyle = V.tinta2; x.globalAlpha = .45; x.fillRect(X(s.alba), y, X(s.orto) - X(s.alba), a); x.fillRect(X(s.ocaso), y, X(s.noche) - X(s.ocaso), a); x.globalAlpha = 1; x.fillStyle = V.esfera; x.fillRect(X(s.orto), y, X(s.ocaso) - X(s.orto), a); x.strokeRect(X(s.orto), y + .5, X(s.ocaso) - X(s.orto), a - 1); x.fillStyle = V.tinta; x.font = '700 16px SofiaC'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText('amanece ' + hhmm(s.orto), X(s.orto), 13); x.fillText('anochece ' + hhmm(s.ocaso), Math.min(X(s.ocaso), w - 58), 13); x.font = '600 15px SofiaC'; x.fillStyle = V.tinta2; x.fillText(dura(s.ocaso - s.orto) + ' de sol', (X(s.orto) + X(s.ocaso)) / 2, 57); x.fillStyle = V.aguja; x.fillRect(X(S.t) - 1.5, y - 4, 3, a + 8); }

/* ---------- Hoja: baja, media, entera ---------- */
function altos() { const H = innerHeight, cab = tablet() ? 72 : 68; return { baja: cab, media: Math.round(H * (tablet() ? .36 : .37)), entera: H - (tablet() ? 88 : 78) - MU() }; }
const MU = () => ancho() ? 200 : S.hoja === 'baja' ? (tablet() ? 196 : 170) : tablet() ? 164 : 146;
function dispone(rec) {
  app.classList.toggle('sinpanel', !S.panel); const A = ancho();
  if (A) { compacta = false; app.className = S.panel ? '' : 'sinpanel'; app.style.cssText = ''; S._h = 0; }
  else { compacta = S.hoja !== 'baja'; const a = altos(), h = S._arr ?? a[S.hoja]; S._h = h; app.classList.toggle('compacta', compacta); app.classList.toggle('tapado', S.hoja === 'entera'); app.style.setProperty('--hoja', h + 'px'); app.style.setProperty('--muelle', MU() + 'px'); compacta ? app.style.setProperty('--placa', (tablet() ? 88 : 78) + 'px') : app.style.removeProperty('--placa'); }
  $('#cuerpo').inert = !A && S.hoja === 'baja'; medidas(); if (rec) encuadra();
}
function hoja(p) { S.hoja = p; S._arr = undefined; dispone(); if (p !== 'baja') centra(); else vuelve(); if (p === 'baja') $('#cuerpo').scrollTop = 0; pide(); }
let vuelo = 0;
function vuela(x, y, s) { cancelAnimationFrame(vuelo); const a = { ...vista }, t0 = performance.now(), D = quieto.matches || q.has('fijo') ? 0 : 280; const f = n => { const k = D ? clamp((n - t0) / D, 0, 1) : 1, e = 1 - (1 - k) ** 3; vista.s = lerp(a.s, s, e); vista.x = lerp(a.x, x, e); vista.y = lerp(a.y, y, e); acota(); pide(1); if (k < 1) vuelo = requestAnimationFrame(f); }; D ? vuelo = requestAnimationFrame(f) : f(t0); }
function centra() { S.mov = false;  const s = sitio(); vuela(s.x, s.y - (ancho() ? 0 : 300), Math.max(vista.s, .042)); }
function vuelve() { const a = { ...vista }; encuadra(); const b = { ...vista }; Object.assign(vista, a); vuela(b.x, b.y, b.s); }

/* ---------- Tiempo ---------- */
let viaje = 0, inercia = 0;
function ir(t, suave) { cancelAnimationFrame(viaje); cancelAnimationFrame(inercia); t = clamp(t, 0, T1 - 1); if (!suave || quieto.matches) { S.t = t; return pide(); } const a = S.t, t0 = performance.now(), D = clamp(Math.abs(t - a) * .6, 260, 700); const f = n => { const k = clamp((n - t0) / D, 0, 1), e = k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; S.t = lerp(a, t, e); pide(); if (k < 1) viaje = requestAnimationFrame(f); else anuncia(); }; viaje = requestAnimationFrame(f); }
function engancha() { const P = [AHORA, ...EX.map(e => e[0]), ...SOL.flatMap(s => [s.orto, s.ocaso])].filter(p => p >= 0 && p < T1 && Math.abs(p - S.t) < 11).sort((a, b) => Math.abs(a - S.t) - Math.abs(b - S.t)); if (P.length) { S.t = P[0]; navigator.vibrate && navigator.vibrate(8); } else S.t = Math.round(S.t / 5) * 5; S.t = clamp(S.t, 0, T1 - 1); pide(); anuncia(); }
let av; function anuncia() { clearTimeout(av); av = setTimeout(() => { const p = peligro(S.t); $('#vivo').textContent = p ? 'Mar peligrosa. No recomendado.' : ''; }, 400); }

/* ---------- Bucle: un repintado por fotograma ---------- */
let sucio = 0, soloMapa = true, tCuerpo = 0;
function movido() { if (!S.mov) { S.mov = true; } $('#b-centrar').hidden = !S.mov; }
function pide(m) { if (!m) soloMapa = false; if (!sucio) sucio = requestAnimationFrame(pinta); }
function pinta() {
  sucio = 0; const m = soloMapa; soloMapa = true;
  if (!m) { calculaCampo(); placa(); lectura(); cabecera(); pintaRegla(); leyenda(); if (ancho() || S.hoja !== 'baja') { const n = performance.now(); if (n - tCuerpo > 140) { tCuerpo = n; cuerpo(); } else { clearTimeout(pinta.x); pinta.x = setTimeout(() => { tCuerpo = performance.now(); cuerpo(); }, 120); } } }
  $('#b-centrar').hidden = !S.mov && !(ancho() && !S.panel); marcas(); pintaMapa(); pintaMira();
}

/* ---------- Entrada ---------- */
{ // regla
  let p = null; regla.addEventListener('pointerdown', e => { regla.setPointerCapture(e.pointerId); cancelAnimationFrame(viaje); cancelAnimationFrame(inercia); p = { x: e.clientX, x0: e.clientX, t: S.t, v: 0, n: e.timeStamp }; });
  regla.addEventListener('pointermove', e => { if (!p) return; const dx = e.clientX - p.x, dt = Math.max(1, e.timeStamp - p.n); p.v = lerp(p.v, dx / dt, .5); p.x = e.clientX; p.n = e.timeStamp; S.t = clamp(S.t - dx / pxh() * 60, 0, T1 - 1); pide(); });
  const fin = e => { if (!p) return; const u = p; p = null; if (Math.abs(e.clientX - u.x0) < 5 && e.type === 'pointerup') return ir(clamp(Math.round((S.t + (e.clientX - regla.getBoundingClientRect().left - agujaX()) / pxh() * 60) / 5) * 5, 0, T1), true); if (e.timeStamp - u.n > 60) u.v = 0; if (Math.abs(u.v) < .25 || quieto.matches) return engancha(); let v = u.v, n0 = performance.now(); const f = n => { const dt = Math.min(40, n - n0); n0 = n; v *= Math.exp(-dt / 260); S.t = clamp(S.t - v * dt / pxh() * 60, 0, T1 - 1); pide(); Math.abs(v) > .03 ? inercia = requestAnimationFrame(f) : engancha(); }; inercia = requestAnimationFrame(f); };
  regla.addEventListener('pointerup', fin); regla.addEventListener('pointercancel', fin);
  regla.addEventListener('wheel', e => { e.preventDefault(); S.t = clamp(S.t + (e.deltaY + e.deltaX) * .5, 0, T1 - 1); pide(); }, { passive: false });
  regla.addEventListener('keydown', e => { const k = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10, PageUp: 1440, PageDown: -1440 }[e.key]; if (k) { ir(S.t + k * (e.shiftKey && Math.abs(k) < 99 ? 6 : 1)); anuncia(); } else if (e.key === 'Home') ir(AHORA, true); else if (e.key === 'End') ir(T1 - 1, true); else return; e.preventDefault(); });
}
{ // mapa
  const P = new Map(); let mov = 0, dist = 0, ult = 0; const zoom = (k, X, Y) => { const [a, b] = aM(X, Y); vista.s *= k; acota(); const [c, d] = aM(X, Y); vista.x += a - c; vista.y += b - d; acota(); movido(); pide(1); };
  mapa.addEventListener('pointerdown', e => { cancelAnimationFrame(vuelo); mapa.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) mov = 0; dist = 0; });
  mapa.addEventListener('pointermove', e => { const a = P.get(e.pointerId); if (!a) return; const dx = e.clientX - a[0], dy = e.clientY - a[1]; mov += Math.abs(dx) + Math.abs(dy); a[0] = e.clientX; a[1] = e.clientY; if (P.size === 1) { if (mov > 6) { vista.x -= dx / vista.s; vista.y -= dy / vista.s; acota(); movido(); pide(1); } } else { const [u, w] = [...P.values()], d = Math.hypot(u[0] - w[0], u[1] - w[1]); if (dist) zoom(d / dist, (u[0] + w[0]) / 2, (u[1] + w[1]) / 2); dist = d; mov = 99; } });
  const fin = e => { P.delete(e.pointerId); dist = 0; if (e.type === 'pointerup' && mov <= 6) { if (e.timeStamp - ult < 300) { zoom(1.7, e.clientX, e.clientY); ult = 0; } else { ult = e.timeStamp; toca(e.clientX, e.clientY); } } };
  mapa.addEventListener('pointerup', fin); mapa.addEventListener('pointercancel', fin); mapa.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
  mapa.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { vista.x += d[0] * 60 / vista.s; vista.y += d[1] * 60 / vista.s; acota(); movido(); pide(1); } else if ('+-'.includes(e.key)) zoom(e.key === '+' ? 1.3 : 1 / 1.3, ...centro()); else if (e.key === 'Enter') toca(...centro()); else return; e.preventDefault(); });
  $('#b-mas').onclick = () => zoom(1.4, ...centro()); $('#b-menos').onclick = () => zoom(1 / 1.4, ...centro());
  const pc = document.createElement('canvas').getContext('2d');
  window.toca = (X, Y) => {
    let [x, y] = aM(X, Y), nota = ''; if (x < 0 || y < 0 || x > DATA.w || y > DATA.h) return;
    if (pc.isPointInPath(TIERRA, x, y)) { let ok = 0; for (let r = 60; r < 6000 && !ok; r += 60) for (let a = 0; a < 360; a += 10) { const u = x + Math.cos(a * rad) * r, w = y + Math.sin(a * rad) * r; if (u > 0 && w > 0 && u < DATA.w && w < DATA.h && !pc.isPointInPath(TIERRA, u, w)) { nota = `Has tocado tierra. Te mostramos el mar más cercano, a ${r < 1000 ? r + ' m' : nf(r / 1000) + ' km'}.`; x = u; y = w; ok = 1; break; } } if (!ok) return; }
    const c = (v, d) => v.toFixed(3).replace('.', ',').replace('-', '−'); S.punto = { x, y, n: `Mar, ${c(DATA.N - y / DATA.KY)}, ${c(DATA.W + x / DATA.KX)}`, nota, ...sitioEn(x, y), b: null }; S.hoja === 'baja' && !ancho() ? hoja('media') : (S.panel = true, dispone(), centra(), pide());
  };
}
{ // hoja
  const cab = $('#cab'); let p = null; const ORD = ['baja', 'media', 'entera'];
  cab.addEventListener('pointerdown', e => { if (ancho()) return; p = { y: e.clientY, h: S._h, m: 0, id: e.pointerId, ob: e.target }; });
  addEventListener('pointermove', e => { if (!p || e.pointerId !== p.id) return; const d = p.y - e.clientY; if (Math.abs(d) > 6) { p.m = 1; app.classList.add('arrastra'); } if (p.m) { const a = altos(); S._arr = clamp(p.h + d, a.baja, innerHeight - (tablet() ? 88 : 78) - MU()); app.style.setProperty('--hoja', S._arr + 'px'); S._h = S._arr; medidas(); pide(1); } });
  addEventListener('pointerup', e => { if (!p || e.pointerId !== p.id) return; const u = p; p = null; app.classList.remove('arrastra'); if (!u.m) return; const a = altos(), h = S._arr, d = h - u.h; let m = ORD.reduce((x, k) => Math.abs(a[k] - h) < Math.abs(a[x] - h) ? k : x, 'baja'); if (m === S.hoja && Math.abs(d) > 45) m = ORD[clamp(ORD.indexOf(m) + Math.sign(d), 0, 2)]; hoja(m); cab._no = performance.now(); });
  addEventListener('pointercancel', () => { if (p) { p = null; app.classList.remove('arrastra'); hoja(S.hoja); } });
  cab.addEventListener('click', e => { if (performance.now() - (cab._no || 0) < 250) return; if (e.target.closest('.cer')) { if (ancho()) { S.panel = false; dispone(); pide(); } else hoja('baja'); S.punto = null; $('#b-ajustes').focus({ preventScroll: true }); return; } if (ancho()) return; if (e.target.closest('.exp')) hoja(S.hoja === 'baja' ? 'media' : S.hoja === 'media' ? 'entera' : 'media'); else if (S.hoja === 'baja') hoja('media'); });
  $('#cuerpo').addEventListener('click', e => { const a = e.target.closest('[data-ir]'), b = e.target.closest('[data-sitio]'); if (a) ir(+a.dataset.ir, true); if (b) { S.sel = +b.dataset.sitio; S.punto = null; $('#cuerpo').scrollTop = 0; centra(); pide(); } });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#ajustes').open && S.hoja !== 'baja' && !ancho()) { hoja(S.hoja === 'entera' ? 'media' : 'baja'); } });
}
$('#placa').onclick = () => { const v = $('#placa')._dest; if (!v) return; S.sel = v.i; S.punto = null; S.panel = true; dispone(); centra(); ir(v.t, true); };
$('#b-ahora').onclick = () => ir(AHORA, true);
$('#b-centrar').onclick = () => { if (ancho() && !S.panel) { S.panel = true; dispone(); } S.hoja === 'baja' && !ancho() ? vuelve() : centra(); pide(); };
const pon_tema = n => { S.tema = n; tema(); guarda(); pide(); };
$('#b-tema').onclick = () => pon_tema($('#b-tema').dataset.sig);
$('#b-ajustes').onclick = () => { for (const k of ['modo', 'capa', 'tema', 'estado']) document.querySelectorAll(`[name=${k}]`).forEach(r => r.checked = r.value === S[k]); $('#especie').value = S.especie; $('#ajustes').showModal(); };
$('#ajustes').addEventListener('click', e => { if (e.target === $('#ajustes')) $('#ajustes').close(); });
$('#especie').innerHTML = Object.entries(ESP).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('');
const elige = () => { const v = ventana(dia(S.t)); S.sel = v.nada ? (peligro(S.t) ? 0 : ranking(S.t)[0].i) : v.i; };
$('#ajustes').addEventListener('change', e => { const k = e.target.id === 'especie' ? 'especie' : e.target.name; S[k] = e.target.value; if (k === 'tema') tema(); if (k === 'modo' || k === 'especie') elige(); guarda(); pide(); });
addEventListener('resize', () => { S._arr = undefined; dispone(true); pide(); });

/* ---------- Arranque ---------- */
tema(); if (!ESP[S.especie]) S.especie = 'lubina'; elige();
document.fonts.ready.then(() => { dispone(true); if (S.hoja !== 'baja' && !ancho()) centra(); pide(); });
Promise.all(['800 20px SofiaX', '700 20px SofiaC', '500 16px Sofia'].map(f => document.fonts.load(f))).then(() => pide());
