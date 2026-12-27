# Prototipo C: Luz atlántica

Abre `index.html` con un navegador actual (doble clic, sin servidor ni conexión). Probado en Chrome.

- **Datos de demostración** (en el mapa): día normal, mar peligrosa, confianza muy baja, sin conexión.
- **Icono de sol, luna o farol**: modo claro, oscuro o rojo.
- **Lubina, desde costa**: especie y modo de pesca. Cambia los límites de seguridad.
- Tira inferior: arrastra, toca o usa las flechas. Re Pág y Av Pág cambian de día, Inicio vuelve a ahora.
- Toca cualquier punto del mar para ver su detalle.

También por dirección: `index.html#modo=rojo&estado=temporal&hoja=media&t=1055`
(`t` en minutos desde el domingo 27 a las 00:00; `estado`: normal, temporal, incierto, offline).

## Qué es real y qué no

Reales, de `fixtures/`: costa, profundidad, relieve, topónimos, mareas de Ría de Foz, viento, presión, temperatura y corriente.
Ilustrativo: el índice, sus pesos, los umbrales de seguridad y la confianza. En «Día normal» el oleaje de la muestra se reduce al 42 %
para tener días pescables; en «Mar peligrosa» va sin tocar. La costa fuera de Xove (OSM cubre desde el oeste de Punta Roncadoira hasta cerca de Cervo)
sale de la línea de 0 m de EMODnet y es más tosca.

## Fuentes y licencias

- Piazzolla (Huerta Tipográfica) y Archivo (Omnibus-Type), SIL OFL 1.1. Textos en `fonts/LICENSE-*.txt`.
- Profundidad: EMODnet Bathymetry DTM 2024, CC BY 4.0. Costa: © OpenStreetMap contributors, ODbL. Topónimos: NGBE, IGN, CC BY 4.0.
- Mareas: MeteoGalicia. Mar y tiempo: Open-Meteo, CC BY 4.0.
