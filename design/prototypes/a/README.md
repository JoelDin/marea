# Prototipo A: Carta grabada

Abrir `index.html` con doble clic. No hay compilación ni peticiones externas.

- Modo y estados: botón de ajustes arriba a la derecha (en escritorio, panel izquierdo).
- Parámetros: `?modo=claro|oscuro|rojo&estado=normal|peligro|incierto|offline&ficha=bajo|medio|alto&hora=16.5&zona=0..6`. `hora` son horas desde el 27/12/2026 a las 00:00.
- `data.js` sale de `preprocess.py` (numpy, scipy, Pillow, contourpy) y de `fixtures/`.

## Datos y licencias

| Contenido | Fuente |
|---|---|
| Fondos, isóbatas, relieve de tierra | EMODnet Bathymetry DTM 2024, CC BY 4.0 |
| Costa en trazo continuo | © colaboradores de OpenStreetMap, ODbL |
| Costa a trazos | Línea de 0 m de EMODnet, aproximada |
| Nombres | NGBE, CC BY 4.0 ign.es; algunos rótulos, situados a mano |
| Mareas, Ría de Foz | MeteoGalicia |
| Oleaje, viento, agua, corriente | Open-Meteo, CC BY 4.0 |

Previsiones reales del 27/12/2026. El índice es ilustrativo. El oleaje va reducido al 45 % salvo en «Mar peligroso».

## Fuentes tipográficas

Besley (`fonts/OFL-Besley.txt`) y Archivo (`fonts/OFL-Archivo.txt`), SIL Open Font License 1.1, recortadas a latín desde `github.com/google/fonts`.
