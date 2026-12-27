# Prototipo B: instrumento de puente

Abrir `index.html` con doble clic. No necesita servidor, compilación ni red.

Parámetros de URL: `tema=claro|oscuro|rojo`, `estado=normal|peligro|baja|offline`, `hoja=baja|media|entera`,
`capa=indice|prof`, `modo=costa|barco`, `especie=lubina|…`, `t=` minutos desde el 27-12-2026 a las 00:00.
Los estados de demostración también se cambian en el botón de ajustes.

## Licencias

- Tipografías: Sofia Sans, Sofia Sans Condensed y Sofia Sans Extra Condensed, SIL Open Font License 1.1 (`fonts/OFL.txt`), copiadas de Fontsource.
- Iconos: dibujados para este prototipo.
- `data.js`, generado desde `fixtures/`: costa © OpenStreetMap contributors (ODbL); profundidad EMODnet Bathymetry (CC BY 4.0);
  marea MeteoGalicia; olas y viento Open-Meteo (CC BY 4.0); topónimos NGBE, IGN (CC BY 4.0).
  Mezcla datos ODbL y CC BY en un solo archivo: vale para el prototipo, pero la app debe separarlos (ver `DECISIONS.md`).
