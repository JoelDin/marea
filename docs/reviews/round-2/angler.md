# Review round 2: angler

Date: 2026-12-28. Commit reviewed: 4383927. View of someone who fishes A Mariña from rock, beach, quay and a small boat.

## Score: 6 / 10

**1 critical, 3 major, 9 minor.** Much better than round 1: the islet is gone, species follow the seasons, night and rock advice exist, and in the bad sea of these days it says "no" and why. It is not yet an app to trust with a trip. In a week with 6.5 m of sea one sheet says that "the whole week" is about 83 of 100. It proposes quays where the Xunta bans fishing. For squid it sends you after dark to open rock when it holds sheltered quays to be just as good.

## How it was tested

- **Ran:** the built app at phone size (390 x 844), live on 28 December and with the test server (calm and normal). The engine, by script, on the real ground of the coast: ten species, twelve months, 38 shore and 8 boat spots around Xove, with the sample week moved to each month, sea temperatures I set by hand and waves scaled to 0.35 and 0.55. Harbours with waves at 0.35, 0.5 and 0.6.
- **Opened:** the official texts named below.
- **Judgement** is my opinion as an angler.

## Critical

### C1. "The whole week is around 83 of 100", with 6.5 m of sea

**Reproduce (live, 28 December):** `/?p=43.56406,-7.18698&s=sargo&m=shore`, Praia de Lóngara.
**Seen:**
- The sheet says "Ningún rato destaca: toda la semana ronda 83 de 100".
- On Thursday 31 at 12:00 the same sheet says "No recomendado", 5.7 m against a limit of 2.0 m, and the same "83" line below.
- Of the five hours I opened, only Sunday 3 at 10:00 and 13:00 were not refused, both with "precaución".
- In "Mejor momento de la semana" this beach is number 1, index 85, "Sin una hora mejor", with no day or hour. The others in the list say "domingo 3, 18–22 h".

**Consequence:** the only usable stretch is a few hours on Sunday, and the app says any time is as good. Someone who reads the list and picks Thursday goes to a beach under a very heavy sea.
**Cause:** `isFlat` in `packages/scoring/src/windows.ts` skips the hours that are not allowed (`if (!h.allowed) continue`) and asks only whether the rest are alike.
**Fix:** a week is flat only if nearly all its remaining hours are allowed. If not, give the stretches with their day, as for the others. As a second barrier, `sheet.windows.flat` and `home.list.flat` must never appear when the outlook has hours of danger. Test: a week with one calm morning.

## Major

### M1. It proposes harbours where fishing is banned

**Verified:** Portos de Galicia publishes a [list of its ports](https://www.portosdegalicia.gal/documents/10627/95821/202108_Indice+Portos+Pesca+deportiva/6ed3af25-422a-4f64-aa0c-c644e26a5232), linked from the page that the app already cites. It marks 18 as "NON PERMITIDO". Ten are spots of the app: **Raxó, Sanxenxo, O Grove, O Xufre (Peirao do Chufre), Camariñas, Cabo de Cruz, Redes, Testal, San Pedro (de Visma) and Santa Cristina de Cobres**. Muelle de Besada is probably another ("PONTEVEDRA" is on the list too).
**Reproduce:** with a calm sea, each of them gave 60 allowed hours of 60, with indexes of 89 to 92.
**Also:** Muelle de San Diego (A Coruña) and Muelle Concepción Arenal (Ferrol) are proposed the same way. `DECISIONS.md` says that commercial quays are left out, and the San Diego point is on the Calvo Sotelo quay in OpenStreetMap, a name the filter excludes. I believe both belong to State port authorities, which the Portos de Galicia rule does not cover; I did not find their fishing rules.
**Consequence:** a fine. The note "consulta el plano oficial" does not make up for index 92 and "condiciones muy buenas".
**Fix:** copy the list to `packages/config/data` with its date. Drop the banned ports in `tools/spots/choose.ts`, and veto them on a tap. Give each other port its own note: "libre" (Rinlo, Nois, Portocelo, Bares) or "solo en tramos" (Celeiro, Burela, San Cibrao, Foz, Morás, Ribadeo). Leave out State ports until their rules are checked. Test by name.

### M2. For squid at night it chooses the open rock

**Reproduce:** test server, calm, squid, shore, opening position.
**Seen:** "Mejor hoy, 18–20 h, Punta de Morás", "Roca expuesta al oleaje", "de noche no verás venir la ola", and "46 zonas equivalentes; esta es la más cercana". The sun sets at 18:00. The same place leads "Cualquiera" (octopus, from 8 h, still dark).
**Consequence:** the app itself says that 46 places are as good and picks the one with the worst fall. Nobody here goes to Morás in the dark for squid when Celeiro is there.
**Cause:** ties are broken by distance only, in `packages/scoring/src/rank.ts`; `home.ts` takes the first with a window.
**Fix:** inside a group of equals, order by safety first ("ok" before "caution"), then less exposed at night, then distance. The plate can say "la más resguardada de 46".

### M3. The index of a quay still uses the open sea

**Reproduce (engine, 28 December, 18:00, squid):**

| Wave outside | Porto de Celeiro (exposure 0) | Punta de Morás (exposure 1) |
|---|---|---|
| waves x0.35, about 1.0 m | 85 | 88 |
| x0.5, about 1.5 m | 32 | 69 |
| x0.6, about 1.8 m | 4 | 12 |

All of these hours were allowed. The app explains it with "el mar está fuerte (2,7 m)" on the Celeiro sheet, a few lines under "No sabemos qué ola hay aquí dentro".
**Consequence:** when it blows outside is when one goes to the quay for squid, and there the app gives 4 of 100. At 1.5 m it prefers the cape, which is backwards and less safe. Round 1 (M2) asked for this; only the safety text was changed.
**Fix:** for exposure up to `shelteredUpTo`, treat the swell factor as unknown but not as a limit: out of the product, lower confidence and a line saying so. `swellFactor` in `packages/scoring/src/factors.ts` and its callers, `kernel.ts` included. Keep the safety block as it is.

## Minor

- **m1. Two spots are in Asturias.** Muelle de la Punta and Fontela are in Castropol (checked in OpenStreetMap), with Galician sizes and licence. `choose.ts` cuts by longitude; also drop what is `near` Castropol.
- **m2. The reason given can be the wrong one.** At Celeiro: "Esta semana no recomendamos pescar desde costa. Rachas de 53 km/h (precaución desde 50 km/h)". A caution does not close a week; the real reason is the unknown wave with 2.3 to 5.7 m outside.
- **m3. "Falta la altura de las olas" beside "Fuera hay 3,5 m"**, live, at Celeiro. Say which point has no data, or only the second.
- **m4. The harbours of San Cibrao, Foz and Morás are not spots.** They can be searched but never ranked, because Praia Gaiosa, Punta Tupide and Punta de Morás are under 600 m away (`harbourApartKm`). A quay and a cape are not the same place: they are what one swaps when the sea is up. 36 of the 61 harbours taken from OpenStreetMap are in this case, some of them duplicates.
- **m5. The ban on lights is folded away.** For squid the sheet shows only the size; the ban is under "Ver las normas para cualquier especie". So is the port rule on a port sheet. Show each where it applies (`RulesPart` in `apps/web/src/sheet/Parts.tsx`).
- **m6. Rock advice comes too late.** "Antes de bajar a la orilla" is after the tide, the weather, the sun and the moon. Put it under the safety line (`PlaceSheet.tsx`).
- **m7. Boat: nothing about wind against tide or river bars.** The sea on the bar at Foz or O Barqueiro with the ebb is what turns small boats over, and I found no text about it. The model cannot see it: a fixed note in boat mode is enough.
- **m8. "Best" places with index 20.** The live weekly list ends with Porto de Portocelo, 20 of 100, "Sin una hora mejor". Under 40 it should not be listed.
- **m9. Still open from round 1:** no path, parking or difficulty (m9); huge ties with no filter by rock, beach or quay (m7); "100 m con los bañistas" on beaches in December (m8); boat marks such as "Canal a 1,1 km al NNO de A Sombriza" (m4).

## What round 1 reported

| Round 1 | Now |
|---|---|
| C1 islets | Fixed: As Salseiras, Vilán de Fóra and the others named are gone. Illa da Estrela stays; I did not check its access |
| M1 "no better hour" for conger | Fixed for conger (3–7 h, 20–24 h). The same function causes C1 above |
| M2 harbours and rías | Half: they are listed, and danger is now "no sabemos". See M1, M3 and m4 |
| M3 night and rock | Fixed in the sheet; see M2 and m6 |
| M4 wrasse at Christmas | Fixed: see below |
| M5 rules | Fixed: lights, gear, and PescaREC when logging. See m5 |
| m3 "San Ciprián", m5 Roncadoira | Fixed, tried live |

## Verified as good

- **Species by season (engine, calm sea).** Best index of the day from shore, median of 38 spots:

  | Month | Wrasse | Gilthead bream | Sea bass | White seabream | Octopus | Mackerel |
  |---|---|---|---|---|---|---|
  | January | 71 | 30 | 81 | 84 | 86 | 67 |
  | April | 77 | 45 | 82 | 83 | 78 | 91 |
  | August | 87 | 84 | 84 | 83 | 82 | 76 |
  | December | 74 | 60 | 84 | 84 | 86 | 59 |

  Wrasse never led "Cualquiera" from December to April. In December octopus, sea bass, white seabream, horse mackerel and conger lead; mackerel in spring; wrasse and bream in summer. That is believable. With more sea, sea bass and white seabream take over, as they should. Wrasse at 74 in December is still generous.
- **Bad sea, live:** shore and boat refused, with the wave, the limit, the AEMET warning and "Podría quedar por debajo del límite el domingo 3". Boats are blocked at night.
- **Land or boat** is a clear switch in sight on the first screen, and the limits change with it.
- **Rules, against the official texts:** all the Galician sizes (Orden 27/07/2012); 42 cm for sea bass (RD 347/2011, art. 4 bis, with the note on outer waters); 5 kg, 16 kg per boat, 2 octopus, gear and daylight for boats (Orden 17/09/2009); octopus closure of 2026; ban on lights (Ley 11/2008); declaration within 24 hours (RD 214/2026). All with source and date.
- **Wording:** the Spanish and Galician texts I read are natural: preamar, refachos, lura, robaliza, xarda, "marea viva".

## Not tested

- Access on the ground, and the plan of each port with its allowed stretches.
- Pollack in 2027: one search did not find the final text. The app blocks it as unconfirmed, which is right.
- The pollack rules of 2026 in the EU text, and the port rules of A Coruña and Ferrol.
- Offline use, the log, comparing, installation and a real phone. Night screen outdoors.
- Galician on screen: I only read its texts in the code.
- The southern rías beyond the list of spots and the harbours of M1.
- The monthly figures come from one December week moved in time, so its winds and swell are not those of each month.
