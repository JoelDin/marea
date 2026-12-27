'use strict';
const $ = s => document.querySelector(s), ico = (n, x = '') => `<svg class="i" aria-hidden="true" ${x}><use href="#i-${n}"/></svg>`;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const ancho = () => innerWidth >= 1100, tablet = () => innerWidth >= 700 && !ancho();
const may = s => s[0].toUpperCase() + s.slice(1);
const nomDia = d => d === 0 ? 'hoy' : d === 1 ? 'mañana' : 'el ' + DIAS[d];
const desde = () => S.desde === 'costa' ? 'desde costa' : 'en barco';
const PXH = () => ancho() ? 17 : 15;
let P, elegido = null;
const spot = () => elegido || SPOTS[S.sel];

/* ---------- Titular ---------- */
function textoMar(t) {
  const m = mar(t), s = seguridad(t), ola = `olas de ${coma(m.hs)} m cada ${Math.round(m.tp)} s`;
  if (sinDatos(t)) return ['desconocido', 'Estado del mar sin datos a esta hora', -1];
  if (s.n === 2) return ['peligro', `Mar peligrosa: ${s.por === 'rachas' ? `rachas de ${Math.round(m.g)} km/h` : ola}`, 2];
  if (s.n === 1) return ['ojo', `Precaución: ${ola}`, 1];
  return ['mar', `Mar practicable: ${ola}`, 0];
}
function textoMarea(t, corto) {
  const a = marea(t), q = a.sube ? 'pleamar' : 'bajamar';
  if (a.parada) { const f = Math.abs(t - a.ant[0]) < 20 ? a.ant : a.prox; return `marea parada en ${f[2] ? 'pleamar' : 'bajamar'}`; }
  return corto ? `la marea ${a.sube ? 'sube' : 'baja'} hasta las ${hora(a.prox[0])}` : `${a.sube ? 'Sube' : 'Baja'} hasta la ${q} de las ${hora(a.prox[0])}`;
}
const niv = c => `<span class="estratos" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= c.n ? 'si' : ''}"></i>`).join('')}</span>`;
let kTit = '';
function titular() {
  const t = S.t, d = diaDe(t), s = seguridad(t), b = mejor(d), c = confianza(b && !elegido && s.n < 2 ? Math.max(t, b.w.a) : t), [ic, tx, n] = textoMar(t);
  const esAhora = Math.abs(t - AHORA) < 10, cuando = esAhora ? 'Ahora' : 'A las ' + hora(t);
  let h, ap;
  if (sinDatos(t)) {
    h = `${may(nomDia(d))}, sin previsión descargada.`; ap = 'Lo guardado llega hasta el martes a las 06:00. Conéctate para ver más días.';
  } else if (s.n === 2) {
    h = `${may(nomDia(d))} no pesques ${S.desde === 'costa' ? 'desde roca ni playa' : 'en barco'}${b ? ` a las ${hora(t)}` : ''}.`;
    let sig = null; for (let k = d; k < 7 && !sig; k++) { const m = mejor(k); if (m && m.w.a > t) sig = [k, m]; }
    ap = `<b>El mar manda sobre cualquier índice.</b> ` + (sig ? `Primera ventana sin aviso: ${nomDia(sig[0])}, de ${hora(sig[1].w.a)} a ${hora(sig[1].w.b)}.` : d === 0 ? `En siete días ninguna ventana baja de ${coma(LIM[S.desde].no).replace(',0', '')} m.` : 'No hay otra ventana sin aviso en lo que queda de previsión.');
  } else if (!b) {
    h = `${may(nomDia(d))} no queda ninguna ventana buena.`; ap = `${cuando}, ${textoMarea(t, 1)}.`;
  } else {
    const w = b.w, z = b.p.nombre;
    if (S.estado === 'incierto') h = `Quizá ${nomDia(d)}, de\u00a0${hora(w.a)} a\u00a0${hora(w.b)}, en ${z}.`;
    else if (w.v < 50) { h = `${may(nomDia(d))}, malas horas para ${ESP[S.especie].pl}.`; }
    else if (w.plana) h = `${may(nomDia(d))}, en ${z}, sin una hora claramente mejor.`;
    else h = `${may(nomDia(d))}, de\u00a0${hora(w.a)}\u00a0a\u00a0${hora(w.b)}, en ${z}.`;
    ap = `${w.v < 50 ? `Lo menos malo, de ${hora(w.a)} a ${hora(w.b)} en ${z}. ` : ''}${cuando}, ${textoMarea(t, 1)}.`;
  }
  const conf = sinDatos(t) || s.n === 2 ? '' : `<span class="conf">${niv(c)}<span>Confianza ${c.w}${c.corta ? ': ' + c.corta : ''}</span></span>`;
  const k = [ic, tx, h, ap, conf, S.estado].join('|'); if (k === kTit) return; kTit = k;
  $('#mar').innerHTML = ico(ic) + `<span>${tx}</span>`; $('#mar').dataset.n = n;
  $('#frase').textContent = h; $('#apoyo').innerHTML = `<span>${ap}</span>${conf}`;
  const r = $('#red'); r.hidden = S.estado !== 'offline'; r.innerHTML = ico('sin-red') + '<span>Sin conexión. Previsión de las 06:10, hace 9 h</span>';
}

/* ---------- Marcadores ---------- */
const orden = () => SPOTS.map((p, i) => ({ p, i, v: indice(p, S.t).v })).sort((a, b) => b.v - a.v);
function marcadores() {
  const o = orden(), mal = seguridad(S.t).n === 2 || sinDatos(S.t), box = $('#marcas');
  if (!box.children.length) box.innerHTML = SPOTS.map((p, i) => `<button class="marca" data-i="${i}"><svg class="pie" viewBox="0 0 12 9"><path d="M0 0h12L6 9Z"/></svg><span class="placa"><span class="n"></span><b></b></span></button>`).join('');
  M.estorbos = []; let puesto = 1;
  o.forEach(({ p, i, v }, k) => {
    const e = box.children[i], [x, y] = aPx(p.x, p.y), sel = !elegido && i === S.sel, tie = k && o[0].v - v <= 3;
    puesto = k && o[k - 1].v - v <= 1 || tie ? puesto : k + 1;
    e.style.transform = `translate(${x}px,${y}px)`; e.classList.toggle('sel', sel); e.classList.toggle('no', mal && !sinDatos(S.t)); e.setAttribute('aria-pressed', sel);
    e.style.zIndex = sel ? 9 : 6 - k;
    e.querySelector('.n').textContent = mal ? '' : puesto; e.querySelector('b').innerHTML = mal ? (sinDatos(S.t) ? '?' : ico('peligro')) : v;
    const c = mal ? null : fondoRampa(v); e.style.setProperty('--c', c ? css(c) : 'var(--papel)'); e.style.setProperty('--ct', c ? css(sobreRampa(v)) : 'var(--tinta)');
    e.setAttribute('aria-label', mal ? `${p.nombre}: ${sinDatos(S.t) ? 'sin datos' : 'no recomendado por el estado del mar'}` : `${p.nombre}, puesto ${puesto}${tie ? ', equivalente al primero' : ''}, índice ${v}`);
    const oculto = M.velo && (M.velo.lado ? x < M.velo.w + 10 : y < M.velo.h + 26); e.style.visibility = oculto || y > M.suelo - 4 || S.hoja === 'alta' && !ancho() ? 'hidden' : '';
    M.estorbos.push([x - 34, y - 46, x + 34, y + 4]);
  });
  let q = $('#punto'); if (elegido) { if (!q) { q = document.createElement('span'); q.id = 'punto'; box.after(q); } const [x, y] = aPx(elegido.x, elegido.y); q.style.transform = `translate(${x}px,${y}px)`; } else q?.remove();
}

/* ---------- Hoja ---------- */
const NOM = { oleaje: 'Oleaje', luz: 'Luz', marea: 'Marea', prof: 'Profundidad', relieve: 'Relieve del fondo', viento: 'Viento', temp: 'Temperatura del agua', luna: 'Luna' };
function valores(r, t) {
  const m = r.c.m, a = r.c.ma, l = luna(t);
  return {
    oleaje: `${coma(m.hs)} m, ${Math.round(m.tp)} s, del ${rumbo(m.dw)}`, luz: momento(t) === 'alba' ? 'amanece' : momento(t) === 'ocaso' ? 'anochece' : momento(t) === 'día' ? 'pleno día' : 'noche',
    marea: a.parada ? 'parada' : a.sube ? 'subiendo' : 'bajando', prof: `unos ${Math.round(r.prof)} m`, relieve: spot().sl > .5 ? 'veriles marcados' : spot().sl > .22 ? 'algo de desnivel' : 'fondo llano',
    viento: `${Math.round(m.w)} km/h del ${rumbo(m.wd)}, ${relViento(r.vt)}`, temp: `${coma(m.sst)} °C`, luna: `${l.n}, ${l.luz} %`,
  };
}
function frase(r, t) {
  const f = r.f, e = r.c.e, bien = Object.keys(f).filter(k => f[k] >= .85 && k !== 'luna').sort((a, b) => PESO[b] - PESO[a]), mal = Object.keys(f).filter(k => f[k] < .66 && k !== 'luna').sort((a, b) => f[a] - f[b]);
  const di = { oleaje: 'el oleaje', luz: 'la luz', marea: 'la marea', prof: 'la profundidad', relieve: 'el relieve del fondo', viento: 'el viento', temp: 'el agua' };
  const lst = bien.slice(0, 2).map(k => di[k]).join(' y '), pl = Math.min(2, bien.length) > 1;
  const A = lst ? `${may(lst)} ${pl ? 'favorecen' : 'favorece'} ${e.n === 'Calamar' ? 'al calamar' : e.n === 'Sargo' ? 'al sargo' : 'a la lubina'}` : 'Nada destaca a favor a esta hora';
  return A + (mal.length ? `, pero ${di[mal[0]]} resta.` : '.');
}
function regla(v) { // regla 0-100 con la escala del mapa y una muesca
  const c = rampa(), n = 14; return `<svg class="regla" viewBox="0 0 280 26" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<rect x="${i * 20}" y="10" width="19" height="9" fill="${css(c[Math.round((i + .5) / n * 100)])}"/>`).join('')}<path d="M${v * 2.8 - 7} 0h14l-7 9Z" fill="var(--tinta)"/><path d="M${v * 2.8} 8v18" stroke="var(--tinta)" stroke-width="2.500"/></svg>`;
}
function curvaMarea(t, W) {
  const d = diaDe(t), H = 150, x = q => (q - d * 1440) / 1440 * W, y = h => 122 - h * 21, pts = []; for (let q = 0; q <= 1440; q += 20) pts.push(x(d * 1440 + q).toFixed(1) + ' ' + y(marea(d * 1440 + q).h).toFixed(1));
  const s = SOL[d], fr = [[0, s.alba, 'noche'], [s.alba, s.dia, 'alba'], [s.dia, s.tarde, 'dia'], [s.tarde, s.noche, 'ocaso'], [s.noche, (d + 1) * 1440, 'noche']].map(([a, b, n], i) => { a = i ? a : d * 1440; return `<rect x="${x(a)}" y="0" width="${x(b) - x(a)}" height="128" fill="${franja(n)}"/>`; }).join('');
  const ev = T.filter(e => e[0] >= d * 1440 && e[0] < (d + 1) * 1440).map(e => { let X = clamp(x(e[0]), 22, W - 22); const bo = X !== x(e[0]) ? 16 : 0, q = X - x(t); if (Math.abs(q) < 30 && Math.abs(t - e[0]) > 5) X = clamp(x(t) + (q < 0 ? -30 : 30), 22, W - 22); return `<text x="${X}" y="${y(e[1]) - (e[2] ? 8 : 24 + bo)}" class="tv">${coma(e[1])} m</text><text x="${X}" y="${y(e[1]) - (e[2] ? -16 : 10 + bo)}" class="th">${hora(e[0])}</text>`; }).join('');
  const marca = (q, tx, c, yy) => `<path d="M${x(q)} 0V128" class="${c}"/><text x="${clamp(x(q), 24, W - 24)}" y="${yy}" class="tm ${c}">${tx}</text>`;
  const ah = d === 0 ? marca(AHORA, 'ahora', 'ah', 144) : '', ot = Math.abs(t - AHORA) > 10 ? `<path d="M${x(t)} 0V128" class="vi"/><circle cx="${x(t)}" cy="${y(marea(t).h)}" r="6" class="bo"/>` + (d === 0 && Math.abs(x(t) - x(AHORA)) < 48 ? '' : `<text x="${clamp(x(t), 24, W - 24)}" y="144" class="tm vi">${hora(t)}</text>`) : `<circle cx="${x(t)}" cy="${y(marea(t).h)}" r="6" class="bo"/>`;
  return `<svg class="marea" viewBox="0 0 ${W} 150" role="img" aria-label="Curva de marea del ${DIAS[d]}: ${T.filter(e => e[0] >= d * 1440 && e[0] < (d + 1) * 1440).map(e => (e[2] ? 'pleamar' : 'bajamar') + ' a las ' + hora(e[0]) + ', ' + coma(e[1]) + ' metros').join('; ')}">${fr}<path d="M${pts.join('L')}L${W} 128L0 128Z" class="ag"/><path d="M${pts.join('L')}" class="li"/>${ah}${ot}${ev}</svg>`;
}
const franja = n => { const d = diaDe(S.t), s = SOL[d], t = { noche: d * 1440 + 60, alba: s.sale + 12, dia: d * 1440 + 800, ocaso: s.pone - 12 }[n]; return S.modo === 'rojo' ? { noche: '#000', alba: '#1c0000', dia: '#2e0000', ocaso: '#1c0000' }[n] : css(rgb(tono(S.modo, t, n === 'alba' || n === 'ocaso' ? 1 : 0))); };
const filas = a => a.map(([k, v, x]) => `<div><dt>${k}</dt><dd>${v}${x ? `<small>${x}</small>` : ''}</dd></div>`).join('');
function hoja() {
  const p = spot(), t = S.t, r = indice(p, t), s = seguridad(t), nada = sinDatos(t), no = s.n === 2 || nada, c = confianza(t), m = mar(t), a = marea(t), sd = SOL[diaDe(t)], l = luna(t), co = coef(t), v = valores(r, t);
  $('#resumen').innerHTML = `<span class="num" ${no ? '' : `style="background:${css(fondoRampa(r.v))};color:${css(sobreRampa(r.v))}"`}>${no ? ico(nada ? 'desconocido' : 'peligro') : r.v}</span><span class="qui"><b>${p.nombre}</b><span>${nada ? 'Sin datos a esta hora' : no ? 'No recomendado' : calidad(r.v)}</span></span><span class="der">${niv(c)}<span>${c.n ? 'Confianza ' + c.w : 'Sin previsión'}</span></span>`;
  $('#asa').setAttribute('aria-expanded', S.hoja !== 'baja'); if (S.hoja === 'baja' && !ancho()) return;
  const inc = S.estado === 'incierto', W = Math.max(300, $('#hoja-cuerpo').clientWidth - 40), Wm = tablet() ? Math.max(300, (W - 64) / 2) : Math.min(W, 620);
  const fs = Object.entries(r.f).filter(([k]) => !(inc && k === 'relieve')).sort((x, y) => (y[1] - .72) * PESO[y[0]] - (x[1] - .72) * PESO[x[0]]);
  const fila = ([k, q]) => `<li><span>${NOM[k]}</span><span class="val">${v[k]}</span><span class="barra" style="--v:${Math.round(q * 100)}%"><i></i></span></li>`;
  const fav = fs.filter(q => q[1] >= .72), con = fs.filter(q => q[1] < .72).reverse();
  const faltan = ['clorofila', ...(inc ? ['corriente', 'tipo de fondo'] : ['tipo de fondo'])];
  const cab = nada ? `<div class="aviso2"><h2>No hay previsión para esta hora</h2><p>La última descarga termina el martes a las 06:00. La marea sí se puede calcular sin conexión.</p></div>`
    : s.n === 2 ? `<div class="aviso2 pel"><h2>${ico('peligro')}No recomendado</h2><p>Con ${s.por === 'rachas' ? `rachas de ${Math.round(m.g)} km/h` : `olas de ${coma(m.hs)} m`} no mostramos índice para ninguna zona. El límite ${desde()} es ${s.por === 'rachas' ? LIM[S.desde].racha + ' km/h' : coma(LIM[S.desde].no) + ' m'}.</p></div>`
    : `<div class="ind"><p class="rot">Índice de condiciones, ${hora(t)}</p><p class="gran"><b>${r.v}</b><span>${calidad(r.v)}</span></p>${regla(r.v)}<p class="lee">${frase(r, t)}</p></div>`;
  const html = `<div class="cab">${cab}<div class="cfz"><p class="rot">Confianza en la previsión</p><p class="cw">${niv(c)}<b>${may(c.w)}</b></p><p>${c.c}</p></div></div>
  <section class="s-marea"><h2>Marea</h2><p class="lee">${may(textoMarea(t))}. Altura a las ${hora(t)}: ${coma(a.h)} m.</p>${curvaMarea(t, Wm)}<p class="nota">Coeficiente ≈ ${co.c}, marea ${co.n}. Amplitud ${coma(a.rango)} m. Horas del puerto de Ría de Foz, a 26 km.</p></section>
  ${nada ? '' : `<section class="s-fact"><h2>${s.n === 2 ? 'Cómo está cada factor' : 'Qué suma y qué resta'}</h2>${fav.length ? `<h3>A favor</h3><ul class="fac">${fav.map(fila).join('')}</ul>` : ''}${con.length ? `<h3>En contra</h3><ul class="fac con">${con.map(fila).join('')}</ul>` : ''}<p class="nota">Sin datos de ${faltan.join(faltan.length > 2 ? ', ' : ' y ').replace(/, ([^,]*)$/, ' y $1')}: no cuentan en el índice y bajan la confianza. La luna pesa muy poco porque hay poca evidencia.</p></section>
  <section class="s-alm"><h2>El mar a las ${hora(t)}</h2><dl>${filas([
    ['Profundidad', `≈ ${Math.round(r.prof)} m`, 'con la marea de esta hora'], ['Agua', `${coma(m.sst)} °C`, 'en superficie'],
    ['Olas', `${coma(m.hs)} m`, `cada ${Math.round(m.tp)} s, del ${rumbo(m.dw)}`], ['Viento', `${Math.round(m.w)} km/h ${ico('flecha', `style="rotate:${m.wd + 180}deg"`)}`, `del ${rumbo(m.wd)}, ${relViento(r.vt)}, rachas de ${Math.round(m.g)}`],
    ['Corriente', inc ? 'sin datos' : `${coma(m.cu)} km/h ${m.cu >= .3 ? ico('flecha', `style="rotate:${m.cd}deg"`) : ''}`, inc ? 'no cuenta en el índice' : m.cu >= .3 ? `hacia el ${rumbo(m.cd)}` : 'casi nula'], ['Presión', `${Math.round(m.p)} hPa`, en(D.met.p, t + 180) < en(D.met.p, t) - 1 ? 'bajando' : en(D.met.p, t + 180) > en(D.met.p, t) + 1 ? 'subiendo' : 'estable'],
    ['Sol', `${hora(sd.sale)} a ${hora(sd.pone)}`, t < sd.pone && t > sd.sale ? `se pone en ${Math.floor((sd.pone - t) / 60)} h ${Math.round(sd.pone - t) % 60} min` : 'bajo el horizonte'], ['Luna', `${l.luz} %`, l.n]])}</dl></section>`}
  <section class="s-vent"><h2>Mejores ventanas en ${p.nombre}</h2><ul class="lista" id="l-vent">${ventanasHtml(p)}</ul></section>
  <section class="s-zon"><h2>Otras zonas a las ${hora(t)}</h2><ul class="lista" id="l-zon">${zonasHtml(no, nada)}</ul></section>
  <p class="nota legal">Datos de demostración. El índice describe condiciones, no capturas. Profundidades y previsiones no sirven para navegar. Consulta licencia, vedas, tallas y cupos en la <a href="https://www.xunta.gal/mar" target="_blank" rel="noopener">Xunta de Galicia</a>, y los avisos costeros en <a href="https://www.meteogalicia.gal" target="_blank" rel="noopener">MeteoGalicia</a>. Profundidad: EMODnet (CC BY 4.0). Costa: © OpenStreetMap (ODbL). Topónimos: IGN (CC BY 4.0). Marea: MeteoGalicia. Mar y viento: Open-Meteo.</p>`;
  const b = $('#hoja-cuerpo'), foco = document.activeElement?.closest?.('#hoja-cuerpo button')?.dataset.k; b.innerHTML = html; if (foco) b.querySelector(`[data-k="${foco}"]`)?.focus();
}
function ventanasHtml(p) {
  const f = []; for (let d = 0; d < 7; d++) { const w = ventana(p, d); if (w) f.push({ d, w }); }
  if (!f.length) return `<li class="vacio">${S.estado === 'offline' ? 'No hay más horas descargadas.' : 'Ninguna: el mar supera el límite toda la semana.'}</li>`;
  const top = f.sort((a, b) => b.w.v - a.w.v).slice(0, 3).sort((a, b) => a.d - b.d);
  return top.map(({ d, w }) => { const q = (w.a + w.b) / 2, a = marea(q), l = momento(q); return `<li><button data-k="v${d}" data-t="${Math.round(q / 10) * 10}"><span class="qd">${may(nomDia(d).replace('el ', ''))}</span><span class="qh">${hora(w.a)} a ${hora(w.b)}</span><span class="qm">${a.parada ? 'marea parada' : a.sube ? 'marea subiendo' : 'marea bajando'}${l === 'día' ? '' : l === 'noche' ? ', de noche' : l === 'alba' ? ', al amanecer' : ', al anochecer'}</span>${w.plana ? '<span class="chip pl">sin pico</span>' : chip(w.v)}</button></li>`; }).join('');
}
const chip = v => `<span class="chip" style="background:${css(fondoRampa(v))};color:${css(sobreRampa(v))}">${v}</span>`;
function zonasHtml(no, nada) {
  if (no) return `<li class="vacio">${nada ? 'Sin datos para comparar zonas.' : 'Con este mar no recomendamos ninguna zona.'}</li>`;
  const o = orden(); return o.map(({ p, i, v }, k) => ({ p, i, v, k })).filter(q => elegido || q.i !== S.sel).map(({ p, i, v, k }) => ({ p, i, v, k, e: k && o[0].v - v <= 3 })).map(({ p, i, v, k, e }) => `<li><button data-k="z${i}" data-z="${i}"><span class="qd">${e ? 1 : k + 1}</span><span class="qh">${p.nombre}</span><span class="qm">${e ? 'equivalente a la primera' : `unos ${Math.round(-p.z + marea(S.t).h)} m de fondo`}</span>${chip(v)}</button></li>`).join('');
}

/* ---------- Tira de tiempo ---------- */
const tc = $('#tira-c'), tg = tc.getContext('2d');
function tira() {
  const w = $('#tira').clientWidth, h = $('#tira').clientHeight, d = devicePixelRatio || 1;
  if (tc.width !== Math.round(w * d) || tc.height !== Math.round(h * d)) { tc.width = Math.round(w * d); tc.height = Math.round(h * d); }
  const g = tg, k = PXH() / 60, x = t => w / 2 + (t - S.t) * k, y0 = 30, base = h, y = v => base - 13 - v * (h - y0 - 34) / 4.3;
  g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = css(P.papel2); g.fillRect(0, 0, w, h);
  SOL.forEach((s, i) => { [[i * 1440, s.alba, 'noche'], [s.alba, s.dia, 'alba'], [s.dia, s.tarde, 'dia'], [s.tarde, s.noche, 'ocaso'], [s.noche, (i + 1) * 1440, 'noche']].forEach(([a, b, n]) => { const X = Math.round(x(a)), X2 = Math.round(x(b)); if (X2 < 0 || X > w) return; g.fillStyle = franja(n); g.fillRect(X, y0, X2 - X, h - y0); }); });
  const a = Math.max(0, S.t - w / 2 / k), b = Math.min(7 * 1440, S.t + w / 2 / k);
  g.beginPath(); g.moveTo(x(a), base); for (let t = a; t <= b; t += 12) g.lineTo(x(t), y(marea(t).h)); g.lineTo(x(b), y(marea(b).h)); g.lineTo(x(b), base); g.closePath();
  g.fillStyle = css(S.modo === 'rojo' ? [48, 0, 0] : P.tinta, S.modo === 'rojo' ? 1 : S.modo === 'claro' ? .17 : .2); g.fill();
  g.beginPath(); for (let t = a; t <= b; t += 12) g.lineTo(x(t), y(marea(t).h)); g.strokeStyle = css(P.tinta); g.lineWidth = 2; g.stroke();
  // horas
  g.font = '500 12px Archivo'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let t = Math.ceil(a / 180) * 180; t <= b; t += 180) { const X = x(t), m = t % 1440 === 0; g.fillStyle = css(P.borde); g.fillRect(X - .5, m ? 0 : 23, 1, m ? h : 7); if (Math.abs(X - w / 2) > 62 && X > 18 && X < w - 18) { g.fillStyle = css(P.tinta2); g.fillText(String(t / 60 % 24).padStart(2, '0'), X, 12); } }
  // ventanas y peligro
  for (let i = 0; i < 7; i++) { const m = mejor(i); if (!m) continue; const X = x(m.w.a), X2 = x(m.w.b); if (X2 < 0 || X > w) continue; const c = fondoRampa(m.w.v); g.fillStyle = css(P.tinta); g.fillRect(X, y0 - 1, X2 - X, 17); g.fillStyle = css(c); g.fillRect(X + 1.5, y0 + .5, X2 - X - 3, 14); g.fillStyle = css(sobreRampa(m.w.v)); g.font = '700 12px Archivo'; g.fillText(m.w.v, (X + X2) / 2, y0 + 8); }
  const raya = trama(css(P.alarma), 7, 1.8, d), pt = g.createPattern(raya, 'repeat'); pt.setTransform(new DOMMatrix().scale(1 / d));
  let ini = null; for (let t = Math.floor(a / 30) * 30; t <= b + 30; t += 30) { const no = t < 7 * 1440 && (seguridad(t).n === 2 && !sinDatos(t)); if (no && ini == null) ini = t; if ((!no || t >= b) && ini != null) { g.fillStyle = pt; g.fillRect(x(ini), y0, x(t) - x(ini), 12); g.fillStyle = css(P.alarma); g.fillRect(x(ini), y0 + 12, x(t) - x(ini), 1.5); ini = null; } }
  if (S.estado === 'offline') { const X = Math.max(0, x(HORIZONTE_OFF)); if (X < w) { g.fillStyle = css(P.papel, .86); g.fillRect(X, y0, w - X, h - y0); g.fillStyle = css(P.tinta); g.fillRect(X, y0, 2, h - y0); g.font = '600 12px Archivo'; g.textAlign = 'left'; g.fillText('Sin descargar', X + 9, h - 18); g.textAlign = 'center'; } }
  // pleamares y bajamares
  for (const e of T) { const X = x(e[0]); if (e[0] < 0 || e[0] > 7 * 1440 || X < 20 || X > w - 20 || S.estado === 'offline' && e[0] > HORIZONTE_OFF - 120 || Math.abs(X - w / 2) < 30) continue; g.fillStyle = css(P.tinta); g.font = '600 12px Archivo'; g.fillText(hora(e[0]), X, e[2] ? y(e[1]) + 13 : y(e[1]) - 11); }
  // ahora
  const X = x(AHORA); if (X > 0 && X < w && Math.abs(X - w / 2) > 4) { g.setLineDash([4, 3]); g.strokeStyle = css(P.tinta); g.lineWidth = 1.5; g.beginPath(); g.moveTo(X, y0); g.lineTo(X, h); g.stroke(); g.setLineDash([]); g.fillStyle = css(P.papel); if (Math.abs(X - w / 2) > 78) { g.fillRect(X - 22, 2, 44, 20); g.fillStyle = css(P.tinta); g.font = '650 12px Archivo'; g.fillText('ahora', X, 12); } }
  // aguja y boya sobre la curva
  g.fillStyle = css(P.tinta); g.fillRect(w / 2 - 1.25, 24, 2.5, h - 24); const Y = y(marea(S.t).h); g.beginPath(); g.arc(w / 2, Y, 9, 0, 7); g.fillStyle = css(P.papel); g.fill(); g.lineWidth = 3; g.strokeStyle = css(P.tinta); g.stroke();
  const di = Math.abs(S.t - AHORA) < 6; $('#aguja').innerHTML = `<b>${hora(S.t)}</b>${di ? ' ahora' : ''}`;
  const e = $('#tira'); e.setAttribute('aria-valuenow', S.t); const z = indice(spot(), S.t), no = seguridad(S.t).n === 2; e.setAttribute('aria-valuetext', `${may(DIAS[diaDe(S.t)])} ${hora(S.t)}, ${textoMarea(S.t)}, ${sinDatos(S.t) ? 'sin datos' : no ? 'mar peligrosa' : 'índice ' + z.v}`);
  $('#b-ahora').hidden = di;
}
let kDias = '';
function dias() {
  const k = [diaDe(S.t), S.estado, S.especie, S.desde, S.modo].join(); if (k === kDias) return; kDias = k;
  const nav = $('#dias'), foco = nav.contains(document.activeElement) ? document.activeElement.dataset.d : null;
  nav.innerHTML = DIAS.map((n, d) => { const b = mejor(d), off = sinDatos(d * 1440 + 720), c = b && fondoRampa(b.w.v); return `<button data-d="${d}" ${d === diaDe(S.t) ? 'aria-current="date"' : ''} aria-label="${may(n)} ${numDia(d)}, ${b ? 'mejor índice ' + b.w.v : off ? 'sin descargar' : 'mar peligrosa todo el día'}"><span>${d === 0 ? 'Hoy' : n.slice(0, 3)} <b>${numDia(d)}</b></span><span class="sello">${b ? `<i style="background:${css(c)};color:${css(sobreRampa(b.w.v))}">${b.w.v}</i>` : off ? '?' : ico('peligro')}</span></button>`; }).join('');
  if (foco != null) nav.children[foco].focus();
}

/* ---------- Leyenda y rosa ---------- */
function esquinas() {
  const no = seguridad(S.t).n === 2, lg = $('#leyenda');
  lg.innerHTML = sinDatos(S.t) || !S.capas.indice ? '' : no ? `<span class="raya"></span><span>Costa no recomendada</span>` : `<span class="lt">Índice</span><span class="tr">${[40, 50, 60, 70, 80, 90].map(v => `<i style="background:${css(rampa()[v])};--p:${v >= 80 ? 1.9 : v >= 65 ? 1.1 : 0}px;"></i>`).join('')}</span><span class="ln"><span>40</span><span>65</span><span>90</span></span>`;
  const s = sol(S.t), m = mar(S.t), c = Math.cos, q = Math.sin, sx = 32 + 23 * q(s.az * RAD), sy = 32 - 23 * c(s.az * RAD), up = s.alt > -.83, W = sinDatos(S.t);
  $('#rosa').innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" class="f"/><circle cx="32" cy="32" r="23" class="a"/>${[0, 90, 180, 270].map(a => `<path d="M32 9v5" transform="rotate(${a} 32 32)" class="a"/>`).join('')}<path d="M32 1.500l4 8h-8Z" class="s"/><circle cx="${sx}" cy="${sy}" r="${up ? 4.5 : 5}" class="${up ? 's' : 'h'}"/>${up ? `<circle cx="${sx}" cy="${sy}" r="7" class="ry"/>` : ''}${W ? '' : `<path d="M32 46V19M26 26l6-7 6 7" transform="rotate(${m.wd + 180} 32 32)" class="v"/>`}</svg><span>${W ? '—' : 'Viento ' + rumbo(m.wd) + ' ' + Math.round(m.w)}</span>`;
  $('#rosa').setAttribute('aria-label', `Norte arriba. ${up ? 'Sol al ' + rumbo(s.az) : 'Sol bajo el horizonte'}.${W ? '' : ` Viento del ${rumbo(m.wd)}, ${Math.round(m.w)} km/h.`}`);
}

/* ---------- Encuadre ---------- */
let anim = 0;
function medir() {
  M.w = innerWidth; M.h = innerHeight; M.dpr = Math.min(devicePixelRatio || 1, 2);
  const W = Math.round(M.w * M.dpr), H = Math.round(M.h * M.dpr); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const pr = $('#portada').getBoundingClientRect(), tr = $('#tiempo').getBoundingClientRect(), ho = $('#hoja');
  document.documentElement.style.setProperty('--col-y', pr.bottom + 10 + 'px');
  M.velo = ancho() ? { w: pr.width, h: M.h, lado: true } : { w: M.w, h: pr.bottom };
  M.suelo = ancho() ? tr.top : Math.min(tr.top, ho.offsetTop);
  document.documentElement.style.setProperty('--suelo', (M.h - M.suelo) + 'px'); document.documentElement.style.setProperty('--techo', $('#barra').getBoundingClientRect().bottom + 'px');
}
function encuadre(todo) { // centra la costa (o la zona elegida) en el hueco libre
  const x0 = M.velo.lado ? M.velo.w : 0, y0 = M.velo.lado ? 0 : M.velo.h, y1 = M.suelo, W = M.w - x0, H = y1 - y0;
  let s = M.s, x, y;
  if (todo) { const f = elegido || S.hoja !== 'baja' && !ancho(); if (f && H < 420) { x = spot().x; y = spot().y + 200; s = Math.max(M.s, 1 / 34); } else { const X = SPOTS.map(p => p.x), Y = SPOTS.map(p => p.y), a = Math.min(...X) - 900, b = ancho() || tablet() ? Math.max(...X) + 800 : SPOTS[2].x + 1500; x = (a + b) / 2; y = (Math.min(...Y) + Math.max(...Y.slice(0, 4))) / 2 + (ancho() ? 1900 : 700); s = clamp(W / (b - a), 1 / 45, 1 / 17); } }
  else { x = spot().x; y = spot().y; }
  const cxm = x - (x0 + W / 2 - M.w / 2) / s, cym = y - (y0 + H * (todo ? .5 : .55) - M.h / 2) / s;
  volar(cxm, cym, s);
}
function volar(x, y, s) {
  cancelAnimationFrame(anim); const a = { x: M.cx, y: M.cy, s: M.s }, t0 = performance.now();
  if (reduce.matches || !M.listo) { M.cx = x; M.cy = y; M.s = s; limitar(); return pedir(); }
  const paso = n => { const k = clamp((n - t0) / 260, 0, 1), e = 1 - (1 - k) ** 3; M.cx = lerp(a.x, x, e); M.cy = lerp(a.y, y, e); M.s = lerp(a.s, s, e); limitar(); pedir(true); if (k < 1) anim = requestAnimationFrame(paso); }; anim = requestAnimationFrame(paso);
}

/* ---------- Pintado ---------- */
let cola = 0, soloMapa = true;
function pedir(m) { if (!m) soloMapa = false; if (!cola) cola = requestAnimationFrame(() => { cola = 0; const sm = soloMapa; soloMapa = true; pintar(sm); }); }
function pintar(sm) {
  P = paleta(S.t);
  if (!sm) {
    const st = document.documentElement.style; for (const k of ['agua', 'tierra', 'papel', 'papel2', 'tinta', 'tinta2', 'regla', 'borde', 'costa', 'foco', 'alarma', 'sobre']) st.setProperty('--' + k, css(P[k]));
    document.documentElement.dataset.modo = S.modo; document.documentElement.dataset.peligro = seguridad(S.t).n === 2 ? 1 : 0; document.documentElement.dataset.hoja = S.hoja; $('#hoja').dataset.pos = S.hoja;
    $('#t-pesca').textContent = `${ESP[S.especie].n}, ${desde()}`; $('#u-luz').setAttribute('href', '#i-' + S.modo);
    titular(); tira(); dias(); esquinas(); hoja(); medir();
  }
  marcadores(); M.estorbos.push(...['#esquina-i', '#esquina-d'].map(q => { const r = $(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })); dibujar(P);
}
const irA = t => { S.t = clamp(Math.round(t), 0, FIN); pedir(); };
function deslizar(t) { cancelAnimationFrame(desl); const a = S.t, t0 = performance.now(); if (reduce.matches) return irA(t); const f = n => { const k = clamp((n - t0) / 420, 0, 1); irA(lerp(a, t, 1 - (1 - k) ** 3)); if (k < 1) desl = requestAnimationFrame(f); }; desl = requestAnimationFrame(f); }
let desl = 0;

/* ---------- Interacción: tira ---------- */
{ const e = $('#tira'); let on = null;
  e.addEventListener('pointerdown', v => { cancelAnimationFrame(desl); on = { x: v.clientX, t: S.t, v: 0, l: v.clientX, n: performance.now(), m: 0 }; e.setPointerCapture(v.pointerId); });
  e.addEventListener('pointermove', v => { if (!on) return; const n = performance.now(), dx = v.clientX - on.l; if (n > on.n) on.v = lerp(on.v, dx / (n - on.n), .4); on.l = v.clientX; on.n = n; on.m = Math.max(on.m, Math.abs(v.clientX - on.x)); irA(on.t - (v.clientX - on.x) / PXH() * 60); });
  const fin = v => { if (!on) return; const o = on; on = null; const r = e.getBoundingClientRect();
    if (o.m < 6) return deslizar(iman(S.t + (v.clientX - r.left - r.width / 2) / PXH() * 60)); // tocar = saltar
    if (performance.now() - o.n > 80) o.v = 0; const dest = S.t - o.v * 170 / PXH() * 60; deslizar(iman(dest)); };
  e.addEventListener('pointerup', fin); e.addEventListener('pointercancel', () => on = null);
  e.addEventListener('wheel', v => { v.preventDefault(); irA(S.t + (v.deltaX || v.deltaY) * .8); }, { passive: false });
  e.addEventListener('keydown', v => { const k = { ArrowRight: 30, ArrowUp: 30, ArrowLeft: -30, ArrowDown: -30, PageUp: 1440, PageDown: -1440 }[v.key]; if (k) irA(Math.round((S.t + k) / 10) * 10); else if (v.key === 'Home') irA(AHORA); else if (v.key === 'End') irA(FIN); else return; v.preventDefault(); });
}
const iman = t => { // se agarra a pleamar, bajamar, orto, ocaso y a "ahora"
  t = clamp(t, 0, FIN); const c = [AHORA, ...T.map(e => e[0]), ...SOL.flatMap(s => [s.sale, s.pone])]; let b = null; for (const q of c) if (Math.abs(q - t) < 16 && (b == null || Math.abs(q - t) < Math.abs(b - t))) b = q; return b ?? Math.round(t / 10) * 10; };
$('#b-ahora').onclick = () => { deslizar(AHORA); $('#tira').focus({ preventScroll: true }); };
$('#dias').onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = +b.dataset.d, m = mejor(d); S.sel = m ? m.i : S.sel; elegido = null; deslizar(d === 0 ? AHORA : m && !m.w.plana ? Math.round((m.w.a + m.w.b) / 20) * 10 : d * 1440 + 720); };

/* ---------- Interacción: mapa ---------- */
{ const pts = new Map(); let ini = null, mov = 0;
  const base = () => { const a = [...pts.values()], x = a.reduce((s, p) => s + p[0], 0) / a.length, y = a.reduce((s, p) => s + p[1], 0) / a.length; return { m: aM(x, y), d: a.length > 1 ? Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) : 0, s: M.s }; };
  cv.addEventListener('pointerdown', e => { cancelAnimationFrame(anim); if (!pts.size) mov = 0; pts.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); ini = base(); ini.p = [e.clientX, e.clientY]; });
  cv.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]); mov = Math.max(mov, Math.hypot(e.clientX - ini.p[0], e.clientY - ini.p[1])); if (mov < 6) return; const a = [...pts.values()], x = a.reduce((s, p) => s + p[0], 0) / a.length, y = a.reduce((s, p) => s + p[1], 0) / a.length; if (a.length > 1) M.s = ini.s * Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) / ini.d; M.cx = ini.m[0] - (x - M.w / 2) / M.s; M.cy = ini.m[1] - (y - M.h / 2) / M.s; limitar(); pedir(true); });
  const fin = e => { if (!pts.delete(e.pointerId)) return; if (pts.size) { ini = base(); ini.p = [...pts.values()][0]; return; } if (mov < 6 && e.type === 'pointerup') { const [x, y] = aM(e.clientX, e.clientY), p = punto(x, y, 'Punto en el mar'); if (p.z < 0) { elegido = p; if (S.hoja === 'baja') S.hoja = 'media'; pedir(); requestAnimationFrame(() => requestAnimationFrame(() => encuadre())); } } };
  cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
  const zum = (k, x = M.w / 2, y = M.h / 2) => { const m = aM(x, y); M.s = clamp(M.s * k, Math.max(M.w / WM, M.h / HM), 1 / 6); M.cx = m[0] - (x - M.w / 2) / M.s; M.cy = m[1] - (y - M.h / 2) / M.s; limitar(); pedir(true); };
  cv.addEventListener('wheel', e => { e.preventDefault(); zum(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
  cv.addEventListener('keydown', e => { const d = 70 / M.s, k = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key]; if (k) { M.cx += k[0]; M.cy += k[1]; limitar(); pedir(true); } else if (e.key === '+') zum(1.3); else if (e.key === '-') zum(1 / 1.3); else return; e.preventDefault(); });
}
$('#marcas').onclick = e => { const b = e.target.closest('button'); if (!b) return; elegido = null; S.sel = +b.dataset.i; if (S.hoja === 'baja') { animarHoja(); S.hoja = 'media'; } pedir(); if (!ancho()) requestAnimationFrame(() => requestAnimationFrame(() => encuadre(true))); };

/* ---------- Interacción: hoja ---------- */
function ponerHoja(p) { if (S.hoja === p) return; animarHoja(); S.hoja = p; if (p === 'baja') $('#hoja-cuerpo').scrollTop = 0; pedir(); requestAnimationFrame(() => requestAnimationFrame(() => { if (p !== 'alta') encuadre(true); })); etiquetaAsa(); }
function animarHoja() { // la hoja sube desde donde estaba; el mapa ya calcula con la altura final
  const h = $('#hoja'), a = h.offsetTop; if (ancho() || reduce.matches) return;
  requestAnimationFrame(() => requestAnimationFrame(() => { const d = a - h.offsetTop; if (d) h.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }); }));
}
const etiquetaAsa = () => $('#asa').setAttribute('aria-describedby', 'resumen');
{ const a = $('#asa'), h = $('#hoja'); let o = null, arr = false;
  a.addEventListener('pointerdown', e => { if (ancho()) return; o = { y: e.clientY, h: h.offsetHeight, l: e.clientY }; arr = false; a.setPointerCapture(e.pointerId); });
  a.addEventListener('pointermove', e => { if (!o) return; if (Math.abs(e.clientY - o.y) > 6) { arr = true; h.classList.add('arrastra'); } if (arr) { o.l = e.clientY; h.style.height = clamp(o.h + o.y - e.clientY, 84, M.h) + 'px'; if (S.hoja === 'baja') { S.hoja = 'media'; pedir(); } } });
  const fin = () => { if (!o) return; const q = o; o = null; h.classList.remove('arrastra'); if (!arr) return; const y = q.h + q.y - q.l, H = innerHeight; h.style.height = ''; S.hoja = '-'; ponerHoja(y < H * .24 ? 'baja' : y < H * .56 ? 'media' : 'alta'); };
  a.addEventListener('pointerup', fin); a.addEventListener('pointercancel', fin);
  a.addEventListener('click', () => { if (arr) return arr = false; ponerHoja({ baja: 'media', media: 'alta', alta: 'baja' }[S.hoja]); });
  a.addEventListener('keydown', e => { const n = ['baja', 'media', 'alta'], i = n.indexOf(S.hoja); if (e.key === 'ArrowUp') ponerHoja(n[Math.min(2, i + 1)]); else if (e.key === 'ArrowDown') ponerHoja(n[Math.max(0, i - 1)]); else return; e.preventDefault(); });
}
$('#hoja-cuerpo').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) deslizar(+b.dataset.t); else if (b.dataset.z) { elegido = null; S.sel = +b.dataset.z; pedir(); if (!ancho()) encuadre(true); } });

/* ---------- Paneles ---------- */
const radio = (g, v, on, t, s, ic = '') => `<label class="op"><input type="radio" name="${g}" value="${v}" ${on ? 'checked' : ''}>${ic ? ico(ic) : ''}<span>${t}${s ? `<small>${s}</small>` : ''}</span></label>`;
const PANEL = {
  pesca: () => ['Qué y desde dónde', `<fieldset><legend>Especie</legend>${Object.entries(ESP).map(([k, e]) => radio('especie', k, S.especie === k, e.n)).join('')}</fieldset><fieldset><legend>Modo de pesca</legend>${radio('desde', 'costa', S.desde === 'costa', 'Desde costa', 'Aviso a partir de olas de 2 m')}${radio('desde', 'barco', S.desde === 'barco', 'En barco', 'Aviso a partir de olas de 1,8 m o rachas de 45 km/h')}</fieldset>`],
  luz: () => ['Modo de pantalla', `<fieldset><legend class="oc">Modo</legend>${radio('modo', 'claro', S.modo === 'claro', 'Claro', 'A pleno sol', 'claro')}${radio('modo', 'oscuro', S.modo === 'oscuro', 'Oscuro', 'En casa o al anochecer', 'oscuro')}${radio('modo', 'rojo', S.modo === 'rojo', 'Rojo', 'De noche, sin deslumbrarte', 'rojo')}</fieldset>`],
  capas: () => ['Capas del mapa', `<fieldset><legend class="oc">Capas</legend>${[['indice', 'Índice de condiciones', 'Puntos: 65 o más. Puntos gruesos: 80 o más'], ['fondo', 'Curvas de profundidad', 'En metros, malla de 115 m'], ['corriente', 'Corriente', 'Una flecha por celda de 8 km. Círculo: casi nula'], ['nombres', 'Nombres']].map(([k, t, s]) => `<label class="op"><input type="checkbox" name="capa" value="${k}" ${S.capas[k] ? 'checked' : ''}><span>${t}${s ? `<small>${s}</small>` : ''}</span></label>`).join('')}</fieldset>`],
  demo: () => ['Datos de demostración', `<p>Costa, fondo y marea son reales. El índice es ilustrativo y el oleaje está rebajado, salvo en «Mar peligrosa». No lo uses para salir a pescar.</p><fieldset><legend>Situación</legend>${radio('estado', 'normal', S.estado === 'normal', 'Día normal')}${radio('estado', 'temporal', S.estado === 'temporal', 'Mar peligrosa', 'Olas de más de 3 m')}${radio('estado', 'incierto', S.estado === 'incierto', 'Confianza muy baja', 'Faltan datos')}${radio('estado', 'offline', S.estado === 'offline', 'Sin conexión', 'Última descarga, hace 9 h')}</fieldset>`],
};
let abierto = null; const pan = $('#panel');
function cerrar(f) { if (!abierto) return; const b = document.querySelector(`[data-panel="${abierto}"]`); b.setAttribute('aria-expanded', false); pan.hidden = true; abierto = null; if (f) b.focus(); }
document.querySelectorAll('[data-panel]').forEach(b => b.onclick = e => { e.stopPropagation(); const k = b.dataset.panel; if (abierto === k) return cerrar(true); cerrar(); abierto = k; const [t, h] = PANEL[k](); pan.innerHTML = `<div class="ph"><h2 id="panel-t">${t}</h2><button class="icono" aria-label="Cerrar">${ico('cerrar')}</button></div>${h}`; pan.hidden = false; pan.dataset.k = k; b.setAttribute('aria-expanded', true); pan.querySelector('input:checked,input,button').focus(); });
pan.addEventListener('click', e => { e.stopPropagation(); if (e.target.closest('.ph button')) cerrar(true); });
pan.addEventListener('change', e => { const i = e.target; if (i.name === 'capa') S.capas[i.value] = i.checked; else { S[i.name] = i.value; if (i.name === 'desde') zonas(); if (i.name !== 'modo') { const b = mejor(diaDe(S.t)); if (b && !elegido) S.sel = b.i; } } guardar(); pedir(); if (i.name !== 'modo' && i.name !== 'capa') requestAnimationFrame(() => requestAnimationFrame(() => encuadre(true))); });
document.addEventListener('click', e => { if (abierto && !pan.contains(e.target)) cerrar(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') abierto ? cerrar(true) : S.hoja !== 'baja' && !ancho() && ponerHoja('baja'); });
const guardar = () => { try { localStorage.setItem('marea-c', JSON.stringify({ modo: S.modo, especie: S.especie, desde: S.desde, capas: S.capas })); } catch { /* sin almacenamiento */ } };

/* ---------- Arranque ---------- */
(async () => {
  try { Object.assign(S, JSON.parse(localStorage.getItem('marea-c') || '{}')); } catch { /* nada */ }
  for (const [k, v] of new URLSearchParams(location.hash.slice(1))) if (k === 't') S.t = clamp(+v, 0, FIN); else if (k === 'capa') S.capas[v] = !S.capas[v]; else if (['modo', 'estado', 'hoja', 'especie', 'desde'].includes(k)) S[k] = v;
  await Promise.all([cargar(), document.fonts.load('600 20px Piazzolla'), document.fonts.load('italic 500 14px Piazzolla'), document.fonts.load('600 14px Archivo')]);
  zonas(); prepararMapa(); S.sel = mejor(diaDe(S.t))?.i ?? 0;
  pintar(); encuadre(true); M.listo = true; document.body.classList.add('listo');
  addEventListener('resize', () => { medir(); encuadre(true); pedir(); });
})();
