(function () {
  const M = window.Modelo, C = window.Carta, $ = s => document.querySelector(s), R = document.documentElement;
  const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], LARGO = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], NUM = [27, 28, 29, 30, 31, 1, 2];
  /* iconos: trazo 1,7 en rejilla de 24 */
  const IC = { mas: 'M12 5v14M5 12h14', menos: 'M5 12h14', cierra: 'M6 6l12 12M18 6L6 18', izq: 'M14.5 5l-7 7 7 7', der: 'M9.5 5l7 7-7 7', ajustes: 'M4 7h9M19 7h1M4 17h1M11 17h9M13 4.5h4v5h-4zM5 14.5h4v5H5z',
    sube: 'M4 19c2.7-2.6 5.3-2.6 8 0 2.7 2.6 5.3 2.6 8 0M12 14V4M7.5 8.500L12 4l4.500 4.500', baja: 'M4 19c2.700-2.600 5.300-2.600 8 0 2.700 2.600 5.300 2.600 8 0M12 4v10M7.500 9.500L12 14l4.500-4.500', parada: 'M4 19c2.700-2.600 5.300-2.600 8 0 2.700 2.600 5.300 2.600 8 0M6 10h12',
    peligro: 'M12 3L22 20.500H2zM12 9.500v5M12 17.200v.600', prohibido: 'M12 3L22 20.500H2zM9 11.500l6 6M15 11.500l-6 6', ok: 'M4 12.500l5 5L20 6.500', sinred: 'M4 4l16 16M5 12.500c1.200-1.100 2.500-1.900 4-2.400M14 9.800c1.900.400 3.600 1.300 5 2.700M9 16.300c1.900-1.300 4.100-1.300 6 0', duda: 'M3 12h4M10 12h4M17 12h4',
    ola: 'M2.500 16c3 0 4-9 9.500-9 3.500 0 5 2.500 4.500 5-1.800-1.500-4.200-.700-4 1.300.200 2 3.500 2.700 9 2.700M2.500 20h19', viento: 'M3 9h11.500a2.700 2.700 0 1 0-2.700-2.700M3 13h15.500a2.700 2.700 0 1 1-2.700 2.700M3 17h7', agua: 'M10 4h4v10.500a4 4 0 1 1-4 0zM12 9v8', fondo: 'M12 3v12M9.500 15h5v5h-5zM4 7h3M4 11h3M17 7h3M17 11h3', corriente: 'M3 8c3-2.500 6-2.500 9 0s6 2.500 9 0M3 16h16M15.500 12.500L19 16l-3.500 3.500', sol: 'M4 18h16M7 18a5 5 0 0 1 10 0M12 5v3.500M4.500 9.500l2.200 2.200M19.500 9.500l-2.200 2.200', luna: 'M18.500 14.500A7.500 7.500 0 1 1 10 5a6 6 0 0 0 8.500 9.500z', coef: 'M5 20V4M5 4h4M5 9h3M5 14h4M5 20h4M13 17V7M10.500 9.500L13 7l2.500 2.500M10.500 14.500L13 17l2.500-2.500' };
  $('#iconos').innerHTML = Object.entries(IC).map(([k, d]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${d.replace(/(?!^)M/g, '|M').split('|').map(p => `<path d="${p}"/>`).join('')}</symbol>`).join('');
  const ic = (n, x = '') => `<svg class="i ${x}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const flecha = (g, n) => `<svg class="i" style="transform:rotate(${g + 180}deg);width:18px;height:18px" role="img" aria-label="${n}"><path d="M12 20V4M7 9l5-5 5 5"/></svg>`;
  const n1 = v => v.toFixed(1).replace('.', ','), hh = t => { let m = Math.round(((t % 24) + 24) % 24 * 60); if (m === 1440) m = 0; return `${String(m / 60 | 0).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const dia = t => Math.max(0, Math.min(6, Math.floor(t / 24))), fecha = d => `${DIA[d]} ${NUM[d]}`, cuando = d => d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : LARGO[d][0].toUpperCase() + LARGO[d].slice(1);
  const PC = ['norte', 'nordeste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste'], pc = g => PC[Math.round(g / 45) % 8];

  let t = M.AHORA, sel = M.zonas[0], pos = 'bajo', cuadro = 0; const ancho = () => innerWidth >= 1100;
  const pel = () => M.peligro(t), valor = (z, a = t) => Math.round(M.indice(z, a));
  const cifra = v => M.estado === 'incierto' ? `${Math.floor((v - 10) / 5) * 5}–${Math.min(100, Math.ceil((v + 10) / 5) * 5)}` : String(v);
  const trazo = n => `<svg class="trazo" viewBox="0 0 30 10" aria-hidden="true"><line x1="0" y1="5" x2="30" y2="5" stroke-dasharray="${['', '2.500 3.500', '9 4', ''][n]}"/></svg>`;
  /* el índice dibujado: siete líneas de agua, tan gruesas como en la carta */
  const tinta = (v, w = 34) => { const b = M.banda(v); return `<svg width="${w}" height="20" viewBox="0 0 ${w} 20" aria-hidden="true">${[4, 10, 16].map(y => `<path d="M0 ${y}q${w / 4} -4 ${w / 2} 0t${w / 2} 0" fill="none" stroke="var(--r${b})" stroke-width="${C.GROSOR[b] + .3}"/>`).join('')}</svg>`; };

  /* --- resumen: siempre habla de hoy, no de la hora elegida --- */
  function resumen() {
    const a = M.AHORA, p = M.tramoPeligro(a), c = M.confianza(a), s = $('#resumen'), e = M.proximo(a), boton = `<button type="button" id="abre" aria-label="Modo y estados" aria-expanded="false" aria-controls="menu">${ic('ajustes')}</button>`;
    const marea = `<span>${ic(M.sube(a) ? 'sube' : 'baja')}Marea ${M.sentido(a).split(',')[0] === 'parada' ? (M.sube(a) ? 'empieza a subir' : 'empieza a bajar') : M.sentido(a)}, ${e[2] ? 'pleamar' : 'bajamar'} ${hh(e[0])}</span>`;
    const conf = `<span>${trazo(c.n)}Confianza ${c.w}</span>`; s.className = '';
    if (M.peligro(a)) { const g = M.siguienteSeguro(a); s.className = 'es-peligro';
      s.innerHTML = `<div class="aler" role="alert"><h1>${ic('peligro')}Hoy no recomendamos pescar desde costa</h1><p>Olas de ${n1(M.olas(a))} m y rachas de ${Math.round(M.racha(a))} km/h. ${g ? `Primer tramo bajo el límite: ${LARGO[dia(g)]} ${NUM[dia(g)]}, de ${hh(Math.ceil(g))} a ${hh(Math.floor((M.tramoPeligro(g) || [M.fin()])[0]))}.` : 'Sin mejora clara en siete días.'}</p></div><div class="seg"><span>Marea ${M.sentido(a).split(',')[0] === 'parada' ? 'parada' : M.sentido(a)}, ${e[2] ? 'pleamar' : 'bajamar'} ${hh(e[0])}<small>Confianza ${c.w} · límite de la demo: 2,5 m o 60 km/h</small></span>${boton}</div>`; return; }
    let d = 0, m = M.mejor(0); while (d < 6 && (!m || m.peligro)) m = M.mejor(++d);
    const franja = M.estado === 'offline' ? `<div class="franja">${ic('sinred')}<span><b>Sin conexión.</b> Previsión de ayer a las 18:05, hace 19 h</span></div>` : M.estado === 'incierto' ? `<div class="franja">${ic('duda')}<span><b>Falta el oleaje.</b> No podemos valorar la seguridad</span></div>` : '';
    const seg = M.estado === 'incierto' ? `<span>Seguridad sin comprobar<small>Rachas de ${Math.round(M.racha(a))} km/h. Mira el mar antes de decidir</small></span>` : `${ic('ok')}<span>${p ? `Sin peligro previsto hasta el ${fecha(dia(p[0]))}, ${hh(p[0])}` : 'Sin peligro previsto en los datos guardados'}<small>Olas ${n1(M.olas(a))} m, rachas ${Math.round(M.racha(a))} km/h. Mira el mar al llegar</small></span>`;
    s.innerHTML = `${franja}<div class="seg">${seg}${boton}</div><div class="mejor plegable"><h1>${M.estado === 'incierto' ? 'Quizá' : 'Mejor'} ${cuando(d).toLowerCase()}: ${hh(m.a)} a ${hh(m.b)}</h1><p class="donde"><b>${m.z.nombre}</b><br>Lubina desde costa</p><p class="num"><small>índice</small> ${cifra(m.v)}</p></div><div class="dos plegable">${marea}${conf}</div>`;
  }

  const listaOrden = () => { if (pel()) return `<p class="frase"><span class="fuera">Ninguna zona recomendada.</span> ${fecha(dia(t))}, ${hh(t)}: olas de ${n1(M.olas(t))} m, rachas de ${Math.round(M.racha(t))} km/h.</p>`;
    const l = M.orden(t); return l.map(o => `<button type="button" class="fila" data-z="${o.z.id}" aria-current="${o.z.id === sel.id}"><span class="o">${o.r}.ª</span><span class="z">${o.z.nombre}<small>${o.z.lecho === 'roca' ? 'Roca' : 'Arena'}, fondo ${Math.round(o.z.prof + M.marea(t))} m${o.eq ? ', equivalente' : ''}</small></span><span class="v">${tinta(o.v)}${cifra(o.v)}</span></button>`).join(''); };

  /* --- frase explicada --- */
  const NOM = { marea: 'Movimiento de marea', olas: 'Oleaje en la zona', luz: 'Luz', estructura: 'Relieve del fondo', fondo: 'Profundidad', agua: 'Temperatura del agua', corriente: 'Corriente', viento: 'Viento', lecho: 'Tipo de fondo', epoca: 'Época del año', lunapresion: 'Luna y presión' };
  const frase = z => { const f = M.factores(z, t), k = Object.keys(f).filter(x => f[x] != null && !['epoca', 'lunapresion', 'lecho'].includes(x)), pd = x => -M.PESOS[x] * Math.log(f[x]);
    const bien = { marea: M.sube(t) ? 'la marea subiendo con fuerza' : 'la marea bajando con fuerza', olas: 'el oleaje moderado', luz: 'la luz baja', estructura: 'el relieve del fondo', fondo: 'la profundidad', agua: `el agua a ${n1(M.agua(t))} °C`, corriente: 'la corriente', viento: 'el viento flojo' };
    const mal = { marea: Math.abs(M.ritmo(t)) < .35 ? 'la marea casi parada' : 'la marea, que ya afloja', olas: M.olas(t) * (.25 + .75 * z.exp) < .7 ? 'el mar demasiado llano aquí' : 'el mar de fondo alto', luz: M.noche(t) ? 'la noche cerrada' : 'la luz de pleno día', estructura: 'el poco relieve del fondo', fondo: 'la profundidad', agua: 'el agua fría', corriente: 'la poca corriente', viento: 'el viento' };
    const b = k.filter(x => f[x] > .8).sort((x, y) => M.PESOS[y] * f[y] - M.PESOS[x] * f[x]).slice(0, 2), w = k.sort((x, y) => pd(y) - pd(x)).filter(x => !b.includes(x) && f[x] < .8).slice(0, 2); const M1 = s => s[0].toUpperCase() + s.slice(1);
    const suma = b.map(x => bien[x]).join(' y '), resta = w.map(x => mal[x]).join(' y '); return suma ? `${M1(suma)} ${b.length > 1 ? 'favorecen' : 'favorece'} a la lubina${resta ? `; ${w.length > 1 ? 'restan' : 'resta'} ${resta}` : ''}.` : `${M1('restan')} ${resta}.`; };

  /* --- curva de marea del día elegido --- */
  function curva(w) {
    const d = dia(t), h = 132, x = u => 8 + (u - d * 24) / 24 * (w - 16), y = v => 96 - v / 4.6 * 72, s = M.sol(d); let p = ''; for (let u = d * 24; u <= d * 24 + 24.01; u += .25) p += `${p ? 'L' : 'M'}${x(u).toFixed(1)} ${y(M.marea(Math.min(u, 162.5))).toFixed(1)}`;
    const ex = M.extremos.filter(e => e[0] >= d * 24 && e[0] < d * 24 + 24), nx = Math.max(24, Math.min(w - 24, x(t))), duda = M.confianza(t).n === 1; const v = sel.id >= 0 ? M.ventana(sel, d) : null, alta = y(M.marea(t)) <= 55; let izq = alta !== M.sube(t); if (nx < 100) izq = false; if (nx > w - 100) izq = true;
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Marea del ${LARGO[d]} ${NUM[d]}: ${ex.map(e => `${e[2] ? 'pleamar' : 'bajamar'} ${hh(e[0])}, ${n1(e[1])} metros`).join('; ')}" style="display:block;font:500 12px Archivo" fill="var(--tinta)">
      <rect x="8" y="10" width="${x(d * 24 + s.sale) - 8}" height="86" fill="var(--noche)"/><rect x="${x(d * 24 + s.pone)}" y="10" width="${w - 8 - x(d * 24 + s.pone)}" height="86" fill="var(--noche)"/>
      <path d="${p}V96H8Z" fill="var(--agua)" opacity=".75"/><path d="${p}" fill="none" stroke="var(--tinta)" stroke-width="1.700" ${duda ? 'stroke-dasharray="6 3"' : ''}/><path d="M8 96H${w - 8}" stroke="var(--tinta)"/>
      ${v && !v.peligro ? `<path d="M${x(v.a)} 14v-5H${x(v.b)}v5" fill="none" stroke="var(--tinta)" stroke-width="2"/>` : ''}
      ${ex.map(e => { const a = x(e[0]), an = a < 30 ? 'start' : a > w - 30 ? 'end' : 'middle'; return `<path d="M${a} 96v5" stroke="var(--tinta)"/><text x="${a}" y="113" text-anchor="${an}" font-weight="600">${hh(e[0])}</text><text x="${a}" y="127" text-anchor="${an}" fill="var(--tinta2)">${n1(e[1])} m</text>`; }).join('')}
      ${d === 0 && Math.abs(t - M.AHORA) > .2 ? `<path d="M${x(M.AHORA)} 14V96" stroke="var(--tinta)" stroke-dasharray="2 3"/><text x="${x(M.AHORA) - 4}" y="24" text-anchor="end">ahora</text>` : ''}
      <path d="M${x(t)} 10V96" stroke="var(--tinta)" stroke-width="2"/><circle cx="${x(t)}" cy="${y(M.marea(t))}" r="5" fill="var(--papel)" stroke="var(--tinta)" stroke-width="2.500"/>
      ${`<text x="${nx + (izq ? -10 : 10)}" y="${alta ? 86 : 40}" text-anchor="${izq ? 'end' : 'start'}" font-weight="600" paint-order="stroke" stroke="var(--papel)" stroke-width="3">${Math.abs(t - M.AHORA) < .2 ? 'ahora ' : hh(t) + ' '}${n1(M.marea(t))} m</text>`}</svg>`;
  }

  function cabecera() {
    const l = M.orden(t), o = l.find(x => x.z.id === sel.id), v = valor(sel);
    $('#cabecera').innerHTML = `<button type="button" id="ant" aria-label="Zona anterior">${ic('izq')}</button><div class="t"><h2>${sel.nombre}</h2><p class="s">${pel() ? '<span class="fuera">No recomendada a esta hora</span>' : o ? `${o.r}.ª de ${l.length}${pos === 'alto' && !ancho() ? '. Datos de demostración' : o.eq ? ', equivalente a otras' : ''}` : `Fondo ${Math.round(sel.prof + M.marea(t))} m`}</p></div><div class="v ${pel() ? 'p' : ''}">${pel() ? ic('prohibido') : cifra(v)}</div><button type="button" id="sig" aria-label="Zona siguiente">${ic('der')}</button>`;
    $('#asa').setAttribute('aria-label', { bajo: 'Abrir la ficha', medio: 'Ampliar la ficha', alto: 'Cerrar la ficha' }[pos]); $('#asa').setAttribute('aria-expanded', pos !== 'bajo');
  }

  function ficha() {
    cabecera(); if (pos === 'bajo') { $('#cuerpo').innerHTML = ''; return; }
    const c = M.confianza(t), p = pel(), v = valor(sel), f = M.factores(sel, t), d = dia(t), s = M.sol(d), lu = M.luna(t), co = M.coef(Math.min(d, 5)), e = M.proximo(t), rel = M.rel(t, sel), q = $('#cuerpo'), y = q.scrollTop;
    const wide = q.clientWidth - parseFloat(getComputedStyle(q).paddingLeft) * 2, col = pos === 'alto' && innerWidth >= 700 ? (wide - 32) / 2 : pos === 'medio' && innerWidth >= 700 && !ancho() ? wide - 352 : wide, sw = 112, peso = Math.max(...Object.values(M.PESOS));
    const fac = Object.keys(NOM).sort((a, b) => M.PESOS[b] - M.PESOS[a]).map(k => { const w = M.PESOS[k] / peso * sw, x = f[k]; return `<tr><th scope="row" class="${x == null ? 'na' : ''}">${NOM[k]}</th><td>${x == null ? '<span class="na">Sin dato, no cuenta</span>' : `<svg width="${sw}" height="14" role="img" aria-label="Cumple ${Math.round(x * 100)} de 100, peso ${Math.round(M.PESOS[k] * 100)} de 100"><rect x=".75" y="1.750" width="${w - 1.5}" height="10.500" fill="none" stroke="var(--borde)"/><rect x=".75" y="1.750" width="${(w - 1.5) * x}" height="10.500" fill="var(--tinta)"/></svg>`}</td></tr>`; }).join('') + '<tr><th scope="row" class="na">Clorofila</th><td><span class="na">Sin dato, no cuenta</span></td></tr>';
    const olas = M.estado === 'incierto' ? '<b>Sin dato</b><small>El modelo no ha respondido</small>' : `<b>${n1(M.olas(t))} m</b> cada ${Math.round(M.periodo(t))} s ${flecha(M.dirOlas(t), 'del ' + pc(M.dirOlas(t)))}<small>Mar del ${pc(M.dirOlas(t))}, medido mar adentro</small>`;
    const fila = (i, n, h) => `<tr><th scope="row">${ic(i)}${n}</th><td>${h}</td></tr>`;
    const sem = [0, 1, 2, 3, 4, 5, 6].filter(k => k * 24 < M.fin()).map(k => { const w = M.ventana(sel, k); if (!w) return ''; return `<tr><th scope="row">${cuando(k)} ${k > 1 ? NUM[k] : ''}</th><td>${w.peligro ? `<span class="fuera">Mar peligroso</span>` : w.plano ? 'Sin una hora claramente mejor' : `${hh(w.a)} a ${hh(w.b)}`}</td><td>${w.peligro ? '' : cifra(w.v)}</td></tr>`; }).join('');
    q.innerHTML = `<div class="col"><div class="par"><div><h3>Índice de condiciones</h3>${p ? `<p class="g">—</p><p><span class="fuera">Retirado por seguridad</span></p>` : `<p class="g">${cifra(v)} <small>de 100</small></p>${tinta(v, 130)}`}</div><div><h3>Confianza</h3><p class="c">${trazo(c.n)}${c.w[0].toUpperCase() + c.w.slice(1)}</p><p>${c.por[0].toUpperCase() + c.por.slice(1)}</p></div></div>
      <p class="frase">${p ? `<span class="fuera">No bajes a esta zona a esta hora.</span> Olas de ${n1(M.olas(t))} m y rachas de ${Math.round(M.racha(t))} km/h; el límite de la demo es de 2,5 m o 60 km/h.` : frase(sel)}</p>
      <section class="bl mar"><h3>Marea ${M.sentido(t)}${M.sentido(t).startsWith('parada') ? '' : `, ${e[2] ? 'pleamar' : 'bajamar'} en ${Math.floor(e[0] - t) ? Math.floor(e[0] - t) + ' h ' : ''}${Math.round((e[0] - t) % 1 * 60)} min`}</h3>${curva(Math.floor(col))}<p class="nota">Coeficiente ≈ ${co.n}, ${co.b}. Amplitud ${n1(co.r)} m en Ría de Foz (MeteoGalicia). Referencia: Brest; otras webs pueden dar valores distintos.</p></section>
      <section class="bl"><h3>Condiciones a las ${hh(t)}</h3><table class="datos">
      ${fila('fondo', 'Fondo', `<b>≈ ${Math.round(sel.prof + M.marea(t))} m</b><small>Carta ${Math.round(sel.prof)} m + marea ${n1(M.marea(t))} m</small>`)}${fila('ola', 'Olas', olas)}${fila('viento', 'Viento', `<b>${Math.round(M.viento(t))} km/h</b> ${rel} ${flecha(M.dirViento(t), 'del ' + pc(M.dirViento(t)))}<small>Del ${pc(M.dirViento(t))}, rachas de ${Math.round(M.racha(t))}</small>`)}
      ${fila('agua', 'Agua', `<b>${n1(M.agua(t))} °C</b><small>Estable esta semana</small>`)}${fila('corriente', 'Corriente', M.corr(t) < .3 ? `<b>Muy débil</b><small>Menos de 0,3 km/h, sin rumbo fiable</small>` : `<b>${n1(M.corr(t))} km/h</b> ${flecha(M.dirCorr(t) + 180, 'hacia el ' + pc(M.dirCorr(t)))}<small>Hacia el ${pc(M.dirCorr(t))}</small>`)}
      ${fila('sol', 'Sol', `<b>${hh(s.sale)} a ${hh(s.pone)}</b><small>${M.noche(t) ? 'Noche' : 'Día'}, nubes ${Math.round(M.nubes(t))} %</small>`)}${fila('luna', 'Luna', `<b>${lu.fase[0].toUpperCase() + lu.fase.slice(1)}, ${Math.round(lu.luz * 100)} %</b><small>Pesa muy poco: la evidencia es débil</small>`)}</table></section>
      ${p ? '' : `<section class="bl"><h3>Qué suma y qué resta</h3><table class="fac">${fac}</table><p class="nota">Largo de la barra: cuánto pesa. Relleno: cuánto se cumple.</p></section>`}
      ${sel.id >= 0 ? `<section class="bl"><h3>Mejor rato de cada día</h3><table class="sem">${sem}</table></section>` : ''}
      ${ancho() ? '' : `<section class="bl"><h3>Zonas a las ${hh(t)}</h3>${listaOrden()}</section>`}
      <section class="bl"><h3>Antes de ir</h3><p class="nota" style="margin:0"><b>Datos de demostración.</b> El índice no está calibrado con capturas. Fondos y previsiones no sirven para navegar. Comprueba licencia, vedas, tallas mínimas y cupos en la web oficial de la Xunta.</p><p class="nota">Fondo: EMODnet 2024, malla de 115 m, referido a la bajamar más baja (LAT). Costa: © OpenStreetMap; a trazos, costa aproximada de EMODnet. Nombres: IGN. Mar y viento: Open-Meteo. Marea: MeteoGalicia.</p></section></div>`;
    q.scrollTop = y;
  }

  /* --- marcas --- */
  const caja = $('#marcas'); const marcas = M.zonas.map(z => { const b = document.createElement('button'); b.type = 'button'; b.className = 'marca'; b.dataset.z = z.id; caja.append(b); return b; }); const cruz = document.createElement('div'); cruz.className = 'marca sel'; cruz.innerHTML = '<i><span class="v">+</span></i>'; caja.append(cruz);
  function ponMarcas() {
    const l = M.orden(t), p = pel(), oc = [], B = C.borde; caja.classList.toggle('duda', M.confianza(t).n === 1);
    l.forEach(o => { const b = marcas[o.z.id], [x, y] = C.aPantalla(o.z.lon, o.z.lat), dentro = x > B.l && x < innerWidth - B.r && y > B.t + 30 && y < innerHeight - B.b + 10; b.className = `marca${p ? ' no' : ''}${o.z.id === sel.id ? ' sel' : ''}`; b.hidden = !dentro; b.style.display = dentro ? '' : 'none';
      b.innerHTML = p ? `<i>${ic('prohibido')}</i>` : `<i><span class="n">${o.r}</span><span class="v">${M.estado === 'incierto' ? '≈' + Math.round(o.v / 5) * 5 : o.v}</span></i>`; b.setAttribute('aria-label', p ? `${o.z.nombre}, no recomendada: mar peligroso` : `${o.z.nombre}, ${o.r}.ª, índice ${cifra(o.v)}`);
      b.style.transform = `translate(${x}px,${y}px) translate(-50%,-${p ? 50 : 78}%)`; if (dentro) oc.push(p ? [x - 18, y - 18, x + 18, y + 18] : [x - 34, y - 36, x + 34, y + 10]); });
    cruz.style.display = sel.id < 0 ? '' : 'none'; if (sel.id < 0) { const [x, y] = C.aPantalla(sel.lon, sel.lat); cruz.style.transform = `translate(${x}px,${y}px) translate(-50%,-78%)`; }
    for (const id of ['#mandos', '#leyenda']) { const r = $(id).getBoundingClientRect(); if (r.width) oc.push([r.left - 2, r.top - 2, r.right + 2, r.bottom + 2]); } const V = 4e3; oc.push([-V, -V, V, B.t + 2], [-V, innerHeight - B.b - 2, V, V], [-V, -V, B.l + 6, V], [innerWidth - B.r - 6, -V, V, V]); return oc;
  }

  /* --- cinta de marea: en móvil el papel corre bajo una aguja fija; en ancho se ve la semana entera --- */
  const tc = $('#tira'), tg = tc.getContext('2d'), cinta = $('#cinta'); const entera = () => innerWidth >= 1100, ph = () => entera() ? (innerWidth - 32) / 162.5 : innerWidth >= 700 ? 19 : 15, tx = u => entera() ? 16 + u * ph() : innerWidth / 2 + (u - t) * ph();
  let rejas = {}; const reja = (c, k) => { if (rejas[k]) return rejas[k]; const q = document.createElement('canvas'); q.width = q.height = 8; const z = q.getContext('2d'); z.strokeStyle = c; z.lineWidth = 1.3; z.beginPath(); z.moveTo(-2, 10); z.lineTo(10, -2); z.moveTo(-2, 2); z.lineTo(2, -2); z.moveTo(6, 10); z.lineTo(10, 6); z.stroke(); return rejas[k] = tg.createPattern(q, 'repeat'); };
  function dibujaTira() {
    const w = cinta.clientWidth, h = cinta.clientHeight, d = Math.min(2, devicePixelRatio || 1), P = C.pal; if (tc.width !== w * d || tc.height !== h * d) { tc.width = w * d; tc.height = h * d; } const g = tg; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    const st = getComputedStyle(R), v = n => st.getPropertyValue(n).trim(), top = 24, by = h - 28, Y = a => by - 3 - a / 4.5 * (by - top - 6), a0 = Math.max(0, entera() ? 0 : t - w / 2 / ph() - 1), a1 = Math.min(162.5, entera() ? 162.5 : t + w / 2 / ph() + 1), fin = M.fin();
    for (let k = 0; k < 7; k++) { const s = M.sol(k); g.fillStyle = v('--noche'); g.fillRect(tx(k * 24 + s.pone - (k ? 0 : 0)), top - 4, tx(k * 24 + 24 + (k < 6 ? M.sol(k + 1).sale : 0)) - tx(k * 24 + s.pone), by - top + 4); if (!k) g.fillRect(tx(0), top - 4, tx(s.sale) - tx(0), by - top + 4); }
    g.beginPath(); g.moveTo(tx(a0), by); for (let u = a0; u <= a1; u += .2) g.lineTo(tx(u), Y(M.marea(u))); g.lineTo(tx(a1), by); g.fillStyle = v('--agua'); g.fill();
    for (const [a, b, dash] of [[a0, 85.3, []], [85.3, a1, [5, 3]]]) { if (b <= a) continue; g.beginPath(); for (let u = Math.max(a, a0); u <= Math.min(b, a1); u += .2) g.lineTo(tx(u), Y(M.marea(u))); g.setLineDash(dash); g.strokeStyle = P.tinta; g.lineWidth = 1.6; g.stroke(); } g.setLineDash([]);
    /* peine del índice: alto, grosor y tono dicen lo mismo */
    const paso = entera() ? .75 : .5; for (let u = Math.max(Math.ceil(a0), M.AHORA); u < Math.min(a1, fin); u += paso) { if (M.peligro(u)) continue; const i = M.indice(sel, u), b = M.banda(i), q = Math.max(2, (i - 38) / 50 * 21); g.fillStyle = P.r[b]; const gw = Math.min(ph() * paso - 1.2, 1.4 + b * .75); g.fillRect(tx(u) - gw / 2, h - 3 - q, gw, q); }
    let pi = null; for (let u = M.AHORA; u <= Math.min(fin, 162.5) + .01; u += .5) { const p = M.peligro(u) && u < fin - .4; if (p && pi == null) pi = u; if (!p && pi != null) { g.fillStyle = reja(P.peligro, 'p' + P.peligro); g.fillRect(tx(pi), top - 4, tx(u) - tx(pi), h - top + 4); g.fillStyle = P.peligro; g.fillRect(tx(pi), h - 5, tx(u) - tx(pi), 5); const x = Math.max(tx(pi) + 4, 6); if (tx(u) - x > 84) { g.fillStyle = P.papel; g.fillRect(x, h - 23, 82, 15); g.fillStyle = P.peligro; g.font = '600 12px Archivo'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('mar peligroso', x + 4, h - 15); } pi = null; } }
    if (fin < 162) { g.fillStyle = P.papel; g.fillRect(tx(fin), 0, tx(170) - tx(fin), h); g.fillStyle = reja(v('--borde'), 'n' + P.tinta); g.fillRect(tx(fin), top - 4, tx(170) - tx(fin), h - top); g.fillStyle = P.papel; g.fillRect(tx(fin) + 12, 40, 158, 20); g.fillStyle = P.tinta; g.font = '600 13px Archivo'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('Sin datos descargados', tx(fin) + 18, 50); }
    /* mejores ratos: llave */
    g.strokeStyle = P.tinta; g.lineWidth = 2; for (let k = 0; k < 7; k++) { const m = M.ventana(sel.id < 0 ? M.zonas[0] : sel, k); if (sel.id < 0 || !m || m.peligro || m.plano) continue; g.beginPath(); g.moveTo(tx(m.a), top); g.lineTo(tx(m.a), top - 5); g.lineTo(tx(m.b), top - 5); g.lineTo(tx(m.b), top); g.stroke(); }
    /* horas y extremos */
    g.fillStyle = P.tinta2; g.textBaseline = 'middle'; g.font = '500 12px Archivo'; g.textAlign = 'center';
    if (entera()) for (let k = 0; k < 7; k++) { const x = tx(k * 24); g.fillStyle = P.tinta; g.textAlign = 'left'; g.font = '600 13.500px Archivo'; g.fillText(cuando(k) + (k > 1 ? ` ${NUM[k]}` : ''), x + 6, 9); if (k) { g.fillRect(x, 0, 1, h); } }
    else { for (const e of M.extremos) { const x = tx(e[0]); if (e[0] > fin || x < -30 || x > w + 30) continue; if (Math.abs(x - w / 2) < 6 && Math.abs(e[0] - t) > .01) {} g.fillStyle = P.tinta; g.font = '600 12px Archivo'; g.fillText(`${hh(e[0])} · ${n1(e[1])} m`, x, 9); } for (let k = 1; k < 7; k++) { const x = tx(k * 24); g.fillStyle = P.tinta; g.fillRect(x, top - 4, 1, by - top + 4); } }
    g.strokeStyle = P.tinta; g.lineWidth = 1; g.beginPath(); g.moveTo(tx(a0), by + .5); g.lineTo(tx(Math.min(a1, fin)), by + .5); for (let u = Math.ceil(a0 / (entera() ? 6 : 1)) * (entera() ? 6 : 1); u < Math.min(a1, fin); u += entera() ? 6 : 1) { g.moveTo(tx(u), by); g.lineTo(tx(u), by - (u % 6 ? 3 : 7)); } g.stroke();
    /* pasado velado, ahora y aguja */
    const xa = tx(M.AHORA); g.globalAlpha = .6; g.fillStyle = P.papel; g.fillRect(0, top - 6, Math.max(0, xa), h); g.globalAlpha = 1; if (Math.abs(t - M.AHORA) > .3) { g.strokeStyle = P.tinta; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(xa, top - 4); g.lineTo(xa, h); g.stroke(); g.setLineDash([]); }
    const x = tx(t); g.fillStyle = P.papel; g.fillRect(x - 3, top - 6, 6, h); g.fillStyle = P.tinta; g.fillRect(x - 1.25, top - 6, 2.5, h); g.beginPath(); g.arc(x, Y(M.marea(t)), 9, 0, 7); g.fillStyle = P.papel; g.fill(); g.lineWidth = 3; g.strokeStyle = P.tinta; g.stroke(); g.beginPath(); g.moveTo(x - 7, h); g.lineTo(x + 7, h); g.lineTo(x, h - 8); g.fillStyle = P.tinta; g.fill();
  }
  function lectura() {
    const d = dia(t), s = M.sol(d), h = t - d * 24, ev = M.extremos.find(e => Math.abs(e[0] - t) < .09), nota = ev ? (ev[2] ? 'pleamar' : 'bajamar') : Math.abs(h - s.sale) < .09 ? 'sale el sol' : Math.abs(h - s.pone) < .09 ? 'se pone el sol' : '', ya = Math.abs(t - M.AHORA) < .02;
    $('#lectura').innerHTML = `<div><p class="h">${ya ? 'Ahora, ' : fecha(d) + ', '}${hh(t)}${nota ? ` <span style="font:500 14px Archivo">${nota}</span>` : ''}</p>${ancho() ? '' : texto()}</div>${ancho() ? texto() : ''}<button type="button" id="ahora" ${ya ? 'disabled' : ''}>Ahora</button>`;
    function texto() { return `<p class="m">Marea ${n1(M.marea(t))} m, ${M.sentido(t).split(',')[0]}. ${M.estado === 'incierto' ? 'Olas sin dato' : `Olas ${n1(M.olas(t))} m`}</p>`; }
    cinta.setAttribute('aria-valuemin', Math.round(M.AHORA * 60)); cinta.setAttribute('aria-valuemax', Math.round(M.fin() * 60)); cinta.setAttribute('aria-valuenow', Math.round(t * 60)); cinta.setAttribute('aria-valuetext', `${LARGO[d]} ${NUM[d]}, ${hh(t)}. Marea ${n1(M.marea(t))} metros, ${M.sentido(t)}. ${pel() ? 'Mar peligroso' : `Índice ${cifra(valor(sel))}`}`);
    document.querySelectorAll('#dias button').forEach((b, k) => b.setAttribute('aria-pressed', k === d));
  }
  function dias() { $('#dias').innerHTML = [0, 1, 2, 3, 4, 5, 6].map(k => { if (k * 24 >= M.fin()) return `<button type="button" disabled><b>${fecha(k)}</b>sin datos</button>`; const m = M.mejor(k), h = u => hh(u).replace(/^0/, '').replace(':00', ''); return `<button type="button" data-d="${k}" aria-label="${cuando(k)}: ${m.peligro ? 'mar peligroso' : `mejor de ${hh(m.a)} a ${hh(m.b)}`}"><b>${k ? fecha(k) : 'hoy'}</b>${m.peligro ? `<span class="p">peligro</span>` : `${h(m.a)}–${h(m.b)} h`}</button>`; }).join(''); }

  function leyenda() { const w = 150; $('#leyenda').innerHTML = pel() ? `<div class="esc"><strong style="color:var(--peligro)">Índice retirado</strong><br>Números: fondo a las ${hh(t)}, m</div><div class="demo">Datos de demostración</div>` : `<div class="esc"><strong>Índice de condiciones</strong><svg width="${w}" height="26" role="img" aria-label="Más grueso, mejor índice">${[0, 1, 2, 3, 4, 5, 6].map(i => `<path d="M${i * 21.4 + 1} 4h19.400M${i * 21.4 + 1} 10h19.400" stroke="var(--r${i})" stroke-width="${C.GROSOR[i] + .4}"/>${i ? `<text x="${i * 21.4}" y="24" text-anchor="middle" fill="currentColor" font-size="12">${i * 10 + 20}</text>` : ''}`).join('')}</svg>Números: fondo a las ${hh(t)}, m</div><div class="demo">Datos de demostración</div>`; }
  function menu() { const op = (n, l, a) => l.map(([k, x]) => `<button type="button" data-${n}="${k}" aria-pressed="${k === a}">${x}</button>`).join('');
    $('#menu').innerHTML = `<h3>Pantalla</h3><div class="opc" style="--c:3">${op('modo', [['claro', 'Día'], ['oscuro', 'Noche'], ['rojo', 'Noche roja']], R.dataset.mode)}</div><h3>Estado de demostración</h3><div class="opc d" style="--c:2">${op('estado', [['normal', 'Normal'], ['peligro', 'Mar peligroso'], ['incierto', 'Confianza baja'], ['offline', 'Sin conexión']], M.estado)}</div><p>El índice es ilustrativo. «Mar peligroso» usa el oleaje real previsto; los demás estados lo reducen al 45 %.</p>`; }

  /* --- composición --- */
  function medidas() {
    const ht = $('#tiempo').offsetHeight; R.style.setProperty('--ht', ht + 'px'); const pt = $('#panel').getBoundingClientRect(), H = innerHeight; let hf = 78;
    if (ancho()) { const b = pos === 'bajo'; C.borde = { l: pt.width, t: 0, r: b ? 0 : pos === 'alto' ? 720 : 408, b: ht + (b ? 0 : 0) }; }
    else { const alto = H - ht - $('#panel').offsetHeight; hf = pos === 'bajo' ? 72 : pos === 'medio' ? Math.min(Math.round(H * .415), 420) : alto + 2; R.style.setProperty('--hf', hf + 'px'); C.borde = { l: 0, t: $('#panel').offsetHeight, r: 0, b: ht + (pos === 'alto' ? alto : hf) }; }
    const B = C.borde, m = ancho() && pos === 'bajo' ? 80 : 0; for (const [k, v] of [['--ml', B.l], ['--mr', B.r], ['--mt', B.t], ['--mb', B.b + m]]) R.style.setProperty(k, v + 'px'); C.sucia();
  }
  function pinta() { cuadro = 0; leyenda(); const oc = ponMarcas(); C.dibuja(t, oc); lectura(); dibujaTira(); const a = document.activeElement?.dataset?.z, enFicha = $('#cuerpo').contains(document.activeElement); ficha(); if (enFicha && a != null) $(`#cuerpo [data-z="${a}"]`)?.focus(); if (ancho()) { $('#orden').innerHTML = `<h3>Zonas a las ${hh(t)}, ${fecha(dia(t))}</h3>${listaOrden()}`; if (a != null && !document.activeElement.isConnected) $(`#orden [data-z="${a}"]`)?.focus(); } }
  const pide = () => { if (!cuadro) cuadro = requestAnimationFrame(pinta); };
  function todo() { R.dataset.sheet = pos; resumen(); menu(); dias(); medidas(); encuadra(); pide(); }
  function hoja(p) { pos = p; R.dataset.sheet = p; medidas(); encuadra(); pide(); $('#cuerpo').scrollTop = 0; }
  function encuadra() { if (sel.lon == null || pos === 'bajo' || (pos === 'alto' && !ancho())) return; const [x, y] = C.aPantalla(sel.lon, sel.lat), B = C.borde; if (x < B.l + 50 || x > innerWidth - B.r - 50 || y < B.t + 50 || y > innerHeight - B.b - 30) { C.vista.x = sel.lon; C.vista.y = sel.lat + .006; C.limita(); C.sucia(); } }
  const elige = (z, abre) => { sel = z; if (abre && pos === 'bajo') hoja('medio'); else { encuadra(); pide(); } };
  const fija = u => { t = Math.max(M.AHORA, Math.min(M.fin() - .01, u)); pide(); };
  let anim = 0; const viaja = u => { cancelAnimationFrame(anim); const a = t, z = performance.now(); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return fija(u); const f = n => { const k = Math.min(1, (n - z) / 420), e = 1 - Math.pow(1 - k, 3); fija(a + (u - a) * e); if (k < 1) anim = requestAnimationFrame(f); }; anim = requestAnimationFrame(f); };
  let av = 0; const avisa = s => { const a = $('#aviso'); a.textContent = s; a.classList.add('ver'); clearTimeout(av); av = setTimeout(() => a.classList.remove('ver'), 2600); };
  const vuelve = id => { const e = document.getElementById(id); if (e) e.focus(); };

  /* --- entradas --- */
  document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) { if (!e.target.closest('#menu')) $('#menu').classList.remove('abierto'); return; } const D = b.dataset;
    if (b.id === 'abre') { const o = $('#menu').classList.toggle('abierto'); b.setAttribute('aria-expanded', o); if (o) $('#menu button').focus(); }
    else if (D.modo) { R.dataset.mode = D.modo; C.paleta(); rejas = {}; menu(); $(`[data-modo=${D.modo}]`).focus(); $('meta[name=theme-color]').content = C.pal.papel; pide(); }
    else if (D.estado) { M.estado = D.estado; R.dataset.estado = D.estado; t = Math.min(t, M.fin() - .01); todo(); $(`[data-estado=${D.estado}]:not(html)`).focus(); }
    else if (D.d) { const m = M.mejor(+D.d); if (!m.peligro) { sel = m.z; viaja(m.pico); } else viaja(+D.d * 24 + 12); }
    else if (D.z) elige(M.zonas[+D.z], true);
    else if (b.id === 'ahora') { viaja(M.AHORA); cinta.focus({ preventScroll: true }); }
    else if (b.id === 'ant' || b.id === 'sig') { const l = M.orden(t).map(o => o.z), i = l.findIndex(z => z.id === sel.id); elige(l[(i + (b.id === 'sig' ? 1 : -1) + l.length) % l.length]); setTimeout(() => vuelve(b.id), 40); }
    else if (b.id === 'asa') { if (!movido) hoja({ bajo: 'medio', medio: 'alto', alto: 'bajo' }[pos]); movido = false; }
    else if (b.id === 'mas' || b.id === 'menos') zoom(b.id === 'mas' ? 1.4 : 1 / 1.4); });
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if ($('#menu').classList.contains('abierto')) { $('#menu').classList.remove('abierto'); vuelve('abre'); } else if (pos !== 'bajo') { hoja('bajo'); vuelve('asa'); } });
  cinta.addEventListener('keydown', e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) fija(t + k * (e.shiftKey ? 1 : 1 / 6)); else if (e.key === 'PageUp') fija(t + 24); else if (e.key === 'PageDown') fija(t - 24); else if (e.key === 'Home') fija(M.AHORA); else if (e.key === 'End') fija(M.fin()); else return; e.preventDefault(); });
  const imanta = () => { const l = M.extremos.map(e => e[0]); for (let k = 0; k < 7; k++) { const s = M.sol(k); l.push(k * 24 + s.sale, k * 24 + s.pone); } l.push(M.AHORA); const c = l.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a); viaja(Math.abs(c - t) < (entera() ? .6 : .4) ? c : Math.round(t * 6) / 6); };
  let ag = null; cinta.addEventListener('pointerdown', e => { cancelAnimationFrame(anim); cinta.setPointerCapture(e.pointerId); ag = { x: e.clientX, t, m: 0 }; if (entera()) fija((e.clientX - 16) / ph()); });
  cinta.addEventListener('pointermove', e => { if (!ag) return; ag.m = Math.max(ag.m, Math.abs(e.clientX - ag.x)); fija(entera() ? (e.clientX - 16) / ph() : ag.t - (e.clientX - ag.x) / ph()); });
  const suelta = e => { if (!ag) return; if (!entera() && ag.m < 5 && e.type === 'pointerup') { t = ag.t; viaja(ag.t + (e.clientX - innerWidth / 2) / ph()); } else imanta(); ag = null; }; cinta.addEventListener('pointerup', suelta); cinta.addEventListener('pointercancel', suelta);
  cinta.addEventListener('wheel', e => { e.preventDefault(); fija(t + (e.deltaY + e.deltaX) / 200); }, { passive: false });
  /* carta */
  const mapa = $('#mapa'), P = new Map(); let g0 = null; const zoom = (k, x, y) => { const B = C.borde; x ??= B.l + (innerWidth - B.l - B.r) / 2; y ??= B.t + (innerHeight - B.t - B.b) / 2; const a = C.aMapa(x, y); C.vista.s *= k; C.limita(); const b = C.aMapa(x, y); C.vista.x += a[0] - b[0]; C.vista.y += a[1] - b[1]; C.limita(); C.sucia(); pide(); };
  mapa.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; mapa.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); g0 = { m: 0 }; });
  mapa.addEventListener('pointermove', e => { const a = P.get(e.pointerId); if (!a) return; const dx = e.clientX - a[0], dy = e.clientY - a[1], K = Math.cos(43.7 * Math.PI / 180); g0.m += Math.abs(dx) + Math.abs(dy);
    if (P.size === 2) { const o = [...P.entries()].find(p => p[0] !== e.pointerId)[1], k = Math.hypot(e.clientX - o[0], e.clientY - o[1]) / Math.max(20, Math.hypot(a[0] - o[0], a[1] - o[1])); zoom(k, (e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2); } else { C.vista.x -= dx / K / C.vista.s; C.vista.y += dy / C.vista.s; C.limita(); C.sucia(); pide(); } P.set(e.pointerId, [e.clientX, e.clientY]); });
  mapa.addEventListener('pointerup', e => { if (P.has(e.pointerId) && P.size === 1 && g0.m < 6) { const [lo, la] = C.aMapa(e.clientX, e.clientY); if (!M.prof(lo, la)) avisa('En tierra no hay índice. Toca el mar.'); else elige(M.punto(lo, la), true); } P.delete(e.pointerId); }); mapa.addEventListener('pointercancel', e => P.delete(e.pointerId));
  mapa.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY / 500), e.clientX, e.clientY); }, { passive: false });
  mapa.addEventListener('keydown', e => { const k = 60 / C.vista.s, m = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] }[e.key]; if (m) { C.vista.x += m[0]; C.vista.y += m[1]; C.limita(); C.sucia(); pide(); } else if (e.key === '+' || e.key === '=') zoom(1.3); else if (e.key === '-') zoom(1 / 1.3); else return; e.preventDefault(); });
  /* arrastre de la ficha */
  let fa = null, movido = false; const tir = $('#tirador'); tir.addEventListener('pointerdown', e => { if (ancho()) return; movido = false; fa = { y: e.clientY, h: $('#ficha').offsetHeight, id: e.pointerId }; });
  addEventListener('pointermove', e => { if (!fa) return; const d = fa.y - e.clientY; if (Math.abs(d) > 8 && !movido) { movido = true; $('#ficha').classList.add('arrastra'); if (pos === 'bajo') { pos = 'medio'; R.dataset.sheet = 'medio'; ficha(); } } if (movido) R.style.setProperty('--hf', Math.max(72, fa.h + d) + 'px'); });
  const finA = () => { if (!fa) return; fa = null; if (!movido) return; $('#ficha').classList.remove('arrastra'); const f = $('#ficha').offsetHeight / innerHeight; hoja(f < .22 ? 'bajo' : f < .52 ? 'medio' : 'alto'); setTimeout(() => movido = false, 50); }; addEventListener('pointerup', finA); addEventListener('pointercancel', finA);
  addEventListener('resize', () => { C.medida(); if (ancho() && pos === 'bajo' && !tocado) pos = 'medio'; todo(); }); let tocado = false;

  /* parámetros para capturas: ?modo=&estado=&ficha=&hora=&zona= */
  const u = new URLSearchParams(location.search); if (u.get('modo')) R.dataset.mode = u.get('modo'); if (u.get('estado')) { M.estado = u.get('estado'); R.dataset.estado = M.estado; } if (u.get('hora')) t = Math.max(M.AHORA, +u.get('hora')); pos = u.get('ficha') || (ancho() ? 'medio' : 'bajo');
  const m0 = M.mejor(0); sel = u.get('zona') ? M.zonas[+u.get('zona')] : m0 && m0.z || M.zonas[0]; C.vista.x = -7.484; if (ancho()) C.vista.s = 4000; else if (innerWidth >= 700) { C.vista.s = 5200; C.vista.y = 43.724; } else { C.vista.s = innerWidth * 7.2; C.vista.y = 43.725; }
  document.fonts.load('600 16px Besley').then(() => Promise.all(['italic 500 14px Besley', '600 13px Archivo', '500 12px Archivo'].map(f => document.fonts.load(f)))).finally(() => { C.medida(); C.paleta(); todo(); document.body.dataset.listo = 1; });
  window.__marea = { fija, hoja, elige, M, C, get t() { return t; } };
})();
