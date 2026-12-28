# Marea

Dónde y cuándo hay mejores condiciones para pescar en la costa gallega. Marea combina mareas, oleaje, viento, corriente, temperatura del agua, profundidad, luz y datos de cada especie, y lo muestra en un mapa hora a hora durante siete días.

*Marea shows where and when fishing conditions are best along the Galician coast, hour by hour, for seven days. The app is in Spanish, Galician and English.*

> **No apto para la navegación.** Las profundidades y las previsiones son aproximadas. El índice de condiciones no es una probabilidad de captura, porque ninguna captura lo ha calibrado. Mira siempre el mar al llegar. Comprueba tú la licencia, las vedas, las tallas mínimas y los cupos.

| Portada | Una zona | Modo noche |
|---|---|---|
| ![Portada en el móvil: hoy no se recomienda pescar y el mapa marca la costa en peligro](docs/screenshots/inicio.png) | ![Ficha de Punta de Morás con el aviso oficial y los motivos](docs/screenshots/zona.png) | ![La misma portada en rojo, para no deslumbrar de noche](docs/screenshots/noche.png) |

![La app en un ordenador, con el mapa y la ficha a la vez](docs/screenshots/escritorio.png)

Capturas con datos reales del 28 de diciembre de 2026, un día de temporal.

## Ponerla en marcha

Hace falta [Node.js](https://nodejs.org) 22.19 o posterior. No hace falta ninguna clave.

```
npm install
npm start
```

Abre http://127.0.0.1:8787. La primera vez, el mapa tarda más, porque el servidor descarga la previsión de la zona.

Para ver la app con datos de ejemplo y sin pedir la previsión a los servicios, arranca con `MAREA_MODE=demo npm start`. Un aviso fijo recuerda que no son datos de hoy.

## Publicarla y usarla en el móvil

Una web solo se puede instalar y usar sin conexión si llega por HTTPS. Hay dos ediciones, con el mismo código, las mismas pantallas y los mismos cálculos:

| | Con servidor | Sin servidor |
|---|---|---|
| Dónde | En tu máquina, siempre encendida | [joeldin.github.io/marea](https://joeldin.github.io/marea/) |
| Avisos oficiales | Se consultan al abrir la app, como mucho cada 10 minutos | Copia que GitHub renueva varias veces por hora, a veces con retraso |
| Mareas y satélite | Se piden cuando hacen falta | Copia publicada con la app |
| Previsión | La pide el servidor y la comparten todos | La pide cada navegador |

La edición con servidor es la más completa. En la otra, si la copia de los avisos tiene más de 2 horas, la app dice que no se han podido comprobar, y nunca que no hay avisos.

### Con servidor

Hace falta un servidor Linux siempre encendido, con Node.js 22.19 o posterior, y un dominio que apunte a él.

1. En el servidor, descarga y prepara la app:

   ```
   git clone https://github.com/JoelDin/marea.git
   cd marea
   npm install
   npm run build
   cp .env.example .env
   ```

2. En `.env`, pon `TRUSTED_PROXIES=1`. Sin esto, todos los usuarios comparten el mismo límite de peticiones. Deja `HOST=127.0.0.1`, para que solo se entre por el proxy.
3. Haz que arranque sola, por ejemplo con systemd, en `/etc/systemd/system/marea.service`. Cambia el usuario y la carpeta por los tuyos:

   ```
   [Unit]
   After=network-online.target

   [Service]
   User=marea
   WorkingDirectory=/home/marea/marea
   ExecStart=/usr/bin/node apps/server/src/main.ts
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

   Actívala con `sudo systemctl enable --now marea`.
4. Pon delante un proxy con HTTPS. Con [Caddy](https://caddyserver.com), que consigue el certificado solo, basta este `Caddyfile`:

   ```
   tu-dominio.example {
     reverse_proxy 127.0.0.1:8787
   }
   ```

5. Abre el dominio en el móvil y elige «Instalar aplicación» o «Añadir a pantalla de inicio».

Para actualizarla: `git pull`, `npm install`, `npm run build` y `sudo systemctl restart marea`.

### Sin servidor

`.github/workflows/pages.yml` construye la app y la publica en GitHub Pages con cada cambio de `main`, y renueva los avisos, las mareas y el satélite tres veces por hora. En una copia del repositorio, activa Pages en *Settings → Pages → Source: GitHub Actions*. La carpeta del sitio sale del nombre del repositorio.

GitHub para las tareas programadas de un repositorio público tras 60 días sin cambios. Entonces la app sigue dando la previsión, pero avisa de que los avisos oficiales no están comprobados. Se reactiva en la pestaña *Actions*.

Para probarla en tu ordenador: `npm run start:static`, y abre http://localhost:8788/marea/.

### En las dos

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
| `npm run test:e2e:static` | Pruebas en el navegador de la edición sin servidor |
| `npm run check:size` | Tamaño de lo que se descarga, después de `npm run build` |
| `npm run check:lighthouse` | Rendimiento y accesibilidad en móvil; usa el navegador de Playwright. Si no encuentra la tarjeta gráfica, indícala con `VK_DRIVER_FILES` |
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
- Con mala cobertura, la primera respuesta puede tardar unos 5 segundos.
- Las normas propias de los puertos del Estado (A Coruña, Ferrol, Vigo, Marín y Vilagarcía) no están incluidas.
- Las vedas y los planes de 2027 pueden cambiar: hay que revisar `packages/config/data` cuando se publiquen.

## Privacidad

No hay cuentas, anuncios ni seguimiento. Las capturas, las fotos y su posición exacta se quedan en el dispositivo. Para guardar las condiciones de una captura, la app pide la previsión de la zona, no del punto exacto. Fuera de Galicia, la petición de marea usa la celda del modelo más cercana.

En la edición sin servidor, el navegador pide además la previsión a Open-Meteo, las búsquedas a Photon y, fuera de Galicia, el fondo a EMODnet, CEDA y OpenStreetMap. Esos servicios y GitHub, que aloja la web, reciben tu dirección IP.

El mapa de fondo se pide a OpenFreeMap, y la foto aérea al Instituto Geográfico Nacional. Al mirar una zona, esos servicios reciben tu dirección IP y saben qué zona ves, también si centras el mapa en tu posición.

Lo que escribes en el buscador pasa por el servidor de la app a Photon, o a Open-Meteo si falla, junto con el cuadro de un grado en el que está el mapa. El servidor guarda la respuesta hasta 30 días.

## Datos

Open-Meteo, Copernicus Marine Service, MeteoGalicia, AEMET, MeteoAlarm, EMODnet, OpenStreetMap, OpenFreeMap, OpenMapTiles, Instituto Geográfico Nacional, NOAA CoastWatch, NASA JPL, OBIS y GBIF. La pantalla «Acerca de» muestra los créditos y las licencias, y [data/README.md](data/README.md) explica las de los datos incluidos.
