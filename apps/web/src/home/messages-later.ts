import { type Locale, type MessageKey, type Messages, type MessagesByLocale } from '@marea/shared';

/** Texts that arrive with the sheet and the lists. Each line is [Spanish, Galician, English]. */
const TEXTS: Readonly<Record<MessageKey, readonly [string, string, string]>> = {
  // First use
  'home.first.title': ['¿Qué quieres pescar?', 'Que queres pescar?', 'What do you want to catch?'],
  'home.first.note': [
    'Lo recordamos. Puedes cambiarlo sobre el mapa.',
    'Lembrámolo. Podes cambialo sobre o mapa.',
    'We will remember it. You can change it over the map.',
  ],
  'home.first.any': ['Cualquiera', 'Calquera', 'Any'],
  'home.first.done': ['Guardado: {species}, {mode}.', 'Gardado: {species}, {mode}.', 'Saved: {species}, {mode}.'], // prettier-ignore

  // The proposal
  'home.spot.at': ['{distance} · {near}', '{distance} · {near}', '{distance} · {near}'],
  'home.spot.ties.nearest': [
    '{count} zonas equivalentes; esta es la más cercana de las más tranquilas',
    '{count} zonas equivalentes; esta é a máis próxima das máis tranquilas',
    '{count} equivalent spots; this is the nearest of the calmest',
  ],
  'home.spot.ties.other': [
    'Una de {count} zonas equivalentes',
    'Unha de {count} zonas equivalentes',
    'One of {count} equivalent spots',
  ],
  'home.spot.index': [
    'Índice {score} a las {time}, su mejor hora',
    'Índice {score} ás {time}, a súa mellor hora',
    'Index {score} at {time}, its best hour',
  ],
  'home.spot.level': [
    'Índice en torno a {score} toda la semana',
    'Índice arredor de {score} toda a semana',
    'Index around {score} all week',
  ],
  'home.spot.access': ['Antes de ir', 'Antes de ir', 'Before you go'],
  'home.spot.why': ['Por qué', 'Por que', 'Why'],
  'home.limit': [
    'Estar dentro del límite no significa que sea seguro. Mira el mar al llegar.',
    'Estar dentro do límite non significa que sexa seguro. Mira o mar ao chegar.',
    'Being within the limit does not mean it is safe. Look at the sea when you arrive.',
  ],
  'home.window.caution': [
    'Esa hora pide precaución: {cause}.',
    'Esa hora pide precaución: {cause}.',
    'That hour calls for caution: {cause}.',
  ],
  'home.warnings.title': [
    'Avisos oficiales no disponibles',
    'Avisos oficiais non dispoñibles',
    'Official warnings not available',
  ],
  'home.warnings.body': [
    'No sabemos si hay alguno en vigor. Míralo en AEMET antes de ir.',
    'Non sabemos se hai algún en vigor. Mírao en AEMET antes de ir.',
    'We do not know if any is in force. Check AEMET before you go.',
  ],
  'home.warnings.link': ['Avisos de AEMET', 'Avisos de AEMET', 'AEMET warnings'],

  // The sea of the week
  'home.sea.title': ['El mar, día a día', 'O mar, día a día', 'The sea, day by day'],
  'home.sea.head': [
    'Olas frente a {place}, próximos 7 días',
    'Ondas fronte a {place}, próximos 7 días',
    'Waves off {place}, next 7 days',
  ],
  'home.sea.headPlain': [
    'Olas de los próximos 7 días',
    'Ondas dos próximos 7 días',
    'Waves over the next 7 days',
  ],
  'home.sea.limit': ['límite {limit}', 'límite {limit}', 'limit {limit}'],
  'home.sea.legend': [
    'Rayado: no recomendado. El límite es de la app, no oficial.',
    'Raiado: non recomendado. O límite é da app, non oficial.',
    'Hatched: not recommended. The limit is ours, not official.',
  ],
  'home.sea.chart': [
    'Altura de las olas en 7 días: de {low} a {high}. Límite de la app: {limit}.',
    'Altura das ondas en 7 días: de {low} a {high}. Límite da app: {limit}.',
    'Wave height over 7 days: {low} to {high}. Limit of the app: {limit}.',
  ],
  'home.sea.day': ['{day}: de {low} a {high}', '{day}: de {low} a {high}', '{day}: {low} to {high}'],
  'home.sea.never': [
    'Ninguna hora dentro de los límites en los próximos 7 días.',
    'Ningunha hora dentro dos límites nos próximos 7 días.',
    'No hour within the limits in the next 7 days.',
  ],
  'home.sea.maybe': [
    'Podría quedar por debajo del límite el {day} a las {time}. Vuelve a mirarlo antes de ir.',
    'Podería quedar por debaixo do límite o {day} ás {time}. Volve miralo antes de ir.',
    'It could drop below the limit on {day} at {time}. Check again before you go.',
  ],
  'home.sea.worse': [
    'Lo peor está por llegar: {height}, el {day}.',
    'O peor está por chegar: {height}, o {day}.',
    'The worst is still to come: {height}, on {day}.',
  ],
  'home.sea.falling': ['El mar va bajando.', 'O mar vai baixando.', 'The sea is easing.'],
  'home.sea.rising': ['El mar sigue subiendo.', 'O mar segue subindo.', 'The sea is still building.'],
  'home.sea.steady': ['El mar sigue igual.', 'O mar segue igual.', 'The sea is not changing.'],
  'home.sea.calmest.over': [
    'Lo más calmado: {height}, el {day} a las {time}. Sigue por encima del límite.',
    'O máis calmado: {height}, o {day} ás {time}. Segue por riba do límite.',
    'Calmest: {height}, on {day} at {time}. Still over the limit.',
  ],
  'home.sea.calmest.around': [
    'Lo más calmado: {height}, el {day} a las {time}, con más mar justo antes o después. Tampoco lo recomendamos.',
    'O máis calmado: {height}, o {day} ás {time}, con máis mar xusto antes ou despois. Tampouco o recomendamos.',
    'Calmest: {height}, on {day} at {time}, with more sea just before or after. We do not recommend it either.',
  ],
  'home.sea.calmest.other': [
    'Lo más calmado: {height}, el {day} a las {time}. Tampoco lo recomendamos: {cause}.',
    'O máis calmado: {height}, o {day} ás {time}. Tampouco o recomendamos: {cause}.',
    'Calmest: {height}, on {day} at {time}. We do not recommend it either: {cause}.',
  ],
  'home.sea.calmest.plain': [
    'Olas más bajas: {height}, el {day} a las {time}.',
    'Ondas máis baixas: {height}, o {day} ás {time}.',
    'Lowest waves: {height}, on {day} at {time}.',
  ],
  'home.sea.unknown': [
    'Faltan datos del mar y no podemos comprobar la seguridad. No recomendamos ninguna zona hasta tenerlos.',
    'Faltan datos do mar e non podemos comprobar a seguridade. Non recomendamos ningunha zona ata telos.',
    'Sea data is missing and we cannot check safety. We recommend no spot until we have it.',
  ],

  // What is still useful
  'home.still': ['Lo que sigue valiendo', 'O que segue valendo', 'What is still useful'],
  'home.light.title': ['Marea y luz de hoy', 'Marea e luz de hoxe', "Today's tide and light"],
  'home.light.high': ['Pleamar', 'Preamar', 'High water'],
  'home.light.low': ['Bajamar', 'Baixamar', 'Low water'],
  'home.light.sunrise': ['Sale el sol', 'Sae o sol', 'Sunrise'],
  'home.light.sunset': ['Se pone el sol', 'Ponse o sol', 'Sunset'],
  'home.light.moon': ['Luna iluminada', 'Lúa iluminada', 'Moon lit'],
  'home.light.approx': [
    'Marea aproximada, calculada con un modelo.',
    'Marea aproximada, calculada cun modelo.',
    'Approximate tide, from a model.',
  ],
  'home.light.none': ['Sin datos de marea.', 'Sen datos de marea.', 'No tide data.'],
  'home.lessExposed.title': [
    'Zonas menos expuestas al oleaje',
    'Zonas menos expostas á ondada',
    'Places less exposed to swell',
  ],
  'home.lessExposed.notAdvice': [
    'Esto no es una recomendación. Son sitios que ven poco mar abierto; no sabemos cómo entra ni cómo rompe allí el oleaje.',
    'Isto non é unha recomendación. Son sitios que ven pouco mar aberto; non sabemos como entra nin como rompe alí a ondada.',
    'This is not a recommendation. These places face little open sea; we do not know how swell gets in or breaks there.',
  ],
  'home.alert.title': ['Avisarme cuando baje', 'Avisarme cando baixe', 'Tell me when it eases'],
  'home.alert.note': [
    'Guarda {place}, la zona más cercana, en favoritos y la vigila. Solo avisa con la app abierta.',
    'Garda {place}, a zona máis próxima, en favoritos e víxiaa. Só avisa coa app aberta.',
    'It adds {place}, the nearest spot, to favourites and watches it. It only works while the app is open.',
  ],
  'home.alert.failed': [
    'No se pudo guardar el aviso.',
    'Non se puido gardar o aviso.',
    'The alert could not be saved.',
  ],
  'home.log': ['Mis capturas', 'As miñas capturas', 'My catches'],

  // Nothing to suggest
  'home.why.closedSeason': [
    '{species} está en veda. Consulta la norma oficial.',
    '{species} está en veda. Consulta a norma oficial.',
    '{species} is in closed season. Check the official rule.',
  ],
  'home.why.maybeClosedSeason': [
    'Puede haber veda de {species}. Sin confirmar: consulta la norma oficial.',
    'Pode haber veda de {species}. Sen confirmar: consulta a norma oficial.',
    'There may be a closed season for {species}. Not confirmed: check the official rule.',
  ],
  'home.why.nightFromBoat': [
    'Las horas dentro del límite caen de noche. Desde barco no las recomendamos.',
    'As horas dentro do límite caen de noite. Desde barco non as recomendamos.',
    'The hours within the limit fall at night. By boat we do not recommend them.',
  ],
  'home.why.lowConfidence': [
    'Hay pocos datos fiables para recomendar.',
    'Hai poucos datos fiables para recomendar.',
    'There is too little reliable data to recommend.',
  ],
  'home.why.methods': [
    'Ninguna especie de temporada se pesca con esos métodos.',
    'Ningunha especie de tempada se pesca con eses métodos.',
    'No species in season is caught with those methods.',
  ],
  'home.act.wider': ['Buscar hasta {km}', 'Buscar ata {km}', 'Search up to {km}'],
  'home.act.noLimit': ['Buscar sin límite', 'Buscar sen límite', 'Search with no limit'],
  'home.act.methods': ['Quitar métodos', 'Quitar métodos', 'Clear methods'],
  'home.act.filters': [
    'Cambiar especie o filtros',
    'Cambiar especie ou filtros',
    'Change species or filters',
  ],
  'home.act.week': ['Ver esta semana', 'Ver esta semana', 'See this week'],
  'home.act.sea': ['Ver cuándo baja', 'Ver cando baixa', 'See when it eases'],

  // Lists
  'home.list.now': ['Mejores zonas ahora', 'Mellores zonas agora', 'Best spots now'],
  'home.list.week': ['Mejor momento de la semana', 'Mellor momento da semana', 'Best time this week'],
  'home.list.period': ['Cuándo', 'Cando', 'When'],
  'home.list.nowShort': ['Ahora', 'Agora', 'Now'],
  'home.list.weekShort': ['Esta semana', 'Esta semana', 'This week'],
  'home.list.filters': ['{pill} · {distance}', '{pill} · {distance}', '{pill} · {distance}'],
  'home.list.filtersMethods': [
    '{pill} · {distance} · {methods}',
    '{pill} · {distance} · {methods}',
    '{pill} · {distance} · {methods}',
  ],
  'home.list.noLimit': ['sin límite', 'sen límite', 'no limit'],
  'home.list.fromUser': [
    'Distancias desde tu posición.',
    'Distancias desde a túa posición.',
    'Distances from your position.',
  ],
  'home.list.fromMap': [
    'Distancias desde el centro del mapa al abrir, cerca de {place}.',
    'Distancias desde o centro do mapa ao abrir, preto de {place}.',
    'Distances from the map centre at opening, near {place}.',
  ],
  'home.list.fromMapPlain': [
    'Distancias desde el centro del mapa al abrir.',
    'Distancias desde o centro do mapa ao abrir.',
    'Distances from the map centre at opening.',
  ],
  'home.list.access': [
    'Acceso sin comprobar. Mira el mar al llegar.',
    'Acceso sen comprobar. Mira o mar ao chegar.',
    'Access not checked. Look at the sea when you arrive.',
  ],
  'home.list.look': [
    'Mira el mar antes de salir.',
    'Mira o mar antes de saír.',
    'Look at the sea before you set out.',
  ],
  'home.list.group': [
    '{count} zonas equivalentes: elige por cercanía',
    '{count} zonas equivalentes: elixe por proximidade',
    '{count} equivalent spots: choose the nearest',
  ],
  'home.list.more.one': ['Ver {count} más', 'Ver {count} máis', 'Show {count} more'],
  'home.list.more.other': ['Ver {count} más', 'Ver {count} máis', 'Show {count} more'],
  'home.list.nearest': [
    'Aquí salen las {count} más cercanas.',
    'Aquí saen as {count} máis próximas.',
    'These are the {count} nearest.',
  ],
  'home.list.rank': ['Puesto {rank}', 'Posto {rank}', 'Rank {rank}'],
  'home.list.single': ['Solo alguna hora suelta', 'Só algunha hora solta', 'Only the odd hour'],
  'home.list.flat': ['Sin una hora mejor', 'Sen unha hora mellor', 'No better hour'],
  'home.list.caution': ['Con precaución: {cause}', 'Con precaución: {cause}', 'With caution: {cause}'],
  'home.list.out.one': [
    '{count} zona no recomendada',
    '{count} zona non recomendada',
    '{count} spot not recommended',
  ],
  'home.list.out.other': [
    '{count} zonas no recomendadas',
    '{count} zonas non recomendadas',
    '{count} spots not recommended',
  ],
  'home.list.reason': ['{reason}: {count}', '{reason}: {count}', '{reason}: {count}'],
  'home.list.nothing': [
    'Ninguna zona que recomendar',
    'Ningunha zona que recomendar',
    'No spot to recommend',
  ],
  'home.list.nothingNow': [
    'Ninguna zona que recomendar ahora',
    'Ningunha zona que recomendar agora',
    'No spot to recommend now',
  ],
};
const LANGUAGE: Readonly<Record<Locale, 0 | 1 | 2>> = { es: 0, gl: 1, en: 2 };
const only = (locale: Locale): Messages =>
  Object.fromEntries(Object.entries(TEXTS).map(([key, texts]) => [key, texts[LANGUAGE[locale]]]));
export const homeLaterMessages: MessagesByLocale = { es: only('es'), gl: only('gl'), en: only('en') };
