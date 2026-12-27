# Review round 1: angler

Date: 2026-12-27. View of someone who fishes A Mariña from rock, beach and a small boat.

## Score: 5 / 10

**1 critical, 5 major, 9 minor.** The sea, the tide and the rules shown are honest, and the app does not push anyone out on a bad day. But on a good day its first proposal off Xove is an islet, for a night fish it says that any hour will do, and it has nothing for the sheltered water where people really fish in winter.

How it was tested: the built app at phone size. Live mode with the real sea of 27 December (waves 3.4 m now, 6.5 m on Thursday), and the test server for calm, normal and storm in Spanish and Galician. Spots were compared by script with the OpenStreetMap coastline the project uses. "Verified" is measured or read; "Judgement" is my opinion.

## Tasks

| Task | Result |
|---|---|
| Sea bass near Xove tomorrow | Live: no spot all week, with the reason. Right. Calm sea: sends you to As Salseiras (C1) |
| Punta Roncadoira on Tuesday | Found by search. Clear "No recomendado", 2.8 m against 2.0 m. Good answer. It is not a listed spot |
| Squid from the harbour tonight | No useful answer (M2) |
| Octopus, where and is it allowed | Size, 2 per day, closed season and source are right and on the sheet |
| Boat for pollack, first calm day | Live: no day under 1.5 m, calmest on Sunday 3 at 1.8 m. On 2 January the sheet warns of a possible closed season from 1 January. Good |
| Compare two spots | Works; one wrong word (m1) |
| Log a blank day and a catch | A 38 cm bass and a 0.8 kg octopus are flagged as undersized, with source. Good |
| No signal | Reload and sheet work, with the age of the data in view. Good. Tested by cutting the network in the browser, not on a phone |

## Critical

### C1. The first proposal off Xove is an islet

**Reproduce:** calm scenario, opening position, shore. As Salseiras is the headline for sea bass, white seabream, squid, octopus, wrasse and conger, and first in "Ahora" and "Esta semana" for them.
**Verified:** the spot (43.73073, -7.48802) is 12 m from Illa de Sarón (Ansarón), a separate islet in OpenStreetMap, and about 390 m from the nearest mainland shore. The app's own casting limit is 300 m. In bad weather, "Avisarme cuando baje" also offers to watch it.
The same happens at **Illa Vilán de Fóra** (Camariñas), 236 m from the mainland, on the far side of the O Bufardo strait. The strait is described in [this article](https://www.hola.com/viajes/20260313889325/costa-da-morte-ruta-cabo-vilan-camarinas/).
**Not verified:** whether anyone can cross to either at low tide. I found no source that says so.
**At sea:** the text only says "Acceso no comprobado". Someone who trusts it may try to cross at low water and be cut off by the tide.
**Cause:** `tools/spots/choose.ts` (`reachableCoast`) joins land cells of about 115 m, so a narrow channel disappears.
**Fix:** decide with the coastline itself: drop a shore spot when the nearest land is a closed ring without a town or a bridge. Remove these two now. Check by hand Insua da Cal, Illa de Xangal, Illa da Estrela, Insuas do Lago and Rego do Barco, which are named after islets. Add a test with these names.

## Major

### M1. "No better hour" for a fish that only bites at night

**Reproduce:** calm, conger, shore. The plate says "Hoy, sin una hora mejor. Condiciones parecidas todo el día", and the sheet "Ningún rato destaca: toda la semana ronda 92 de 100".
**Verified:** at Punta de Morás on 30 December the index is 31 at 13:00, 74 at 17:00 and 93 at 21:00. The same screen shows "Índice 30, condiciones flojas".
**Why it matters:** it tells you to go at noon, the worst time.
**Cause:** `isFlat` in `packages/scoring/src/windows.ts` drops the hours under 40 before asking whether the day is flat.
**Fix:** a day is flat only if nearly all its allowed hours are usable. Otherwise give the stretch: "de noche, de 19 a 7 h". Test it with conger and squid.

### M2. Nothing for harbours and inner rías, which is winter fishing

**Verified:**
- Live, 27 to 29 December: Celeiro quay, Ribadeo quay, O Barqueiro and the Ortigueira ría are "Peligro", judged by a wave of 2.7 to 3.5 m from a model point 11 to 18 km away in open sea.
- Celeiro, Burela, San Cibrao and Foz harbours are not in the list of spots. The builder leaves out places with exposure under 0.1 (`leastExposure`), so the most sheltered water is excluded by design.
- One year of the same wave model off Xove (October 2025 to September 2026, 08 to 17 UTC, days with at least two hours under the wave limits): exposed shore 7 of 31 days in December, 6 of 31 in January, 2 of 28 in February; other shore 13, 12 and 4; boat 4, 3 and 0. In July: 30, 31 and 26 of 31. This uses one model point; the app takes the worst around, so it is stricter.

**Judgement:** the limits are right for open rock and I would not raise them. Applying an open-sea wave to a quay behind a breakwater is not caution, it is lack of data. On most winter days the app says the same "no" to Estaca de Bares and to Ribadeo quay, and people learn to ignore it. "Zonas menos expuestas" helps little: it lists Covas, Area and Canaveirás, near the mouth of the Viveiro ría.
**Fix:** do not relax the limit. Add a separate class, "puerto o ría resguardada", with a hand-checked list and the link to the official port plan. Where exposure is near zero say "no sabemos qué ola hay aquí dentro; fuera hay 3,4 m", and still show tide, light, wind and gusts without a recommendation.

### M3. Not a word about the night or the rock

**Reproduce:** calm, conger, `/?p=43.7224,-7.4682&t=2026-12-29T02&s=congrio&m=shore`.
**Verified:** Punta de Morás at 03:00 in December gives 91, "condiciones muy buenas", with the usual line about looking at the sea when you arrive. In the dark you cannot. A search of the app's texts found no mention of going with someone, a life jacket, a head torch, wet rock or 112. The scoring review noted the missing caution as minor (its m5) and it is still open; as an angler I rate it major.
**Fix:** for shore spots at night, level "precaución" with "de noche no verás venir la ola: ve de día antes, acompañado". For exposed rock, a short fixed list: watch the sea for 15 minutes, never alone, life jacket, boots with grip, a way out for the rising tide, 112.

### M4. In late December it sells wrasse as the best fishing

**Verified:** at Punta de Morás, 28 December at 13:00: wrasse 88, white seabream 76, sea bass 72, gilthead bream 60. The sheet itself says "43 % de su mejor época", which costs 3 points. In "Cualquiera" wrasse leads at midday. The project's research puts wrasse at 0.45 in December and says the best months are in summer.
**Judgement:** nobody here goes for maragota at Christmas; it is time for sargo and lubina. Gilthead bream at 60, "condiciones buenas", from winter rock is also too kind.
**Fix:** give the season enough weight to order the species, at least 0.12 for wrasse, or cap the index by season (0.45 gives no more than about 65). Test the order of species by month in "Cualquiera".

### M5. Rules that end in a fine are missing

**Verified in the official texts:**
- Lights and electrical devices that attract fish are banned: [Ley 11/2008, art. 23 quater](https://www.boe.es/buscar/act.php?id=BOE-A-2009-805). This is the first thing a squid angler needs to know.
- Per licence: 2 rods or lines with at most 6 hooks, lures count as hooks, 2 squid jigs, 2 *garabetas* and one gaff: [Orden 17/09/2009, art. 14](https://www.xunta.gal/dog/Publicados/2009/20090924/Anuncio2E716_es.html).

Both are in `docs/research/regulations.md` and in neither `regulations.json` nor the app. Also, the log saves a sea bass or a pollack without recalling that it must be declared in PescaREC within 24 hours. The research asked for that reminder on the log screen; today it is only in the sheet.
**Fix:** two general rules, with the lights one shown under squid, and the reminder with its link when saving a species that must be declared.

## Minor

- **m1. Compare says "Mejor rato de la semana: Ninguno" for a flat week.** Praia de Lago for octopus, with index 79 and within limits. `CompareSheet.tsx:149` treats "flat" as "none". Say "Sin una hora mejor".
- **m2. "Con esta marea queda en seco" at high water.** Ribadeo quay (43.5335, -7.0365) with 3.9 m of tide, and O Barqueiro with 3.0 m. The depth map has the ground there at 5.7 and 4.7 m above chart datum. Say "según el mapa de fondo, que aquí es poco fiable".
- **m3. "San Ciprián" does not find San Cibrao.** The first results are in Zamora. Add the Spanish names people use as alternatives, and put Galicia first.
- **m4. Boat marks are hard to say.** "Relieve a 1,1 km al NNE de Punta de Morás", "Escalón a…". Locals say "piedra", "bajo" and "veril"; the sheet already says "Veril".
- **m5. Known marks go missing.** Punta Roncadoira is served by a spot named after the islet beside it, Insua da Cal. Prefer the name of the cape on the mainland.
- **m6. The "roca expuesta" label and the safety limit disagree.** The label starts at exposure 0.6 (`tools/spots/build.ts`) and the strict limit at 0.35, although the comment says they are the same. Ten rocky points get the strict limit without the label.
- **m7. Very large ties.** Squid: 47 spots "equivalentes: elige por cercanía". True, but no help. Offer to filter by beach, rock or harbour.
- **m8. Bathers in December.** "Mantén 100 m con los bañistas" on every beach all winter is noise that hides "acceso no comprobado".
- **m9. No access information.** No parking, path or difficulty for any spot. It is admitted, but it is what decides a trip. Even "sendero en OpenStreetMap a 80 m" would help.

## Missing, outside the ten species asked for

Judgement: faneca, choco, pinto, rodaballo and lenguado are everyday catches here. The log accepts them as "Otra especie", which is enough for now.

## What is right

- It refuses open rock and boats in 2.8 to 6.5 m of sea, says which limit, that it is not official, and when the sea may ease.
- Later hours under the limit are marked as "No es una recomendación".
- Tides, coefficient, high and low water read as a local table would.
- Sizes, limits and closed seasons come with source and date, and pollack in 2027 is marked "Sin confirmar".
- Earlier fixes make sense at sea: the strict limits now cover open coast (260 of 365 shore spots), and doubtful hours a week ahead are not sold.
- Galician reads naturally: robaliza, xarda, xurelo, congro, lura, polbo, preamar, refachos. No Spanish left over in the screens read.

## Not checked

- Access on the ground to any spot, and the port plans one by one.
- The 2027 rule for pollack: a search did not find the final text.
- Red night screen outdoors, a real phone, and installation.
- "Porto de Lago" (Xove): next to an industrial port. I could not confirm who manages it or whether fishing is allowed.
- Seasons other than winter, and the southern rías beyond the list of spots.
