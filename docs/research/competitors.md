# Competitors and angler needs

Checked 2026-12-27. Input for product, scoring and design decisions on Marea.

**How to read this.** Every claim is one of:

- **[F]** observed fact: seen on the page linked, or measured by us
- **[O]** opinion of a user, angler or seller
- **[I]** our own inference
- **UNVERIFIED**: we could not open the primary source

App Store ratings and prices are for the Spanish store unless stated. They change, and the reviews shown by the store are a small selection chosen by the store, not a sample.

**Main limits of this research**

- Only one real forum thread on decision-making could be opened (Rapaleando, 2009, mostly Cantabria, Asturias and the Basque Country). The rest are blogs and shop guides, some with lures to sell.
- No videos were watched, and no apps were installed. Findings about apps come from store listings, public web pages and store reviews.
- No usable source on thresholds for **boat** anglers in Galicia was found. Do not present boat thresholds as evidence-based.

---

## 1. Products

### 1.1 Summary

| Product | Question it answers | Is the index explained? | Price seen | Offline | Rating |
|---|---|---|---|---|---|
| [PescaPlus](https://pescaplus.es/mejores-horas/burela) (web, ES) | When and where to fish, 195 Spanish points | **Yes**, itemised points | Free, sells tackle | Not stated | n/a |
| [Fishbrain](https://apps.apple.com/es/app/id477967747) | Where others catch, and when | "Advanced AI", no method on the listing | In-app items €14.99 to €89.99 | Not stated | 4.7 (79K, [US store](https://apps.apple.com/us/app/fishbrain-fishing-app/id477967747)) |
| [Fishing Points](https://apps.apple.com/es/app/id1203032512) | Best hours, plus saved spots | Partly: "solunar theory, tides and other factors" ([site](https://fishingpoints.app/)) | Premium, items €1.99 to €19.99 | Yes, only NOAA charts named | 4.6 (2.3K) |
| [WeFish](https://apps.apple.com/es/app/id1272125949) (Spanish) | Species activity by zone, and logbook | Says it is based on 500,000 logged catches, no method | [PRO](https://wefish.app/es/pro/) €4.99/month, €29.99/year | Not stated | 4.8 (2.4K) |
| [Nautide](https://apps.apple.com/es/app/id1413108902), the official tablademareas app | Tides, coefficient, waves, solunar | Solunar theory explained in help | PRO €4.49/month, €24.95/year | Not stated | 4.7 (610) |
| [tablademareas](https://tablademareas.com/es/lugo/burela) / tides4fishing (web) | Same, by port | Same | Free | Web only | n/a |
| [Mareas Cerca de Mí](https://apps.apple.com/es/app/mareas-cerca-de-m%C3%AD/id957143504) | Next tide near me | No index | Remove ads €1.99 | Not stated | 4.6 (5.8K) |
| [Windy.com](https://apps.apple.com/es/app/id1161387262) | Wind, waves and weather on a map | No fishing index, models are named | Items €3.49 to €34.99 | Not stated | 4.7 (12K) |
| [Navionics Boating](https://apps.apple.com/es/app/id744920098) | Depth and route | No index | Central and West Europe €59.99 | **Yes**, with subscription | 2.7 (188) |
| [iMar](https://apps.apple.com/es/app/imar/id545093470), Puertos del Estado | Official sea state, buoys, tide gauges | No index, data sources stated | Free | Not stated | 2.8 (42) |
| [MeteoGalicia](https://apps.apple.com/es/app/meteogalicia/id895754916) | Official Galician forecast, sea state | No index | Free | Not stated | 3.6 (227) |
| [Windguru](https://www.windguru.cz/) | Wind and wave table by spot | UNVERIFIED | UNVERIFIED | UNVERIFIED | n/a |

All facts in the table are [F] from the linked page unless marked.

### 1.2 PescaPlus: the closest competitor

This one matters most. It is Spanish, free, covers Burela, Viveiro and Ribadeo, and scores 0-100 by hour, species and mode. It uses Open-Meteo, as we plan to. All observations are from [its Burela page](https://pescaplus.es/mejores-horas/burela) on 2026-12-27.

**Does well [F]**

- Separates fish activity from fishing conditions, and scores shore, boat and kayak separately.
- "¿Por qué esta puntuación?" lists each factor with its points and whether it is physical data or its own calculation.
- Shows the source, update time, next update and the distance to the model grid point.
- Offers calendar, WhatsApp share, comparison with nearby zones and an email alert.

**Does badly [F]**

- **Contradicts itself on safety.** The page warns "Condiciones peligrosas próximas horas: olas de hasta 3.4 m" and "Evita la roca expuesta". The same page rates shore conditions "Buenas (76)" and calls today "Día muy prometedor".
- **Windows too wide to act on.** One load gave "mejor ventana todo el día", another 07:00 to 15:00.
- **Its tide coefficients look wrong.** See section 3.3.
- The current-conditions block used a model point 25.1 km away. The number is shown, but nothing says what it means for confidence.
- Its [national ranking](https://pescaplus.es/donde-pescar) gave the top 15 coastal places the same score, 83, so the order carries little information.
- One page lists scores, seven data tables, a guide, a shop and regulations.

### 1.3 Others

**Fishbrain**
- Strength [F]: catches from a large community, private waypoints, species identification.
- One reviewer says catches are forced onto preset places miles away, which spoils forecasts [O, 2021]. Another says BiteTime lists trout that are not in their lake and omits the species they fish for, and that support blamed the algorithm [O, 2024]. Both on the [US listing](https://apps.apple.com/us/app/fishbrain-fishing-app/id477967747).
- A Spanish-language reviewer on [Google Play](https://play.google.com/store/apps/details?id=com.fishbrain.app&hl=es) says spot locations are never exact and access is missing on arrival [O, 2021].
- Aggregators report paywall and billing complaints. UNVERIFIED: Trustpilot refused access.
- Depth charts are listed for the USA and Canada, plus C-Map Social [F].

**Fishing Points**
- Strength [F]: hourly activity, tides, waves, sea temperature, currents and private catch log in one place.
- A 2023 reviewer on the [US listing](https://apps.apple.com/us/app/fishing-points-fishing-app/id1203032512) titled "Pretty useless" never catches on "high fish activity days" and says the forecasts "mean nothing" [O]. The developer answered that most users find it accurate [F]. No evidence was offered.

**WeFish**
- Strength [F]: Spanish company and language, filters by fishing method, catch locations are private.
- Says its predictions are not based on "algoritmos aproximativos" but on real catches [F: the claim]. We found no published validation or sample size by zone.

**tablademareas and Nautide**
- Strength [F]: "la pleamar será dentro de 5 horas y 18 minutos" answers the question in a sentence. It also explains significant and maximum wave height, and says the tables are not valid for navigation.
- Calls solunar tables "una predicción fiable" and praises their "gran nivel de precisión" ([page](https://tablademareas.com/tablas-solunares/conclusion)) [F: the claim]. Section 1.4 shows weak support for that.
- Admits that its water temperature is still in development and should be used with caution [F].
- Two Spanish reviewers call the price high or excessive [O, 2018 and 2022].

**Mareas Cerca de Mí**
- One reviewer asks for an explanation of terms, and of which time zone is shown [O, 2020].

**Windy.com**
- Strength [F]: many named models, including resolution in places.
- "Completa pero compleja": too many steps, and settings are not remembered [O, 2024].
- In its [forum](https://community.windy.com/topic/30328/premium-windy-not-showing-better-forecast-resolution), a paying user found "resolution" misleading, because Premium did not change model resolution [O].

**Navionics**
- Strength [F]: 0.5 m contours and offline charts. We cannot match this with a ~115 m grid and must not appear to.
- A 2023 reviewer objected to an unannounced commercial change. The developer confirmed that expired subscriptions no longer allow chart detail downloads [F].

**iMar**
- Strength [F]: official buoys and tide gauges with real-time data.
- Several reviewers thought it broken because the first screen is a fixed map with no zoom or search. The developer had to explain that locations are under another tab [O and F]. The lesson: the first screen must accept a location.

**MeteoGalicia**
- Reviewers report cut-off tide tables on iPad and text too large after an update [O, 2025 and later]. Another says the long-range forecast is the same everywhere. The agency replied that medium-range output is only a trend [F].

**Also seen:** [InfoMarea](https://www.infomarea.com/) (tides, coefficients, solunar), [AiPeces](https://www.aipeces.com/) (log, clubs, forecasts), and [ForecastX](https://forecastx.app/es/), which announces a 0-100 species index "muy pronto". This space is filling up.

### 1.4 Is solunar activity supported?

- [Quigley et al., 2023](https://doi.org/10.1007/s42452-023-05379-8) compared several solunar services with catch per unit effort in a freshwater trout fishery. No significant relationship was found with solunar values, lunar phase or illumination. Air temperature predicted better. [F, abstract read through Crossref]
- [Lowry et al., 2007](https://ncseagrant.ncsu.edu/hooklinescience/does-the-moon-affect-offshore-tournament-catch-rates), 145 Australian offshore tournaments: catch related to lunar phase in 5 of 8 species. [F, secondary summary read]
- Neither covers sea bass or bream in Galicia. The low weight for the moon in SPEC section 4 is right. [I]

---

## 2. How anglers decide

### 2.1 What they ask, in likely order

The order is **[I]**, built from the sources below. No source ranks these steps.

1. **Is it safe, and can I stand there?** Swell, period, gusts, warnings.
2. **Is there the right amount of sea?** Too flat is as bad as too rough for bass and white seabream.
3. **What is the tide doing in my free hours?** Phase and direction first, then coefficient.
4. **Does that meet dawn or dusk?**
5. **Which spot suits this wind and swell direction?** Sheltered or exposed.
6. **What colour is the water?** Clear, stained or brown.
7. **What do I fish for, and how?**

### 2.2 Thresholds mentioned

All are [O]. They disagree, and that is a finding.

| Factor | Value | Source |
|---|---|---|
| Swell, bass | about 1 to 1.5 m, turbid water | [Entre Cañas, Galicia](https://turevistadepesca.es/lubina-a-spinning-en-galicia/) |
| Swell, bass | ideal 0.6 to 1.2 m; 1.3 to 2 m strong; over 2 m "muy técnico o peligroso" | [FIZK](https://fizk.com/guias/lubina-spinning-desde-costa/) |
| Swell, bass | 0.5 to 1 m | [PescarHoy](https://pescarhoy.com/especie/lubina) |
| Swell, bass, forum | 1.5 to 2 m at ~12 s; 1 to 1.5 m with short period; over 1.2 m, some places hold 2.5 m | [Rapaleando](https://www.rapaleando.com/foros/index.php?topic=8723.0) |
| Swell, bass, beach bait | 1.5 to 2.5 m | [La Mar](https://hqj-david.blogspot.com/2007/03/pesca-de-lubina-en-playa-fondo.html) |
| Swell, white seabream | 0.6 to 1 m with wide foam | [Entre Cañas](https://turevistadepesca.es/pesca-del-sargo-con-vinilo/) |
| Period | 8 to 12 s ideal; 4 to 7 s messy; over 13 s very powerful | FIZK |
| Wind | sea to land, 7 to 14 knots | FIZK |
| Wind | W, SW or light NW; NE and E worst for several, but one says others do well in NE | Rapaleando |
| Coefficient | 60 to 90, or 70 to 95 on rock | FIZK |
| Coefficient | springs **and** neaps best; medium better than neaps; not too strong; quite strong | Rapaleando, four posters |
| Tide phase | two hours either side of low and high water ("regla del 2") | Entre Cañas |
| Tide phase | falling | Rapaleando (two posters), [Pesca Rías Baixas](https://pescariasbaixas.com/blog/lubina-a-spinning-tres-escenarios-de-mar-y-que-senuelo-montar-en-cada-uno/) at dawn with foam |
| After a storm | first 48 hours as the sea drops | Pesca Rías Baixas |
| Water | stained better than clear, though one poster disagrees | FIZK, Rapaleando |

**What this means [I]**

- Swell needs a **curve with a peak**, not "less is better". The overlap for bass is roughly 1 to 1.5 m, falling off on both sides.
- **Safety is separate.** At 2 m some still fish while others call it dangerous. A good score there must not become a recommendation.
- Coefficient has no agreed best value. Show it as context, and keep its scoring weight modest and editable.
- "Swell falling after a storm" is a pattern anglers name that no product we saw calls out.
- One poster notes that coves 5 km apart behave differently. That is finer than our ~8 km wave and current grid, so we must say so.

**A safety reminder [F].** In July 2020 a 41-year-old man fishing for white seabream with a rod [fell into the sea at Valdoviño](https://digitaldeleon.com/nacional/desaparece-pescador-caer-agua-valdovino). The report gives no sea state. The Xunta has issued [orange coastal alerts for A Mariña](https://www.xunta.gal/es/notas-de-prensa/-/nova/011039/xunta-activa-alerta-naranja-para-manana-por-temporal-costero-noroeste-coruna) with waves of up to 6 m.

### 2.3 Vocabulary

Galician entries marked RAG were checked in the [Real Academia Galega dictionary](https://academia.gal/dicionario). Others need a native speaker before release.

| Spanish | Galician | Meaning and use |
|---|---|---|
| marea viva / muerta | marea viva / morta (RAG) | spring / neap tide |
| coeficiente | coeficiente | 20 to 120 scale, section 3 |
| pleamar / bajamar | preamar / baixamar (MeteoGalicia feed) | high / low water |
| subiendo, llenante / bajando, vaciante | enchente / devalo (RAG lists *devalo*) | rising / falling |
| **repunte**, estoa | **repunta** (RAG) | **Trap, see below** |
| mar de fondo | mar de fondo | swell |
| espuma, espumero | escuma (RAG) | whitewater |
| agua tomada | auga tomada | stained water |
| mar plato, mar echada | mar en calma | flat sea |
| pedrero, roca | pedra, rocha | rocky shore |
| nordeste | nordés | north-easterly |
| lubina | robaliza (RAG) | sea bass |

**Trap:** [AiPeces](https://www.aipeces.com/blog/mareas-y-pesca-4-lecturas-que-cambian-tu-jornada) uses *repunte* for slack water at high or low tide. The RAG defines *repunta* as the **start of the rising tide**. Do not translate one as the other. Write "marea parada" and "empieza a subir".

---

## 3. Tide coefficient

### 3.1 Definition

The coefficient gives the size of a tide in hundredths of a reference tide, from 20 to 120. SHOM, the French hydrographic service, defines it for **Brest**. [French Wikipedia](https://fr.wikipedia.org/wiki/Calcul_de_mar%C3%A9e) describes it as the semidiurnal range divided by the mean equinoctial spring range, 6.10 m at Brest, times 100. About 95 is a mean spring, 45 a mean neap, 70 the boundary. We did not find SHOM's own text of the formula.

SHOM treats it as valid from Dunkirk to Saint-Jean-de-Luz (search excerpt of a SHOM document, UNVERIFIED). Its use in Galicia is a Spanish habit, and a reasonable one: the same tidal wave reaches both coasts. [I]

### 3.2 Can we derive it?

**Yes, as an approximation.** The [MeteoGalicia feed](https://servizos.meteogalicia.gal/mgrss/predicion/mareas/jsonMareas.action) has times and heights but **no coefficient field** [F]. We tested this method:

```
R(i)  = high(i) - mean(low before, low after)
Rs(i) = (R(i-1) + 2*R(i) + R(i+1)) / 4      # evens out the two daily tides
C(i)  = 100 * Rs(i) / U(port)
```

`U` was fitted on December 2026 and tested on January 2027 against the Brest values on [maree.info](https://maree.info/82/calendrier), which credits SHOM. Up to 58 tides per port:

| Port | U (m) | Mean error | 95 % within | Worst |
|---|---|---|---|---|
| Ría de Foz | 3.71 | 1.8 | 3.6 | 4.5 |
| A Coruña | 3.54 | 1.9 | 4.4 | 5.0 |
| Ferrol | 3.63 | 1.7 | 3.9 | 4.1 |
| Ferrol Porto Exterior | 3.55 | 1.7 | 4.4 | 5.0 |
| Corme | 3.48 | 1.9 | 3.8 | 4.3 |
| Camariñas | 3.48 | 2.0 | 4.2 | 5.3 |
| Corcubión | 3.48 | 1.9 | 4.6 | 5.4 |
| Muros | 3.48 | 2.0 | 4.6 | 5.4 |
| Vilagarcía, Ribeira, Pontevedra | 3.42 | 1.9 | 4.4 | 4.7 |
| Vigo | 3.32 | 1.9 | 4.0 | 4.4 |
| Marín | 3.31 | 2.0 | 4.2 | 4.3 |
| **A Guarda** | 3.26 | **4.5** | **10.1** | **10.6** |

- **Limit:** two winter months only. Repeat over a full year, including an equinox, before freezing `U`.
- A Guarda fits worse for a reason we did not find. Use Vigo's value there, or investigate.
- Without smoothing, mean error at the other ports was about 3, and the worst case about 9.
- Our `U` values are fitted by us. Do not ship a copied table of coefficients: maree.info and tablademareas publish theirs under their own terms.
- Do **not** derive it from Open-Meteo sea level without a separate test. Outside the MeteoGalicia ports, show the range in metres instead. [I]

### 3.3 Competitors disagree with Brest

| Date | Brest (maree.info) | [tablademareas](https://tablademareas.com/mareas/coeficiente-marea) | [PescaPlus](https://pescaplus.es/mejores-horas/burela) |
|---|---|---|---|
| 27 Dec 2026 | 96 / 93 | 84 / 80 | 91 |
| 28 Dec | 89 / 84 | 76 / 71 | 74 |
| 29 Dec | 78 / 73 | 66 / 61 | 55 |
| 30 Dec | 67 / 61 | 57 / 53 | **36, "marea muerta"** |
| 31 Dec | 55 / 51 | 49 / 47 | 42 |
| 1 Jan 2027 | 47 | not checked | 60 |
| 2 Jan | 45 / 44 | not checked | **76, "marea viva"** |

- PescaPlus shows a spring tide on 2 January, when Brest is at its **neap**. [F]
- Over all of 2026, the tablademareas values fit the A Coruña tidal range best when shifted by about **36 hours** (mean mismatch 3.3, against 9.8 unshifted). That fits a formula that follows the moon without the delay of the real tide. [F for the numbers, I for the cause]

**Consequence:** anglers used to tablademareas will see a different number from ours, by 10 or more on some days. Ours can be right and still look wrong. The label must explain this.

### 3.4 Label

- Main text: **"Coeficiente ≈ 90 · marea viva"**. Always show "≈" and round to the nearest 5.
- Detail: "Estimado a partir de la amplitud prevista en {puerto} (MeteoGalicia). Referencia: Brest. Otras webs pueden dar valores distintos."
- Bands: under 45 muy muerta, 45 to 69 muerta, 70 to 94 viva, 95 and over muy viva. The split at 70 is sourced; the outer bands are our wording.
- Always show the range in metres beside it.

---

## 4. Interface patterns

### Learn from

1. **One sentence before any chart.** tablademareas states the tide and the time left in words.
2. **Explained score.** PescaPlus lists each factor and tags measured data against its own calculation.
3. **Mode changes the thresholds.** Shore, boat and kayak are scored apart.
4. **Two ways in:** "I have a day, where?" and "I have a spot, when?".
5. **Tide curve with day and night shading, a "now" marker and activity on the same axis,** so tide and dusk line up by eye.
6. **Provenance on the panel:** source, update time, distance to the model point.
7. **Scrubber within thumb reach [I]:** fixed at the bottom, large handle, haptic or visual snap to high water, low water, dawn and dusk, plus a "now" button. The scrubber should carry a small tide curve, so that it answers a question before it is moved.

### Avoid

1. A green score beside a danger warning (PescaPlus).
2. A "best window" that lasts all day.
3. A ranking of ties. Show a band, or say that the spots are equivalent.
4. A first screen that ignores the user's location (iMar).
5. Forgetting species, mode and layers between visits (Windy complaint).
6. Wide hourly tables that need sideways scrolling on a phone.
7. Smooth colour that suggests more detail than an ~8 km grid holds.
8. Words such as "fiable" or "científico" for an uncalibrated index.
9. Ads, shop links or sign-up inside the decision path.
10. Precise decimals for uncertain values.

---

## 5. Requirements

**The first screen must answer within 5 seconds, without a tap:**

> Is it safe? Is now good, or when is the next good window? Where? What is the tide doing? How sure are we?

Example: *"Mejor hoy: 16:30 a 18:30 en {zona}. Marea bajando, mar de 1,2 m. Confianza media."* On a dangerous day: *"Hoy no recomendamos pescar desde roca: olas de 3,4 m."*

"Already in SPEC" means that the spec asks for it, sometimes less precisely.

| # | Requirement and acceptance test | Evidence | Status |
|---|---|---|---|
| **R1** | **Danger beats score everywhere.** With a fixture over the shore safety limit, no ranked list, window, map label or share text recommends the spot, and the warning is visible without scrolling at 390x844. | PescaPlus contradiction, 1.2 | Already in SPEC; "everywhere" is new |
| **R2** | **Five-second answer.** At 390x844 with cached data, safety state, best window, place, tide direction and confidence are visible with no tap or scroll. In a test, 4 of 5 people answer "¿cuándo y dónde?" within 5 s. | iMar and Windy complaints | New suggestion |
| **R3** | **Usable windows.** Every recommended window lasts 1 to 4 hours and gives a reason. If conditions are flat all day, say "sin una hora claramente mejor". | "Todo el día" window, 1.2 | New suggestion |
| **R4** | **Tide in words and curve.** Shows rising, falling or slack, time to the next turn, height, port name and "now" marker. Within 5 min of MeteoGalicia at 3 ports. | tablademareas; section 2 | Already in SPEC; wording is new |
| **R5** | **Honest coefficient.** Shows "≈", nearest 5, range in metres and the source text. Over a full year at A Coruña, Foz and Vigo, 95 % within 7 of Brest before rounding. Hidden where no port table applies. | Section 3 | New suggestion |
| **R6** | **Swell curve with a peak.** For bass from shore, 1.2 m scores higher than both 0.2 m and 3 m. Height, period and direction are shown together. | Table 2.2 | Already in SPEC; the test is new |
| **R7** | **Explained score.** Every score opens a factor list with value, effect and source, plus one plain sentence. Missing inputs are listed as missing. | PescaPlus strength; Fishbrain "algorithm" complaint | Already in SPEC |
| **R8** | **Separate confidence with a reason.** Low confidence always names its cause, such as "modelo a 9 km" or "previsión a 6 días", and looks different without relying on colour. | 25.1 km grid point; Windy resolution confusion | Already in SPEC; naming the cause is new |
| **R9** | **No false detail.** Inside rías and harbours the map shows a low-resolution state, and no contour or arrow is finer than its source grid. | ~8 km and ~115 m grids | Already in SPEC |
| **R10** | **Shore or boat is chosen once, kept, and changes thresholds.** The same input gives different safety results for each. | PescaPlus modes | Partly in SPEC; persistence is new |
| **R11** | **Remembers the user.** Species, mode, layers and last place survive a restart, offline too. | Windy complaint | New suggestion |
| **R12** | **Ranking handles ties.** Spots within 3 points are shown as equivalent, then ordered by distance. | 15 places tied at 83 | New suggestion |
| **R13** | **Offline with visible age.** In flight mode, the last forecast opens in under 3 s with its age. Past its horizon it stops recommending. | Navionics and iMar complaints | Already in SPEC; the expiry is new |
| **R14** | **No account, ads or shop. Catches stay on the device.** A network test shows no request containing a catch, its photo or its position. | Price complaints; privacy is a selling point for WeFish and Fishbrain | Partly in SPEC; the network test is new |
| **R15** | **Moon stays minor.** Changing only the moon moves the index by 5 points at most, and the text says the evidence is weak. | Section 1.4 | Already in SPEC; the limit is new |
| **R16** | **"Mar bajando" signal.** Flags the 48 h after a swell peak when height is falling and already under the safety limit. | Pesca Rías Baixas; two forum posts | New suggestion |
| **R17** | **Local words, explained.** "Coeficiente", "mar de fondo", "marea viva" and "índice de condiciones" each open a one-sentence help text in the three languages. *Repunte* and *repunta* are never swapped. | Mareas Cerca de Mí review; RAG | New suggestion |
| **R18** | **Wind relative to the shore.** Shows "de mar", "de tierra" or "cruzado" beside the compass direction, at any point with a known coast direction. | Forum and FIZK | Partly in SPEC; the label is new |

---

## 6. Why an angler would leave

The ranking is [I].

1. **It says "good" when the sea is dangerous.** One case ends trust, and could end worse.
   *Mitigation:* R1, a safety check separate from the score, and a link to official warnings. No warning shown must never read as "safe".
2. **It says "excellent" and they catch nothing.** The Fishing Points review is exactly this.
   *Mitigation:* call it an index of conditions, never of catches. Show reasons and confidence. Let the log compare past index values with results, blank days included.
3. **A number differs from the one they know,** above all tide times and coefficient.
   *Mitigation:* name the port and source, match MeteoGalicia, and use the text in 3.4.
4. **It does not know their spot.** Coves 5 km apart behave differently, and our grid cannot see that.
   *Mitigation:* R8 and R9. Say "zona", not "puesto", and let private notes correct it.
5. **It is slow or confusing on the rocks:** no signal, wet hands, sun, too many layers.
   *Mitigation:* R2, R11 and R13, large targets at the bottom, high contrast, at most one data layer on by default.

---

## 7. Open points for other work

- **Minimum size of sea bass conflicts.** PescaPlus shows about 36 cm for Burela. [AiPeces](https://www.aipeces.com/blog/pesca-de-la-lubina-desde-costa-cuando-donde-y-con-que) and PescarHoy give 42 cm for the Cantabrian side, and AiPeces includes northern Galicia. The regulations research must settle this from official text.
- **AEMET yellow and orange thresholds** for A Mariña were not found. Safety limits need an official source.
- Boat thresholds need a source or an explicit "our own cautious value" label.
- Galician terms need native review.
