# Marea

Dónde y cuándo hay mejores condiciones para pescar en la costa gallega. Marea combina mareas, oleaje, viento, corriente, temperatura del agua, profundidad, luz y datos de cada especie, y lo muestra en un mapa hora a hora durante siete días.

*Marea shows where and when fishing conditions are best along the Galician coast, hour by hour, for seven days. The app is in Spanish, Galician and English.*

> **No apto para la navegación.** Las profundidades y las previsiones son aproximadas. El índice de condiciones no es una probabilidad de captura, porque ninguna captura lo ha calibrado. Mira siempre el mar al llegar. Comprueba tú la licencia, las vedas, las tallas mínimas y los cupos.

## Ponerla en marcha

Hace falta [Node.js](https://nodejs.org) 22.19 o posterior. No hace falta ninguna clave.

```
npm install
npm start
```

Abre http://127.0.0.1:8787. La primera vez, el mapa tarda más, porque el servidor descarga la previsión de la zona.

Para ver la app con datos de ejemplo y sin pedir la previsión a los servicios, arranca con `MAREA_MODE=demo npm start`. Un aviso fijo recuerda que no son datos de hoy.

## Usarla en el móvil

Una web solo se puede instalar y usar sin conexión si llega por HTTPS, así que hay que publicarla en un servidor propio:

1. Copia `.env.example` a `.env`.
2. Ejecuta `npm install` y `npm start` en el servidor.
3. Pon delante un proxy con HTTPS, como Caddy o nginx, que apunte al puerto 8787.
4. Escribe en `.env` `TRUSTED_PROXIES=1`. Sin esto, todos los usuarios comparten el mismo límite de peticiones.

La app debe seguir siendo **no comercial**: lo exigen el plan gratuito de Open-Meteo y parte de los registros de especies. Antes de publicarla, revisa las licencias marcadas como no verificadas en [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Ajustes opcionales

Todos están en `.env.example` y pueden quedarse vacíos.

| Variable | Para qué sirve | Por defecto |
|---|---|---|
| `PORT`, `HOST` | Puerto y dirección del servidor | `8787`, `127.0.0.1` |
| `MAREA_MODE` | `live` usa datos reales y `demo`, datos de ejemplo | `live` |
| `MAREA_CACHE_DIR` | Carpeta de los datos guardados | `.cache/marea` |
| `OPEN_METEO_DAILY_BUDGET` | Máximo de llamadas diarias a Open-Meteo | `5000` |
| `TRUSTED_PROXIES` | Número de proxies de confianza delante del servidor | `0` |

## Desarrollo

| Orden | Qué hace |
|---|---|
| `npm run dev` | Servidor y web, que se recargan al cambiar el código |
| `npm run typecheck`, `npm run lint`, `npm test` | Tipos, estilo y pruebas |
| `npx playwright install chromium`, una vez, y después `npm run test:e2e` | Pruebas en el navegador, con datos de ejemplo |
| `npm run check:size` | Tamaño de lo que se descarga, después de `npm run build` |
| `npm run check:lighthouse` | Rendimiento y accesibilidad en móvil; necesita Chrome |
| `node tools/ground/rebuild.ts` | Rehace los datos del fondo y los sitios de pesca |

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): cómo está hecha
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md): fuentes, límites y licencias
- [DESIGN.md](DESIGN.md): diseño
- [DECISIONS.md](DECISIONS.md): decisiones y sus motivos
- `packages/config/data`: especies, pesos, límites de seguridad y normas, editables sin tocar el código

## Límites conocidos

- El modelo de oleaje y corrientes usa celdas de unos 9 km. No distingue calas, puertos ni el interior de las rías, y ahí la app baja la confianza.
- En la costa norte el fondo está suavizado: no aparecen rocas sueltas ni bajos pequeños.
- Los límites de olas y viento son propios y no oficiales.
- Fuera de Galicia hay menos datos y la confianza es menor.

## Privacidad

No hay cuentas, anuncios ni seguimiento. Las capturas, las fotos y su posición exacta se quedan en el dispositivo. Para guardar las condiciones de una captura, la app pide la previsión de la zona, no del punto exacto. Fuera de Galicia, la petición de marea usa la celda del modelo más cercana.

El mapa de fondo se pide a OpenFreeMap, y la foto aérea al Instituto Geográfico Nacional. Al mirar una zona, esos servicios reciben tu dirección IP y saben qué zona ves, también si centras el mapa en tu posición.

Lo que escribes en el buscador pasa por el servidor de la app a Photon, o a Open-Meteo si falla, junto con el cuadro de un grado en el que está el mapa. El servidor guarda la respuesta hasta 30 días.

## Datos

Open-Meteo, Copernicus Marine Service, MeteoGalicia, AEMET, MeteoAlarm, EMODnet, OpenStreetMap, OpenFreeMap, OpenMapTiles, Instituto Geográfico Nacional, NOAA CoastWatch, NASA JPL, OBIS y GBIF. La pantalla «Acerca de» muestra los créditos y las licencias, y [data/README.md](data/README.md) explica las de los datos incluidos.
