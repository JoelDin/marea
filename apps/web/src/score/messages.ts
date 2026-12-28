import { type Locale, type MessageKey, type Messages, type MessagesByLocale } from '@marea/shared';

/**
 * Namespaces: species, factor, explain, confidence, safety. Each line is [Spanish, Galician, English]; Spanish is
 * the source. `explain.pro` are noun phrases and `explain.con` full clauses, both without capital or full stop.
 */
const TEXTS: Readonly<Record<MessageKey, readonly [string, string, string]>> = {
  // ---- species ----
  'species.lubina.name': ['Lubina', 'Robaliza', 'Sea bass'],
  'species.lubina.object': ['a la lubina', 'á robaliza', 'sea bass'],
  'species.dorada.name': ['Dorada', 'Dourada', 'Gilthead bream'],
  'species.dorada.object': ['a la dorada', 'á dourada', 'gilthead bream'],
  'species.sargo.name': ['Sargo', 'Sargo', 'White seabream'],
  'species.sargo.object': ['al sargo', 'ao sargo', 'white seabream'],
  'species.maragota.name': ['Maragota', 'Maragota', 'Ballan wrasse'],
  'species.maragota.object': ['a la maragota', 'á maragota', 'ballan wrasse'],
  'species.caballa.name': ['Caballa', 'Xarda', 'Mackerel'],
  'species.caballa.object': ['a la caballa', 'á xarda', 'mackerel'],
  'species.jurel.name': ['Jurel', 'Xurelo', 'Horse mackerel'],
  'species.jurel.object': ['al jurel', 'ao xurelo', 'horse mackerel'],
  'species.abadejo.name': ['Abadejo', 'Abadexo', 'Pollack'],
  'species.abadejo.object': ['al abadejo', 'ao abadexo', 'pollack'],
  'species.congrio.name': ['Congrio', 'Congro', 'Conger eel'],
  'species.congrio.object': ['al congrio', 'ao congro', 'conger eel'],
  'species.calamar.name': ['Calamar', 'Lura', 'Squid'],
  'species.calamar.object': ['al calamar', 'á lura', 'squid'],
  'species.pulpo.name': ['Pulpo', 'Polbo', 'Octopus'],
  'species.pulpo.object': ['al pulpo', 'ao polbo', 'octopus'],
  'species.method.spinning': ['Spinning', 'Spinning', 'Lure fishing'],
  'species.method.surfcasting': ['Surfcasting', 'Surfcasting', 'Surfcasting'],
  'species.method.float': ['Corcho', 'Boia', 'Float fishing'],
  'species.method.bottom': ['Fondo', 'Fondo', 'Bottom fishing'],
  'species.method.jigging': ['Jigging', 'Jigging', 'Jigging'],
  'species.method.trolling': ['Curricán', 'Curricán', 'Trolling'],
  'species.method.feathers': ['Plumas', 'Plumas', 'Feathers'],
  'species.method.squidJig': ['Potera de calamar', 'Poteira de lura', 'Squid jig'],
  'species.method.octopusJig': ['Pulpera', 'Polbeira', 'Octopus jig'],

  // ---- factor ----
  'factor.missing': ['Sin dato', 'Sen dato', 'No data'],
  'factor.temperature.name': ['Temperatura del agua', 'Temperatura da auga', 'Water temperature'],
  'factor.temperature.value': ['{temperature}', '{temperature}', '{temperature}'],
  'factor.tide.name': ['Marea', 'Marea', 'Tide'],
  'factor.tide.value.rising': ['Subiendo', 'Subindo', 'Rising'],
  'factor.tide.value.falling': ['Bajando', 'Baixando', 'Falling'],
  'factor.tide.value.slackHigh': ['Parada de pleamar', 'Parada de preamar', 'High slack water'],
  'factor.tide.value.slackLow': ['Parada de bajamar', 'Parada de baixamar', 'Low slack water'],
  'factor.current.name': ['Corriente', 'Corrente', 'Current'],
  'factor.current.value': ['{speed} m/s', '{speed} m/s', '{speed} m/s'],
  'factor.depth.name': ['Profundidad', 'Profundidade', 'Depth'],
  'factor.depth.value': ['{depth} a esta hora', '{depth} a esta hora', '{depth} at this hour'],
  'factor.structure.name': ['Relieve del fondo', 'Relevo do fondo', 'Seafloor relief'],
  'factor.structure.value.dropOff': ['Veril', 'Veril', 'Drop-off'],
  'factor.structure.value.reef': ['Bajo o elevación', 'Baixo ou elevación', 'Reef or rise'],
  'factor.structure.value.channel': ['Canal', 'Canle', 'Channel'],
  'factor.structure.value.headland': ['Punta o cabo', 'Punta ou cabo', 'Headland'],
  'factor.structure.value.flat': ['Sin relieve marcado', 'Sen relevo marcado', 'No marked relief'],
  'factor.seabed.name': ['Tipo de fondo', 'Tipo de fondo', 'Seabed'],
  'factor.seabed.value.rock': ['Roca', 'Rocha', 'Rock'],
  'factor.seabed.value.mixed': ['Mixto', 'Mixto', 'Mixed'],
  'factor.seabed.value.coarse': ['Grava o arena gruesa', 'Grava ou area grosa', 'Gravel or coarse sand'],
  'factor.seabed.value.sand': ['Arena', 'Area', 'Sand'],
  'factor.seabed.value.muddySand': ['Arena fangosa', 'Area lamacenta', 'Muddy sand'],
  'factor.seabed.value.mud': ['Fango', 'Lama', 'Mud'],
  'factor.seabed.value.unknown': ['Sin dato', 'Sen dato', 'No data'],
  'factor.swell.name': ['Oleaje', 'Ondada', 'Waves'],
  'factor.swell.value.inside': ['No se sabe aquí dentro: no cuenta', 'Non se sabe aquí dentro: non conta', 'Not known in here: it does not count'], // prettier-ignore
  'factor.swell.value.height': ['{height}', '{height}', '{height}'],
  'factor.swell.value.full': ['{height}, periodo medio {period} s', '{height}, período medio {period} s', '{height}, mean period {period} s'], // prettier-ignore
  'factor.wind.name': ['Viento', 'Vento', 'Wind'],
  'factor.wind.value.onshore': ['{speed}, de mar a tierra', '{speed}, do mar á terra', '{speed}, onshore'],
  'factor.wind.value.cross': ['{speed}, de lado', '{speed}, de lado', '{speed}, cross-shore'],
  'factor.wind.value.offshore': [
    '{speed}, de tierra al mar',
    '{speed}, da terra ao mar',
    '{speed}, offshore',
  ],
  'factor.wind.value.open': ['{speed}', '{speed}', '{speed}'],
  'factor.light.name': ['Luz', 'Luz', 'Light'],
  'factor.light.value.dawn': ['Amanecer', 'Amencer', 'Dawn'],
  'factor.light.value.day': ['De día', 'De día', 'Daylight'],
  'factor.light.value.dusk': ['Anochecer', 'Anoitecer', 'Dusk'],
  'factor.light.value.night': ['Noche', 'Noite', 'Night'],
  'factor.pressureMoon.name': ['Presión y luna', 'Presión e lúa', 'Pressure and moon'],
  'factor.pressureMoon.value.moon': [
    'Luna iluminada al {moon}',
    'Lúa iluminada ao {moon}',
    'Moon {moon} lit',
  ],
  'factor.pressureMoon.value.full': ['{change} hPa en 24 h; luna al {moon}', '{change} hPa en 24 h; lúa ao {moon}', '{change} hPa in 24 h; moon {moon} lit'], // prettier-ignore
  'factor.chlorophyllFronts.name': ['Clorofila y frentes', 'Clorofila e frontes', 'Chlorophyll and fronts'],
  'factor.chlorophyllFronts.value.full': ['{chlorophyll} mg/m³; cambio de {front} °C cada 10 km', '{chlorophyll} mg/m³; cambio de {front} °C cada 10 km', '{chlorophyll} mg/m³; change of {front} °C per 10 km'], // prettier-ignore
  'factor.chlorophyllFronts.value.chlorophyll': ['{chlorophyll} mg/m³', '{chlorophyll} mg/m³', '{chlorophyll} mg/m³'], // prettier-ignore
  'factor.chlorophyllFronts.value.front': ['Cambio de {front} °C cada 10 km', 'Cambio de {front} °C cada 10 km', 'Change of {front} °C per 10 km'], // prettier-ignore
  'factor.season.name': ['Época del año', 'Época do ano', 'Time of year'],
  'factor.season.value': ['{share} de su mejor época', '{share} da súa mellor época', '{share} of its best season'], // prettier-ignore
  'factor.effect.favours': ['A favor', 'A favor', 'In favour'],
  'factor.effect.neutral': ['Ni a favor ni en contra', 'Nin a favor nin en contra', 'Neither for nor against'], // prettier-ignore
  'factor.effect.hurts': ['En contra', 'En contra', 'Against'],
  'factor.effect.missing': ['Sin dato', 'Sen dato', 'No data'],
  'factor.effect.limiting': ['Limita todo el índice', 'Limita todo o índice', 'Limits the whole index'],

  // ---- explain: for ----
  'explain.pro.temperature': ['el agua a {temperature}', 'a auga a {temperature}', 'water at {temperature}'],
  'explain.pro.tide.rising': ['la marea subiendo', 'a marea subindo', 'the rising tide'],
  'explain.pro.tide.falling': ['la marea bajando', 'a marea baixando', 'the falling tide'],
  'explain.pro.tide.slackHigh': ['la parada de pleamar', 'a parada de preamar', 'high slack water'],
  'explain.pro.tide.slackLow': ['la parada de bajamar', 'a parada de baixamar', 'low slack water'],
  'explain.pro.current': ['la corriente', 'a corrente', 'the current'],
  'explain.pro.depth': ['la profundidad ({depth})', 'a profundidade ({depth})', 'the depth ({depth})'],
  'explain.pro.structure.dropOff': ['el veril cercano', 'o veril próximo', 'the nearby drop-off'],
  'explain.pro.structure.reef': ['el bajo cercano', 'o baixo próximo', 'the nearby reef'],
  'explain.pro.structure.channel': ['el canal cercano', 'a canle próxima', 'the nearby channel'],
  'explain.pro.structure.headland': ['la punta cercana', 'a punta próxima', 'the nearby headland'],
  'explain.pro.structure.flat': ['el fondo llano', 'o fondo chan', 'the flat seafloor'],
  'explain.pro.seabed.rock': ['el fondo de roca', 'o fondo de rocha', 'the rocky seabed'],
  'explain.pro.seabed.mixed': ['el fondo mixto', 'o fondo mixto', 'the mixed seabed'],
  'explain.pro.seabed.coarse': ['el fondo de grava', 'o fondo de grava', 'the gravel seabed'],
  'explain.pro.seabed.sand': ['el fondo de arena', 'o fondo de area', 'the sandy seabed'],
  'explain.pro.seabed.muddySand': ['el fondo de arena fangosa', 'o fondo de area lamacenta', 'the muddy sand seabed'], // prettier-ignore
  'explain.pro.seabed.mud': ['el fondo de fango', 'o fondo de lama', 'the muddy seabed'],
  'explain.pro.swell': ['el oleaje de {height}', 'a ondada de {height}', 'the {height} sea'],
  'explain.pro.wind': ['el viento', 'o vento', 'the wind'],
  'explain.pro.light.dawn': ['la luz del amanecer', 'a luz do amencer', 'the dawn light'],
  'explain.pro.light.day': ['la luz del día', 'a luz do día', 'the daylight'],
  'explain.pro.light.dusk': ['la luz del anochecer', 'a luz do anoitecer', 'the dusk light'],
  'explain.pro.light.night': ['la oscuridad de la noche', 'a escuridade da noite', 'the dark of night'],
  'explain.pro.pressureMoon': ['la presión y la luna', 'a presión e a lúa', 'the pressure and moon'],
  'explain.pro.chlorophyllFronts': ['la riqueza del agua', 'a riqueza da auga', 'the productive water'],
  'explain.pro.season': ['la época del año', 'a época do ano', 'the time of year'],

  // ---- explain: against ----
  'explain.con.temperature.cold': ['el agua está fría ({temperature})', 'a auga está fría ({temperature})', 'the water is cold ({temperature})'], // prettier-ignore
  'explain.con.temperature.warm': ['el agua está cálida ({temperature})', 'a auga está cálida ({temperature})', 'the water is warm ({temperature})'], // prettier-ignore
  'explain.con.temperature.falling': ['el agua se está enfriando ({temperature})', 'a auga estase arrefriando ({temperature})', 'the water is cooling ({temperature})'], // prettier-ignore
  'explain.con.tide.rising': ['la marea sube con poca fuerza', 'a marea sobe con pouca forza', 'the tide is rising weakly'], // prettier-ignore
  'explain.con.tide.falling': ['la marea está bajando', 'a marea está baixando', 'the tide is falling'],
  'explain.con.tide.slackHigh': ['la marea está parada en pleamar', 'a marea está parada en preamar', 'the tide is slack at high water'], // prettier-ignore
  'explain.con.tide.slackLow': ['la marea está parada en bajamar', 'a marea está parada en baixamar', 'the tide is slack at low water'], // prettier-ignore
  'explain.con.current.weak': ['hay poca corriente ({speed} m/s)', 'hai pouca corrente ({speed} m/s)', 'there is little current ({speed} m/s)'], // prettier-ignore
  'explain.con.current.strong': ['la corriente es fuerte ({speed} m/s)', 'a corrente é forte ({speed} m/s)', 'the current is strong ({speed} m/s)'], // prettier-ignore
  'explain.con.depth.shallow': ['hay poca agua ({depth})', 'hai pouca auga ({depth})', 'the water is shallow ({depth})'], // prettier-ignore
  'explain.con.depth.deep': ['hay demasiado fondo ({depth})', 'hai demasiado fondo ({depth})', 'the water is too deep ({depth})'], // prettier-ignore
  'explain.con.structure.slight': [
    'el relieve del fondo es suave',
    'o relevo do fondo é suave',
    'the seafloor relief is slight',
  ],
  'explain.con.structure.flat': ['el fondo tiene poco relieve útil', 'o fondo ten pouco relevo útil', 'the seafloor has little useful relief'], // prettier-ignore
  'explain.con.seabed.rock': ['el fondo es de roca', 'o fondo é de rocha', 'the seabed is rock'],
  'explain.con.seabed.mixed': ['el fondo es mixto', 'o fondo é mixto', 'the seabed is mixed'],
  'explain.con.seabed.coarse': ['el fondo es de grava', 'o fondo é de grava', 'the seabed is gravel'],
  'explain.con.seabed.sand': ['el fondo es de arena', 'o fondo é de area', 'the seabed is sand'],
  'explain.con.seabed.muddySand': ['el fondo es de arena fangosa', 'o fondo é de area lamacenta', 'the seabed is muddy sand'], // prettier-ignore
  'explain.con.seabed.mud': ['el fondo es de fango', 'o fondo é de lama', 'the seabed is mud'],
  'explain.con.swell.rough': ['el mar está fuerte ({height})', 'o mar está forte ({height})', 'the sea is rough ({height})'], // prettier-ignore
  'explain.con.swell.calm': ['el mar está muy quieto ({height})', 'o mar está moi quedo ({height})', 'the sea is very calm ({height})'], // prettier-ignore
  'explain.con.swell.period': ['las olas llegan muy seguidas ({height})', 'as ondas chegan moi seguidas ({height})', 'the waves are very close together ({height})'], // prettier-ignore
  'explain.con.wind.strong': ['el viento es fuerte ({speed})', 'o vento é forte ({speed})', 'the wind is strong ({speed})'], // prettier-ignore
  'explain.con.wind.direction': ['el viento viene de mala dirección ({speed})', 'o vento vén de mala dirección ({speed})', 'the wind comes from a poor direction ({speed})'], // prettier-ignore
  'explain.con.light.dawn': ['aún está amaneciendo', 'aínda está amencendo', 'it is only dawn'],
  'explain.con.light.day': ['es pleno día', 'é pleno día', 'it is full daylight'],
  'explain.con.light.dusk': ['está anocheciendo', 'está anoitecendo', 'it is getting dark'],
  'explain.con.light.night': ['es de noche', 'é de noite', 'it is night'],
  'explain.con.pressureMoon': ['la presión y la luna ayudan poco', 'a presión e a lúa axudan pouco', 'the pressure and moon help little'], // prettier-ignore
  'explain.con.chlorophyllFronts': ['el agua es poco productiva', 'a auga é pouco produtiva', 'the water is not very productive'], // prettier-ignore
  'explain.con.season': ['no es su mejor época', 'non é a súa mellor época', 'it is not their best season'],

  // ---- explain: impossible places ----
  'explain.veto.land': ['este punto está en tierra', 'este punto está en terra', 'this point is on land'],
  'explain.veto.closedZone': ['aquí está prohibido pescar', 'aquí está prohibido pescar', 'fishing is forbidden here'], // prettier-ignore
  'explain.veto.closedZoneMargin': ['está demasiado cerca de una zona prohibida para asegurar que se puede pescar', 'está demasiado preto dunha zona prohibida para asegurar que se pode pescar', 'it is too close to a closed zone to be sure that fishing is allowed'], // prettier-ignore
  'explain.veto.dryNow': ['a esta hora no hay agua suficiente', 'a esta hora non hai auga abonda', 'there is not enough water at this hour'], // prettier-ignore
  'explain.veto.tooDeep': ['hay más fondo del que usa esta especie', 'hai máis fondo do que usa esta especie', 'it is deeper than this species lives'], // prettier-ignore
  'explain.veto.tooFarOffshore': ['está demasiado lejos de la costa', 'está demasiado lonxe da costa', 'it is too far offshore'], // prettier-ignore
  'explain.veto.noOceanModel': ['no hay datos del mar cerca de aquí', 'non hai datos do mar preto de aquí', 'there is no sea data near here'], // prettier-ignore
  'explain.veto.noDepth': ['no se conoce la profundidad aquí', 'non se coñece a profundidade aquí', 'the depth here is not known'], // prettier-ignore

  // ---- explain: sentences. One or other follows the number of reasons that come first. ----
  'explain.sentence.prosCons.one': ['{pros} favorece {species}, pero {cons}.', '{pros} favorece {species}, pero {cons}.', '{pros} favours {species}, but {cons}.'], // prettier-ignore
  'explain.sentence.prosCons.other': ['{pros} favorecen {species}, pero {cons}.', '{pros} favorecen {species}, pero {cons}.', '{pros} favour {species}, but {cons}.'], // prettier-ignore
  'explain.sentence.pros.one': ['{pros} favorece {species}.', '{pros} favorece {species}.', '{pros} favours {species}.'], // prettier-ignore
  'explain.sentence.pros.other': ['{pros} favorecen {species}.', '{pros} favorecen {species}.', '{pros} favour {species}.'], // prettier-ignore
  'explain.sentence.cons.one': ['nada favorece claramente {species}, y {cons}.', 'nada favorece claramente {species}, e {cons}.', 'nothing clearly favours {species}, and {cons}.'], // prettier-ignore
  'explain.sentence.cons.other': ['nada favorece claramente {species}: {cons}.', 'nada favorece claramente {species}: {cons}.', 'nothing clearly favours {species}: {cons}.'], // prettier-ignore
  'explain.sentence.average': ['nada favorece ni perjudica claramente {species}.', 'nada favorece nin prexudica claramente {species}.', 'nothing clearly favours or harms {species}.'], // prettier-ignore
  'explain.sentence.vetoed': ['sin índice: {cons}.', 'sen índice: {cons}.', 'no index: {cons}.'],

  // ---- confidence ----
  'confidence.band.high': ['Confianza alta', 'Confianza alta', 'High confidence'],
  'confidence.band.medium': ['Confianza media', 'Confianza media', 'Medium confidence'],
  'confidence.band.low': ['Confianza baja', 'Confianza baixa', 'Low confidence'],
  'confidence.cause.missingInputs': ['Faltan datos: solo se conoce el {share} de lo que cuenta', 'Faltan datos: só se coñece o {share} do que conta', 'Data is missing: only {share} of what counts is known'], // prettier-ignore
  'confidence.cause.oceanCellFar': ['El dato del mar es de un punto a {distance}', 'O dato do mar é dun punto a {distance}', 'The sea data is from a point {distance} away'], // prettier-ignore
  'confidence.cause.oceanCellUnknown': ['No se sabe de qué punto es el dato del mar', 'Non se sabe de que punto é o dato do mar', 'It is not known which point the sea data is from'], // prettier-ignore
  'confidence.cause.longHorizon': ['La previsión es a {hours} horas vista', 'A previsión é a {hours} horas vista', 'The forecast is {hours} hours ahead'], // prettier-ignore
  'confidence.cause.approximateTide': [
    'La marea es aproximada',
    'A marea é aproximada',
    'The tide is approximate',
  ],
  'confidence.cause.missingTide': [
    'Faltan los datos de marea',
    'Faltan os datos de marea',
    'Tide data is missing',
  ],
  'confidence.cause.smoothedSeafloor': ['El mapa del fondo está suavizado aquí', 'O mapa do fondo está suavizado aquí', 'The seafloor map is smoothed here'], // prettier-ignore
  'confidence.cause.coarseSeafloor': ['El mapa del fondo tiene poco detalle aquí', 'O mapa do fondo ten pouco detalle aquí', 'The seafloor map has little detail here'], // prettier-ignore
  'confidence.cause.cellAcrossLand': ['El dato del mar es del otro lado de tierra', 'O dato do mar é do outro lado de terra', 'The sea data is from the other side of land'], // prettier-ignore
  'confidence.cause.enclosedWater': ['Es agua resguardada y el modelo de olas no la distingue', 'É auga resgardada e o modelo de ondas non a distingue', 'This is sheltered water, which the wave model does not resolve'], // prettier-ignore
  'confidence.cause.outsideGalicia': ['Fuera de Galicia hay menos datos propios', 'Fóra de Galicia hai menos datos propios', 'There is less local data outside Galicia'], // prettier-ignore
  'confidence.cause.oldForecast': ['La previsión no es reciente', 'A previsión non é recente', 'The forecast is not recent'], // prettier-ignore
  'confidence.cause.speciesProfile': ['Se sabe menos sobre las preferencias de esta especie', 'Sábese menos sobre as preferencias desta especie', 'Less is known about what this species prefers'], // prettier-ignore

  // ---- safety ----
  'safety.level.ok': ['Dentro de los límites', 'Dentro dos límites', 'Within the limits'],
  'safety.level.caution': ['Precaución', 'Precaución', 'Caution'],
  'safety.level.unknown': ['Seguridad sin comprobar', 'Seguridade sen comprobar', 'Safety not checked'],
  'safety.level.danger': ['Peligro', 'Perigo', 'Danger'],
  'safety.limitNote': ['Límite propio de la app, prudente y no oficial', 'Límite propio da app, prudente e non oficial', "The app's own limit: cautious, not official"], // prettier-ignore
  'safety.warningsUnchecked': ['No se han podido comprobar los avisos oficiales', 'Non se puideron comprobar os avisos oficiais', 'Official warnings could not be checked'], // prettier-ignore
  'safety.cause.waveHeight': ['Olas de {value} (límite: {limit})', 'Ondas de {value} (límite: {limit})', 'Waves of {value} (limit: {limit})'], // prettier-ignore
  'safety.cause.wavePower': ['Mar de fondo con mucha fuerza: {value} kW/m (límite: {limit})', 'Mar de fondo con moita forza: {value} kW/m (límite: {limit})', 'Very powerful swell: {value} kW/m (limit: {limit})'], // prettier-ignore
  'safety.cause.wind': ['Viento de {value} (límite: {limit})', 'Vento de {value} (límite: {limit})', 'Wind of {value} (limit: {limit})'], // prettier-ignore
  'safety.cause.gust': ['Rachas de {value} (límite: {limit})', 'Refachos de {value} (límite: {limit})', 'Gusts of {value} (limit: {limit})'], // prettier-ignore
  'safety.cause.visibility': ['Visibilidad de {value} (mínimo: {limit})', 'Visibilidade de {value} (mínimo: {limit})', 'Visibility of {value} (minimum: {limit})'], // prettier-ignore
  'safety.care.waveHeight': ['Olas de {value} (precaución desde {limit})', 'Ondas de {value} (precaución desde {limit})', 'Waves of {value} (caution from {limit})'], // prettier-ignore
  'safety.care.wavePower': ['Mar de fondo con mucha fuerza: {value} kW/m (precaución desde {limit})', 'Mar de fondo con moita forza: {value} kW/m (precaución desde {limit})', 'Very powerful swell: {value} kW/m (caution from {limit})'], // prettier-ignore
  'safety.care.wind': ['Viento de {value} (precaución desde {limit})', 'Vento de {value} (precaución desde {limit})', 'Wind of {value} (caution from {limit})'], // prettier-ignore
  'safety.care.gust': ['Rachas de {value} (precaución desde {limit})', 'Refachos de {value} (precaución desde {limit})', 'Gusts of {value} (caution from {limit})'], // prettier-ignore
  'safety.care.visibility': ['Visibilidad de {value} (precaución por debajo de {limit})', 'Visibilidade de {value} (precaución por debaixo de {limit})', 'Visibility of {value} (caution below {limit})'], // prettier-ignore
  'safety.care.stormEnergy': ['Aire inestable, posible tormenta: {value} J/kg (precaución desde {limit})', 'Aire inestable, posible treboada: {value} J/kg (precaución desde {limit})', 'Unstable air, storms possible: {value} J/kg (caution from {limit})'], // prettier-ignore
  'safety.cause.thunder': ['Tormenta prevista', 'Treboada prevista', 'Thunderstorm forecast'],
  'safety.cause.stormEnergy': ['Aire inestable, posible tormenta: {value} J/kg (límite: {limit})', 'Aire inestable, posible treboada: {value} J/kg (límite: {limit})', 'Unstable air, storms possible: {value} J/kg (limit: {limit})'], // prettier-ignore
  'safety.cause.darkness': [
    'De noche no verás venir la ola',
    'De noite non verás vir a onda',
    'At night you will not see the wave coming',
  ],
  'safety.cause.wavesTooFarAhead': ['Olas de {value}, cerca de nuestro límite de {limit}: a tantos días vista la previsión puede cambiar', 'Ondas de {value}, preto do noso límite de {limit}: a tantos días vista a previsión pode cambiar', 'Waves of {value}, close to our limit of {limit}: this many days ahead the forecast may change'], // prettier-ignore
  'safety.cause.shelteredWaves': [
    'No sabemos qué ola hay aquí dentro. Fuera hay {value}',
    'Non sabemos que onda hai aquí dentro. Fóra hai {value}',
    'We do not know the waves in here. Outside there are {value}',
  ],
  'safety.cause.officialWarning': [
    'Aviso oficial en vigor',
    'Aviso oficial en vigor',
    'Official warning in force',
  ],
  'safety.cause.missingWaves': [
    'Falta la altura de las olas',
    'Falta a altura das ondas',
    'Wave height is missing',
  ],
  'safety.cause.missingPeriod': ['Falta el periodo de las olas', 'Falta o período das ondas', 'Wave period is missing'], // prettier-ignore
  'safety.cause.missingWind': ['Falta el viento', 'Falta o vento', 'Wind is missing'],
  'safety.cause.missingGust': ['Faltan las rachas', 'Faltan os refachos', 'Gusts are missing'],
  'safety.cause.missingWeather': [
    'Faltan datos del tiempo',
    'Faltan datos do tempo',
    'Weather data is missing',
  ],
  'safety.cause.missingNeighbour': ['Falta la hora anterior o la siguiente', 'Falta a hora anterior ou a seguinte', 'The hour before or after is missing'], // prettier-ignore
  'safety.cause.expiredForecast': ['La previsión está caducada', 'A previsión está caducada', 'The forecast has expired'], // prettier-ignore
  'safety.blocked.danger': ['Mar o tiempo peligrosos', 'Mar ou tempo perigosos', 'Dangerous sea or weather'],
  'safety.blocked.safetyUnknown': ['Faltan datos para valorar la seguridad', 'Faltan datos para valorar a seguridade', 'Data to judge safety is missing'], // prettier-ignore
  'safety.blocked.past': ['Esta hora ya ha pasado', 'Esta hora xa pasou', 'This hour is over'],
  'safety.blocked.forecastExpired': ['La previsión está caducada', 'A previsión está caducada', 'The forecast has expired'], // prettier-ignore
  'safety.blocked.beyondHorizon': ['Aún no hay previsión para esta hora', 'Aínda non hai previsión para esta hora', 'There is no forecast for this hour yet'], // prettier-ignore
  'safety.blocked.vetoed': ['Aquí no se puede calcular o no se puede pescar', 'Aquí non se pode calcular ou non se pode pescar', 'It cannot be calculated or fished here'], // prettier-ignore
  'safety.blocked.closedSeason': ['La especie está en veda', 'A especie está en veda', 'Closed season for this species'], // prettier-ignore
  'safety.blocked.maybeClosedSeason': ['La especie puede estar en veda', 'A especie pode estar en veda', 'This species may be in a closed season'], // prettier-ignore
  'safety.blocked.poorConditions': ['Se puede ir, pero ninguna hora es buena para lo que buscas', 'Pódese ir, pero ningunha hora é boa para o que buscas', 'You could go, but no hour is good for what you are after'], // prettier-ignore
  'safety.blocked.nightFromBoat': ['De noche no se recomienda salir en barco', 'De noite non se recomenda saír en barco', 'Going out by boat at night is not recommended'], // prettier-ignore
  'safety.blocked.outOfReach': ['No se alcanza desde la orilla', 'Non se alcanza desde a beira', 'Out of reach from the shore'], // prettier-ignore
  'safety.blocked.missingKeyInput': ['Falta un dato decisivo', 'Falta un dato decisivo', 'A decisive value is missing'], // prettier-ignore
  'safety.blocked.lowConfidence': ['La confianza es demasiado baja', 'A confianza é demasiado baixa', 'Confidence is too low'], // prettier-ignore
};

const LANGUAGE: Readonly<Record<Locale, 0 | 1 | 2>> = { es: 0, gl: 1, en: 2 };
const only = (locale: Locale): Messages =>
  Object.fromEntries(Object.entries(TEXTS).map(([key, texts]) => [key, texts[LANGUAGE[locale]]]));

export const scoreMessages: MessagesByLocale = { es: only('es'), gl: only('gl'), en: only('en') };
