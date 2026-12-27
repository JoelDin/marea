/* Datos y cálculo. El índice es ilustrativo; marea, oleaje, viento y agua son previsiones reales del 27/12/2026. */
(function () {
  const D = window.MAREA, G = D.grid, fc = D.fc;
  const bin = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const depth = bin(D.depth), expo = bin(D.exp), stru = bin(D.str);
  const M = window.Modelo = { AHORA: 13 + 1 / 3, FIN: 162.5, estado: 'normal' };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;

  M.prof = (lon, lat) => { const i = Math.round((lon - G.x0) / G.d), j = Math.round((lat - G.y0) / G.d);
    return i < 0 || j < 0 || i >= G.nx || j >= G.ny ? 0 : depth[j * G.nx + i]; };
  const s3 = (arr, lon, lat) => { const x = clamp((lon - G.x0) / G.d / 3, 0, G.nx3 - 1.01), y = clamp((lat - G.y0) / G.d / 3, 0, G.ny / 3 - 1.01), i = x | 0, j = y | 0, a = x - i, b = y - j, n = G.nx3;
    return mix(mix(arr[j * n + i], arr[j * n + i + 1], a), mix(arr[(j + 1) * n + i], arr[(j + 1) * n + i + 1], a), b) / 255; };
  M.expos = (lon, lat) => s3(expo, lon, lat); M.estru = (lon, lat) => s3(stru, lon, lat);

  /* --- series --- */
  const ser = (k, t) => { const i = clamp(Math.floor(t), 0, fc[k].length - 2), a = fc[k][i], b = fc[k][i + 1]; return a == null ? null : b == null ? a : mix(a, b, clamp(t - i, 0, 1)); };
  const ang = (k, t) => fc[k][clamp(Math.round(t), 0, fc[k].length - 1)];
  // En los estados tranquilos el oleaje real se reduce: el previsto para estos días supera el límite desde costa.
  M.olas = t => ser('hs', t) * (M.estado === 'peligro' ? 1 : .45);
  M.periodo = t => ser('tp', t); M.dirOlas = t => ang('hd', t);
  M.viento = t => ser('ws', t); M.racha = t => ser('wg', t); M.dirViento = t => ang('wd', t);
  M.agua = t => ser('sst', t); M.corr = t => ser('cv', t); M.dirCorr = t => ang('cd', t); M.nubes = t => ser('cc', t); M.presion = t => ser('pr', t);

  /* --- marea: coseno entre extremos --- */
  const T = D.tide; M.extremos = T;
  M.marea = t => { let i = 0; while (i < T.length - 2 && T[i + 1][0] <= t) i++; const a = T[i], b = T[i + 1]; const k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
    return a[1] + (b[1] - a[1]) * (1 - Math.cos(Math.PI * k)) / 2; };
  M.ritmo = t => (M.marea(t + .1) - M.marea(t - .1)) / .2;
  M.proximo = t => T.find(e => e[0] > t + .02) || T[T.length - 1];
  M.sentido = t => { const c = T.find(e => Math.abs(e[0] - t) < .34); if (c) return c[2] ? 'parada, pleamar' : 'parada, bajamar'; return M.proximo(t)[2] ? 'subiendo' : 'bajando'; };
  M.sube = t => !!M.proximo(t)[2];
  const R = []; T.forEach((e, i) => { if (e[2]) { const l = [T[i - 1], T[i + 1]].filter(Boolean); R.push([e[0], e[1] - l.reduce((s, x) => s + x[1], 0) / l.length]); } });
  M.coef = d => { const k = R.findIndex(r => r[0] >= d * 24), g = i => R[clamp(i, 0, R.length - 1)][1], c = i => 100 * (g(i - 1) + 2 * g(i) + g(i + 1)) / 4 / 3.71, v = (c(k) + c(k + 1)) / 2;
    const n = Math.round(v / 5) * 5; return { n, r: g(k), b: n >= 95 ? 'marea muy viva' : n >= 70 ? 'marea viva' : n >= 45 ? 'marea muerta' : 'marea muy muerta' }; };

  /* --- sol y luna --- */
  M.sol = d => { const n = 361 + d, g = 2 * Math.PI / 365 * (n - 1 + .5), eq = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
    const dec = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g), la = 43.72 * Math.PI / 180;
    const ha = Math.acos(Math.cos(90.833 * Math.PI / 180) / (Math.cos(la) * Math.cos(dec)) - Math.tan(la) * Math.tan(dec)) * 180 / Math.PI, mid = (720 + 4 * 7.48 - eq) / 60 + 1;
    return { sale: mid - ha / 15, pone: mid + ha / 15 }; };
  M.luna = t => { const e = (Date.UTC(2026, 11, 27) / 864e5 - 10962.7597 + t / 24) % 29.530588, f = (1 - Math.cos(2 * Math.PI * e / 29.530588)) / 2;
    return { edad: e, luz: f, fase: f > .98 ? 'llena' : f < .02 ? 'nueva' : e < 14.77 ? 'creciente' : 'menguante' }; };
  M.noche = t => { const d = Math.floor(t / 24), s = M.sol(d), h = t - d * 24; return h < s.sale || h > s.pone; };

  /* --- seguridad: valores cautos de la demo, nunca parte del índice --- */
  M.LIM = { ola: 2.5, racha: 60 };
  M.peligro = t => (M.estado !== 'incierto' && M.olas(t) >= M.LIM.ola) || M.racha(t) >= M.LIM.racha;
  M.tramoPeligro = t => { let a = t; const fin = M.fin(); while (a < fin && !M.peligro(a)) a += .5; if (a >= fin) return null; let b = a; while (b < fin && M.peligro(b)) b += .5; return [a, b]; };
  M.siguienteSeguro = t => { for (let a = t; a < M.fin() - 6; a += .5) { let ok = true; for (let k = 0; k <= 6 && ok; k += .5) ok = !M.peligro(a + k); if (ok) return a; } return null; };
  M.fin = () => M.estado === 'offline' ? 96 : M.FIN;

  /* --- factores del índice, cada uno 0..1 --- */
  const P = M.PESOS = { marea: .15, olas: .15, luz: .13, estructura: .14, fondo: .12, agua: .06, corriente: .06, viento: .07, lecho: .04, epoca: .05, lunapresion: .03 };
  const tz = (v, a, b, c, d, lo) => v <= a ? lo : v < b ? mix(lo, 1, (v - a) / (b - a)) : v <= c ? 1 : v < d ? mix(1, lo, (v - c) / (d - c)) : lo;
  const F = {
    marea: t => clamp(.16 + .84 * Math.min(1, Math.abs(M.ritmo(t)) / .82) * (M.sube(t) ? 1 : .9), 0, 1),
    olas: (t, e) => tz(M.olas(t) * (.25 + .75 * e), .1, .75, 1.7, 3, .1),
    luz: t => { const d = Math.floor(t / 24), s = M.sol(d), h = t - d * 24, q = Math.min(Math.abs(h - s.sale + .3), Math.abs(h - s.pone - .3)); return Math.max(Math.exp(-q * q / 2.6), M.noche(t) ? .5 : .2 + .15 * M.nubes(t) / 100); },
    estructura: s => .04 + .96 * Math.min(1, s * 1.1), fondo: p => tz(p, 0, 4, 13, 40, .06),
    agua: t => tz(M.agua(t), 7, 15, 20, 26, .1), corriente: t => clamp(.55 + (M.corr(t) || 0) * .3, 0, 1),
    viento: (t, r) => clamp(1 - Math.max(0, M.viento(t) - 9) / 42, .1, 1) * (r === 'de mar' ? .82 : 1),
    epoca: () => .7, lunapresion: () => .6
  };
  const sinOla = () => M.estado === 'incierto';
  M.rel = (t, s) => { if (s.cara == null) return ''; const a = Math.abs(((M.dirViento(t) - s.cara + 540) % 360) - 180); return a < 55 ? 'de mar' : a > 125 ? 'de tierra' : 'cruzado'; };
  M.factores = (s, t) => ({ marea: F.marea(t), olas: sinOla() ? null : F.olas(t, s.exp), luz: F.luz(t), estructura: F.estructura(s.str), fondo: F.fondo(s.prof + M.marea(t)), agua: F.agua(t), corriente: F.corriente(t), viento: F.viento(t, M.rel(t, s)), lecho: s.lecho === 'arena' ? .75 : s.lecho ? 1 : .88, epoca: .7, lunapresion: .6 });
  M.indice = (s, t) => { const f = M.factores(s, t); let a = 0, w = 0; for (const k in P) if (f[k] != null) { a += P[k] * Math.log(f[k]); w += P[k]; } return 100 * Math.exp(a / w); };
  // Versión rápida para el mapa: parte fija por punto + parte del tiempo + tabla por exposición.
  M.fijo = (p, e, s) => P.estructura * Math.log(F.estructura(s)) + P.fondo * Math.log(F.fondo(p + 2));
  M.tiempo = t => { const g = P.marea * Math.log(F.marea(t)) + P.luz * Math.log(F.luz(t)) + P.agua * Math.log(F.agua(t)) + P.corriente * Math.log(F.corriente(t)) + P.viento * Math.log(F.viento(t, '')) + P.lecho * Math.log(.88) + P.epoca * Math.log(.7) + P.lunapresion * Math.log(.6);
    const lut = new Float32Array(256), W = sinOla() ? 1 - P.olas : 1; for (let i = 0; i < 256; i++) lut[i] = sinOla() ? 0 : P.olas * Math.log(F.olas(t, i / 255)); return { g, lut, W }; };
  M.banda = v => clamp(Math.floor(v / 10) - 2, 0, 6);

  M.confianza = t => { const h = t - M.AHORA;
    if (M.estado === 'incierto') return { n: 1, w: 'baja', por: 'falta el oleaje: el modelo no ha respondido' };
    if (M.estado === 'offline') return { n: 1, w: 'baja', por: 'previsión descargada hace 19 h' };
    if (h > 72) return { n: 1, w: 'baja', por: `previsión a ${Math.round(h / 24)} días` };
    return { n: 2, w: 'media', por: 'oleaje de un punto a 17 km, mar adentro' }; };

  /* --- zonas: punto de lance en el agua; todo se lee de la rejilla --- */
  M.zonas = [
    ['Punta Roncadoira', -7.5239, 43.7369, -7.5250, 43.7392, 340, 'roca'], ['Praia de Lago', -7.4787, 43.7095, -7.4722, 43.7108, 60, 'arena'],
    ['Punta de Morás', -7.4671, 43.7233, -7.4650, 43.7250, 20, 'roca'], ['Praia do Esteiro', -7.5602, 43.7117, -7.5625, 43.7150, 320, 'arena'],
    ['Cabo de San Cibrao', -7.4379, 43.7011, -7.4350, 43.7040, 20, 'roca'], ['Punta Mintiña', -7.4071, 43.6893, -7.4050, 43.6915, 25, 'roca'], ['Praia de Portocelo', -7.5145, 43.7213, -7.5120, 43.7275, 10, 'arena']
  ].map(([nombre, lon, lat, a, b, cara, lecho], id) => ({ id, nombre, lon, lat, cara, lecho, prof: Math.max(2, M.prof(a, b)), exp: M.expos(a, b), str: M.estru(a, b) }));
  M.punto = (lon, lat) => ({ id: -1, nombre: 'Punto de la carta', lon, lat, cara: null, lecho: null, prof: M.prof(lon, lat), exp: M.expos(lon, lat), str: M.estru(lon, lat) });
  M.orden = t => { const l = M.zonas.map(z => ({ z, v: Math.round(M.indice(z, t)) })).sort((a, b) => b.v - a.v); let lead = null, r = 0; l.forEach((o, i) => { if (lead == null || lead - o.v > 3) { lead = o.v; r = i + 1; } o.r = r; }); l.forEach(o => o.eq = l.filter(x => x.r === o.r).length > 1); return l; };

  /* --- ventanas de 1 a 3 horas --- */
  M.ventana = (z, dia) => { const a = Math.max(dia * 24, Math.ceil(M.AHORA)), b = Math.min(dia * 24 + 24, Math.floor(M.fin())), v = []; for (let t = a; t < b; t++) v.push([t, M.peligro(t) || M.peligro(t + .5) || M.peligro(t + 1) ? -1 : M.indice(z, t + .5)]);
    if (!v.length) return null; const ok = v.filter(x => x[1] >= 0); if (!ok.length) return { peligro: true }; let m = v.reduce((p, x) => x[1] > p[1] ? x : p), i = v.indexOf(m), j = i;
    while (j - i < 2) { const l = i > 0 ? v[i - 1][1] : -1, r = j < v.length - 1 ? v[j + 1][1] : -1; if (Math.max(l, r) < m[1] - 6 || Math.max(l, r) < 0) break; l > r ? i-- : j++; }
    const plano = m[1] - Math.min(...ok.map(x => x[1])) < 6; return { z, a: v[i][0], b: v[j][0] + 1, v: Math.round(m[1]), pico: m[0] + .5, plano, parte: ok.length < v.length }; };
  M.mejor = dia => { let m = null, pel = false; for (const z of M.zonas) { const w = M.ventana(z, dia); if (!w) continue; if (w.peligro) { pel = true; continue; } if (!m || w.v > m.v) m = w; } return m || (pel ? { peligro: true } : null); };
})();
