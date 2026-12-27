/* Dibujo de la carta en canvas 2D. */
(function () {
  const D = window.MAREA, M = window.Modelo, K = Math.cos(43.7 * Math.PI / 180), Q = 1e-5;
  const C = window.Carta = { vista: { x: -7.478, y: 43.718, s: 3400 }, borde: { l: 0, t: 0, r: 0, b: 0 } };
  const cv = document.getElementById('lienzo'), g = cv.getContext('2d'); let W = 0, H = 0, dpr = 1, pal = null, base = null;
  /* geometría en grados desde la esquina SO, x corregida por la latitud */
  const dec = a => { const o = new Float32Array(a.length); let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; o[i] = x * Q * K; o[i + 1] = y * Q; } return o; };
  const camino = (ls, cierra) => { const p = new Path2D(); for (const l of ls) { const a = dec(l); p.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) p.lineTo(a[i], a[i + 1]); if (cierra) p.closePath(); } return p; };
  const tierra = camino([D.land, ...D.islO, ...D.islD], true), costa = camino([D.solid]), islas = camino(D.islO, true), costaD = camino(D.dash), islasD = camino(D.islD, true);
  const iso = Object.entries(D.iso).map(([z, l]) => [+z, camino(l), l.map(dec)]), cota = Object.values(D.hill).map(l => camino(l));
  const prof = [5, 10, 20].map(z => iso.find(i => i[0] === z));
  const ln = D.wl.map(w => { const a = dec(w.slice(1)), n = a.length / 2, A = new Float32Array(n), E = new Uint8Array(n); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < n; i++) { const x = a[2 * i], y = a[2 * i + 1], lo = x / K + D.W, la = y + D.S, e = M.expos(lo, la); A[i] = M.fijo(M.prof(lo, la) || 2, e, M.estru(lo, la)); E[i] = e * 255; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { k: w[0], a, n, A, E, x0, x1, y0, y1 }; });
  const px = lon => (lon - D.W) * K, py = lat => lat - D.S;

  /* mancha suave bajo las líneas: rejilla de ~240 m */
  const TX = 200, TY = 130, tl = -7.72, tr = -7.24, tb = 43.62, tt = 43.82, tA = new Float32Array(TX * TY), tE = new Uint8Array(TX * TY), tM = new Float32Array(TX * TY);
  for (let j = 0; j < TY; j++) for (let i = 0; i < TX; i++) { const lo = tl + (tr - tl) * (i + .5) / TX, la = tt - (tt - tb) * (j + .5) / TY, k = j * TX + i, p = M.prof(lo, la), e = M.expos(lo, la); tA[k] = M.fijo(p || 3, e, M.estru(lo, la)); tE[k] = e * 255; tM[k] = p ? Math.max(0, Math.min(1, (46 - p) / 16)) : 1; }
  const tc = document.createElement('canvas'); tc.width = TX; tc.height = TY; const tg = tc.getContext('2d'), ti = tg.createImageData(TX, TY);

  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  C.paleta = () => { const s = getComputedStyle(document.documentElement), v = n => s.getPropertyValue(n).trim();
    pal = { mar: v('--mar'), bajo: v('--bajo'), tierra: v('--tierra'), tinta: v('--tinta'), tinta2: v('--tinta2'), iso: v('--iso'), cota: v('--cota'), peligro: v('--peligro'), papel: v('--papel'), r: [0, 1, 2, 3, 4, 5, 6].map(i => v('--r' + i)), velo: +v('--velo') }; pal.rgb = pal.r.map(hex); C.pal = pal; base = null; };
  C.medida = () => { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; base = null; };
  const centro = () => { const b = C.borde; return [b.l + (W - b.l - b.r) / 2, b.t + (H - b.t - b.b) / 2]; };
  C.aPantalla = (lon, lat) => { const [cx, cy] = centro(), v = C.vista; return [cx + (lon - v.x) * K * v.s, cy - (lat - v.y) * v.s]; };
  C.aMapa = (x, y) => { const [cx, cy] = centro(), v = C.vista; return [v.x + (x - cx) / K / v.s, v.y - (y - cy) / v.s]; };
  C.limita = () => { const v = C.vista; v.s = Math.max(2300, Math.min(14000, v.s)); v.x = Math.max(-7.64, Math.min(-7.30, v.x)); v.y = Math.max(43.66, Math.min(43.79, v.y)); };
  const mundo = c => { const [cx, cy] = centro(), v = C.vista; c.setTransform(v.s * dpr, 0, 0, -v.s * dpr, (cx - px(v.x) * v.s) * dpr, (cy + py(v.y) * v.s) * dpr); };
  const plano = c => c.setTransform(dpr, 0, 0, dpr, 0, 0);

  const ROT = [['Mar Cantábrico', -7.452, 43.772, 'M', 0], ['Ría de Viveiro', -7.598, 43.697, 'm', 0], ['Ría do Barqueiro', -7.660, 43.761, 'm', 0], ['Xove', -7.5092, 43.6862, 'p', 0], ['Viveiro', -7.5952, 43.6590, 'p', 0], ['San Cibrao', -7.4448, 43.6935, 'p', 0], ['Burela', -7.3650, 43.6560, 'p', 0], ['Cervo', -7.4112, 43.6716, 'p', 1], ['O Vicedo', -7.6751, 43.7285, 'p', 1],
    ['Illa Ansarón', -7.4908, 43.7355, 'c', 1], ['Os Farallóns', -7.4395, 43.7225, 'c', 0], ['Illa Coelleira', -7.6308, 43.7655, 'c', 0], ['Estaca de Bares', -7.6860, 43.7945, 'c', 0], ['Cabo Burela', -7.3520, 43.6760, 'c', 1], ['Portocelo', -7.5165, 43.7165, 'p', 2], ['Morás', -7.4790, 43.7175, 'p', 2]];
  let cajas = [];
  const cabe = (x, y, w, h) => { for (const c of cajas) if (x < c[2] && x + w > c[0] && y < c[3] && y + h > c[1]) return false; cajas.push([x, y, x + w, y + h]); return true; };

  const sobre = document.createElement('canvas'); // tierra, costa e isóbatas ya dibujadas
  function fondoFijo() { // papel, bajos e isóbatas: solo cambia al mover la carta
    base = base || document.createElement('canvas'); base.width = cv.width; base.height = cv.height; const c = base.getContext('2d'), s = C.vista.s;
    plano(c); c.fillStyle = pal.mar; c.fillRect(0, 0, W, H);
    sobre.width = cv.width; sobre.height = cv.height; encima(sobre.getContext('2d'));
  }
  function encima(c) {
    const s = C.vista.s; mundo(c); c.lineJoin = 'round';
    for (const [z, p] of iso) { c.lineWidth = (z === 20 || z === 50 ? 1.1 : .6) / s; c.strokeStyle = pal.iso; c.setLineDash(z === 5 ? [3 / s, 3 / s] : []); c.stroke(p); } c.setLineDash([]);
    c.fillStyle = pal.tierra; c.fill(tierra);
    c.save(); c.clip(tierra); c.strokeStyle = pal.cota; c.lineWidth = .6 / s; cota.forEach(p => c.stroke(p)); c.restore();
    c.strokeStyle = pal.tinta; c.lineWidth = 1.5 / s; c.stroke(costa); c.stroke(islas);
    c.setLineDash([5 / s, 3.5 / s]); c.lineWidth = 1.2 / s; c.stroke(costaD); c.stroke(islasD); c.setLineDash([]);
  }

  C.dibuja = (t, ocupadas) => {
    if (!pal) C.paleta(); const s = C.vista.s, pel = M.peligro(t), T = M.tiempo(t), duda = M.confianza(t).n === 1;
    if (!base) fondoFijo(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(base, 0, 0);
    /* mancha */
    const d = ti.data, dz = hex(pal.peligro);
    for (let k = 0; k < TX * TY; k++) { const v = Math.exp((tA[k] + T.g + T.lut[tE[k]]) / T.W) * 100, u = Math.max(0, Math.min(5.999, (v - 25) / 10)), i = u | 0, f = u - i, a = pal.rgb[i], b = pal.rgb[i + 1], o = k * 4;
      if (pel) { d[o] = dz[0]; d[o + 1] = dz[1]; d[o + 2] = dz[2]; d[o + 3] = 34 * tM[k]; } else { d[o] = a[0] + (b[0] - a[0]) * f; d[o + 1] = a[1] + (b[1] - a[1]) * f; d[o + 2] = a[2] + (b[2] - a[2]) * f; d[o + 3] = 255 * tM[k] * pal.velo * (duda ? .7 : 1); } }
    tg.putImageData(ti, 0, 0); plano(g); g.imageSmoothingQuality = 'high'; const [x0, y0] = C.aPantalla(tl, tt), [x1, y1] = C.aPantalla(tr, tb); g.drawImage(tc, x0, y0, x1 - x0, y1 - y0);
    /* líneas de agua: el grosor es el índice */
    const paso = [1, 2, 3, 4].find(n => 95 * n * s / 111320 >= 5) || 4, [vx0, vy1] = C.aMapa(0, 0), [vx1, vy0] = C.aMapa(W, H), a0 = px(vx0), a1 = px(vx1), b0 = py(vy0), b1 = py(vy1), sub = Array.from({ length: 7 }, () => new Path2D());
    for (const l of ln) { if (l.k % paso || l.x1 < a0 || l.x0 > a1 || l.y1 < b0 || l.y0 > b1 || (pel && l.k > 10 * paso)) continue; let u = -1;
      for (let i = 0; i < l.n - 1; i++) { const b = pel ? 2 : M.banda(Math.exp((l.A[i] + T.g + T.lut[l.E[i]]) / T.W) * 100), p = sub[b]; if (b !== u) { p.moveTo(l.a[2 * i], l.a[2 * i + 1]); u = b; } p.lineTo(l.a[2 * i + 2], l.a[2 * i + 3]); } }
    mundo(g); g.lineCap = 'butt';
    if (pel) { g.strokeStyle = pal.peligro; g.lineWidth = 1.3 / s; g.setLineDash([7 / s, 5 / s]); g.stroke(sub[2]); g.setLineDash([]); }
    else sub.forEach((p, i) => { g.strokeStyle = pal.r[i]; g.lineWidth = C.GROSOR[i] / s; g.setLineDash(duda ? [5 / s, 3 / s] : []); g.stroke(p); });
    g.setLineDash([]); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(sobre, 0, 0);
    if (pel) { mundo(g); g.strokeStyle = pal.peligro; g.lineWidth = 3.2 / s; g.stroke(costa); }
    textos(t, ocupadas || [], pel); marco();
  };
  C.GROSOR = [.4, .7, 1.1, 1.6, 2.2, 2.9, 3.7];

  const halo = (tx, x, y, col, h) => { g.lineWidth = 3.4; g.strokeStyle = h; g.lineJoin = 'round'; g.strokeText(tx, x, y); g.fillStyle = col; g.fillText(tx, x, y); };
  function textos(t, oc, pel) {
    plano(g); cajas = oc.map(c => c.slice()); g.textAlign = 'center'; g.textBaseline = 'middle'; const z = C.vista.s, fino = z > 5200 ? 2 : z > 3000 ? 1 : 0;
    if (pel) { g.font = '700 13px Archivo'; g.letterSpacing = '3px'; const [x, y] = C.aPantalla(-7.478, 43.7535), w = g.measureText('MAR PELIGROSO').width; if (cabe(x - w / 2, y - 9, w, 18)) halo('MAR PELIGROSO', x, y, pal.peligro, pal.mar); g.letterSpacing = '0px'; }
    for (const [n, lo, la, k, p] of ROT) { if (p > fino) continue; const [x, y] = C.aPantalla(lo, la); if (x < -50 || x > W + 50 || y < 0 || y > H) continue;
      const m = k === 'M' || k === 'm'; g.font = k === 'M' ? 'italic 500 19px Besley' : k === 'm' ? 'italic 500 14px Besley' : k === 'p' ? '600 13px Archivo' : 'italic 500 12.5px Besley'; g.letterSpacing = k === 'M' ? '2px' : '0px'; const w = g.measureText(n).width;
      if (cabe(x - w / 2 - 3, y - 9, w + 6, 18)) halo(n, x, y, m ? pal.iso : pal.tinta, k === 'p' ? pal.tierra : pal.mar); } g.letterSpacing = '0px';
    /* rótulos de las isóbatas */
    g.font = '500 10.5px Archivo'; for (const [z0, , ls] of iso) { if (z0 < 10) continue; let c = 0; for (const a of ls) for (let i = 40; i < a.length / 2 - 4 && c < 3; i += 90) { const lo = a[2 * i] / K + D.W, la = a[2 * i + 1] + D.S, [x, y] = C.aPantalla(lo, la); if (x < 20 || x > W - 20 || y < 20 || y > H - 20) continue; if (!cabe(x - 11, y - 7, 22, 14)) continue; c++;
      let r = Math.atan2(-(a[2 * i + 7] - a[2 * i - 5]), a[2 * i + 6] - a[2 * i - 6]); if (r > 1.57) r -= Math.PI; if (r < -1.57) r += Math.PI; g.save(); g.translate(x, y); g.rotate(r); halo(z0 + ' m', 0, 0, pal.iso, pal.mar); g.restore(); } }
    /* sondas vivas: fondo de la carta + marea a la hora elegida */
    const h = M.marea(t); g.font = '500 12px Besley'; for (const [a, b, d, n] of D.snd) { if (n > fino) continue; const [x, y] = C.aPantalla(D.W + a * Q, D.S + b * Q); if (x < 14 || x > W - 14 || y < 10 || y > H - 10 || !cabe(x - 15, y - 12, 30, 24)) continue; halo(String(Math.round(d + h)), x, y, d < 30 ? pal.tinta : pal.tinta2, pal.mar); }
  }
  function marco() { // borde graduado: cada tramo es un minuto; en latitud, una milla náutica
    const b = C.borde, x0 = b.l, x1 = W - b.r, y0 = b.t, y1 = H - b.b, w = 6; plano(g); g.fillStyle = pal.papel; g.fillRect(x0, y0, w, y1 - y0); g.fillRect(x1 - w, y0, w, y1 - y0);
    g.fillStyle = pal.tinta; const [, la] = C.aMapa(x0, y1), [, lb] = C.aMapa(x0, y0); for (let m = Math.floor(la * 60); m <= lb * 60; m++) if (m % 2) { const p = C.aPantalla(0, (m + 1) / 60)[1], q = C.aPantalla(0, m / 60)[1], u = Math.max(y0, p), v = Math.min(y1, q); if (v > u) { g.fillRect(x0 + 1.5, u, w - 3, v - u); g.fillRect(x1 - w + 1.5, u, w - 3, v - u); } }
    g.fillRect(x0 + w, y0, .75, y1 - y0); g.fillRect(x1 - w - .75, y0, .75, y1 - y0);
    g.font = '500 10.5px Archivo'; g.textAlign = 'left'; g.textBaseline = 'middle'; for (let m = Math.ceil(la * 60); m <= lb * 60; m++) if (m % 2 === 0) { const y = C.aPantalla(0, m / 60)[1]; if (y > y0 + 12 && y < y1 - 60 && cabe(x0 + w, y - 7, 44, 14)) halo(`${Math.floor(m / 60)}°${String(m % 60).padStart(2, '0')}′`, x0 + w + 4, y, pal.tinta2, pal.mar); }
  }
  C.sucia = () => { base = null; };
})();
