# Species research: ten profiles for Marea

Date: 2026-12-27. Machine-readable twin: `species-draft.json` (same values, same source ids). Both are drafts for the config files.

**Grades.** A: peer-reviewed or official. B: reputable database. C: angling knowledge. **J: expert judgement**: the listed sources inform the number but do not state it. J values are the ones to change first when catch data exist.

**How sources were read.** Many papers were open only as abstracts, read through OpenAlex, Europe PMC or Crossref rather than the publisher. The source list says what was read for each. Nothing here should be quoted as a finding beyond that.

## 1. What matters most for the scoring design

1. **Temperature separates few species here.** Open-Meteo monthly means for 2024-2025 span 13.7-18.6 °C off A Mariña and 14.0-16.8 °C off Vigo (B: [openmeteo]). Only dorada (cold end) and abadejo (warm end) have measured limits near those values.
2. **Light is the best supported short-term factor**, but its direction changes by species. Use one curve per species, not a general "dawn and dusk" bonus.
3. **Tide phase has no direct study for any of the ten species** in what I found. Keep its curves shallow and tell the user it is angling knowledge.
4. **Swell limits in metres are all judgement.** The only measured facts are that sargo shelters in storms and that squid catch is best in low wind.
5. **Sea bass and horse mackerel records cannot be used near the coast.** iNaturalist blurs their position (section 6).
6. **Pelagic species depend on the season and the shoal, not the spot.** For caballa and jurel, show lower confidence in any spot ranking.
7. **Regulation is outside this file.** Octopus has closed seasons and recreational limits may apply to octopus, pollack and bass. Check with the regulations research before recommending them.

## 2. Names and identifiers

All ten names are accepted in both OBIS (WoRMS) and GBIF. Galician names come from the O Grove list (B: [nomes]), except *lura* and *polbo*, which a Xunta publication uses (A: [octOtero]).

| Spanish | Galician | English | Scientific name | AphiaID | GBIF key |
|---|---|---|---|---|---|
| Lubina | Robaliza | European sea bass | *Dicentrarchus labrax* | 126975 | 2394622 |
| Dorada | Dourada | Gilthead seabream | *Sparus aurata* | 151523 | 2392508 |
| Sargo | Sargo | White seabream | *Diplodus sargus* | 127053 | 5210968 |
| Maragota | Maragota | Ballan wrasse | *Labrus bergylta* | 126965 | 2383624 |
| Caballa (verdel) | Xarda | Atlantic mackerel | *Scomber scombrus* | 127023 | 2374149 |
| Jurel (chicharro) | Xurelo | Atlantic horse mackerel | *Trachurus trachurus* | 126822 | 5210473 |
| Abadejo | Abadexo | Pollack | *Pollachius pollachius* | 126440 | 2415872 |
| Congrio | Congro | European conger | *Conger conger* | 126285 | 2403490 |
| Calamar | Lura | European squid | *Loligo vulgaris* | 140271 | 2290374 |
| Pulpo | Polbo | Common octopus | *Octopus vulgaris* | 140605 | 2289671 |

**Caballa and estornino.** *Scomber colias* (AphiaID 151174, GBIF 2374161; Galician *rinchón*) is a separate, warmer-water species that reaches NW Iberia in years of high abundance (A: [colias13]). *S. scombrus* has an unmarked belly and no swim bladder (B: [fb-ss]). Belly spots on *S. colias* appeared only in search results: UNVERIFIED. The app should say that summer "caballa" may be estornino.

## 3. Species tables

### Lubina (*Dicentrarchus labrax*)

Profile confidence: **medium**. Temperature confidence: **low**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 7-28 °C | B: [fao-bass], [fb-dl], [lagoon] | Conflict: FAO 5-28, FishBase 8-24. Chosen 7-28 because feeding is reported to stop at 7 (lagoon, secondary). |
| Temperature preferred | 12-22 °C | J: [wright24], [fb-dl] | No measured wild preference found. Tagged UK bass averaged about 8.5 °C in winter, so cold water does not exclude them. |
| Depth, total | 0-141 m | A: [wright24], [fb-dl] | FishBase says 10-100 m; tags reached 141 m. Bass also use very shallow water. |
| Depth, useful to anglers | 0-25 m | J: [wright24], [bsf-bass] |  |
| Current | ideal 0-0.8 m/s, limit 1.5 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 1, kelpReef 0.9, mixed 1, sand 0.8, mud 0.5, seagrass 0.6, wreckHarbour 0.6 | J: [fb-dl] | FishBase: various bottoms, littoral, estuaries. |
| Wave height Hs, m | min 0.2, idealLow 0.6, idealHigh 1.8, max 3 | J: [bsf-weather] | No study of catch against wave height was found. Whitewater preference is angling knowledge. |
| Turbidity | Lures: clear water. Bait: some colour is acceptable. | C: [bsf-day] |  |
| Light (0-1) | dawn 1, day 0.6, dusk 1, night 0.8 | J: [pita11], [bsf-day] | Detected by day and night in A Coruña (pita11). The dusk peak is angling knowledge. |
| Tide phase (0-1) | low 0.6, flood 1, high 0.85, ebb 0.75 | J: [coros], [doyle17] | Rising tide is angling knowledge only. Doyle 2017 worked in a tidal area, but its abstract reports no tide effect. |
| Season, Jan-Dec | 0.55 / 0.45 / 0.45 / 0.65 / 0.75 / 0.75 / 0.7 / 0.7 / 0.85 / 0.95 / 0.9 / 0.7 | J: [wright24], [euskadi] | Tagged bass are shallow in Q2-Q3 and deeper in Q4-Q1 for spawning (UK, shifted for warmer water). Basque season is April to December. |
| Methods | Shore: spinning with lures, surfcasting, float. Boat: trolling, lures near reefs. | C: [bsf-bass] | |
| Absent or inactive when | Mature fish offshore to spawn in winter; flat, bright, clear water; feeding stops near 7 °C, which Galicia does not reach. | J: [wright24], [lagoon] | |

### Dorada (*Sparus aurata*)

Profile confidence: **medium**. Temperature confidence: **medium**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 12-28 °C | J: [ibarz07], [lagoon] | Fish refused food at 12 °C and 8 °C; critical minimum 9.3 °C is quoted for 25 °C-acclimated juveniles. The 28 °C upper bound is judgement. |
| Temperature preferred | 16-26 °C | J: [naseMore24], [ibarz07] | Culture optimum 24-26 °C is never reached in Galicia. Lower bound is judgement. |
| Depth, total | 1-150 m | B: [fb-sa] | Usually 1-30 m. |
| Depth, useful to anglers | 1-30 m | B: [fb-sa] |  |
| Current | ideal 0-0.6 m/s, limit 1.2 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 0.5, kelpReef 0.4, mixed 0.9, sand 1, mud 0.6, seagrass 1, wreckHarbour 0.5 | J: [fb-sa] | FishBase: seagrass, sand and the surf zone. |
| Wave height Hs, m | min 0, idealLow 0.2, idealHigh 1.0, max 2 | J: [fb-sa] | No evidence found. Judgement. |
| Turbidity | No evidence found; treat as neutral. | J: [fb-sa] |  |
| Light (0-1) | dawn 1, day 0.9, dusk 0.9, night 0.6 | J: [goldorada] | No wild diel study was read. Nearly neutral on purpose. |
| Tide phase (0-1) | low 0.6, flood 1, high 0.95, ebb 0.7 | J: [fb-sa] | No tide study found. Assumes feeding on flooded flats. |
| Season, Jan-Dec | 0.25 / 0.2 / 0.3 / 0.5 / 0.7 / 0.8 / 0.9 / 0.95 / 1 / 0.85 / 0.5 / 0.3 | J: [goldorada], [lagoon], [ibarz07], [openmeteo] | Mediterranean fish leave lagoons in autumn, spawn with a peak in mid-November and return around March. Local water of 13-14 °C in Jan-Apr is close to the feeding limit. |
| Methods | Shore: surfcasting with crab, mussel or worm. Boat: bottom fishing at anchor. | C: [euskadiBait] | |
| Absent or inactive when | Water below about 13 °C; autumn spawning migration. | J: [ibarz07], [lagoon] | |

### Sargo (*Diplodus sargus*)

Profile confidence: **medium**. Temperature confidence: **very low**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 10-28 °C | J: [fb-ds] | No thermal limits were found; FishBase gives none. Neutral wide range. |
| Temperature preferred | 13-24 °C | J: [fb-ds] | No evidence. Neutral wide range, so temperature gets a low weight. |
| Depth, total | 0-50 m | B: [fb-ds], [aspillaga16] | Telemetry also saw spawning trips deeper than 50 m. |
| Depth, useful to anglers | 0-20 m | J: [fb-ds] |  |
| Current | ideal 0-0.8 m/s, limit 1.5 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 1, kelpReef 0.9, mixed 0.9, sand 0.4, mud 0.1, seagrass 0.6, wreckHarbour 0.7 | J: [fb-ds] | Rocky reefs and Posidonia. |
| Wave height Hs, m | min 0.2, idealLow 0.6, idealHigh 1.8, max 2.8 | J: [fb-ds], [aspillaga16] | FishBase: frequents the surf zone. Telemetry: fish move to shelter in storms. So moderate swell helps and storms do not. The metre values are judgement. |
| Turbidity | Whitewater and slight colour favour it. | C: [bsf-weather] |  |
| Light (0-1) | dawn 1, day 0.8, dusk 0.85, night 0.6 | J: [giacalone22], [fb-ds], [sargoSicily] | Review: diurnal with a few exceptions. FishBase: surf zone mainly at dawn. Four Sicilian fish were nocturnal. |
| Tide phase (0-1) | low 0.5, flood 1, high 0.95, ebb 0.65 | J: [fb-ds] | No tide study found. Assumes feeding on intertidal rock as it floods. |
| Season, Jan-Dec | 0.8 / 0.75 / 0.7 / 0.65 / 0.65 / 0.65 / 0.65 / 0.65 / 0.75 / 0.85 / 0.85 / 0.8 | J: [fb-ds], [giacalone22] | Resident, so nearly flat. FishBase spawning January to March. Autumn and winter rise reflects swell and is judgement. |
| Methods | Shore: float in whitewater, bottom bait from rocks. Boat: bottom fishing near reefs. | C: [veiga10] | |
| Absent or inactive when | Storm seas; deep sand or mud. It is the main shore-angling species in southern Portugal. | J: [aspillaga16], [veiga10] | |

### Maragota (*Labrus bergylta*)

Profile confidence: **high**. Temperature confidence: **medium**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 5-25 °C | B: [fb-lb], [almaiz25] | FishBase 5-25; experiment gives an acquired tolerance zone of 3.4-22.8 °C in small Scottish fish. |
| Temperature preferred | 12-18 °C | J: [aasen25], [almaiz25] | Grazing optimum 15.3 °C (wrasses pooled); intrinsic zone 7.9-16.8 °C. |
| Depth, total | 1-50 m | B: [fb-lb] | Usually 2-30 m. |
| Depth, useful to anglers | 2-25 m | J: [fb-lb] |  |
| Current | ideal 0-0.5 m/s, limit 1.0 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 1, kelpReef 1, mixed 0.7, sand 0.1, mud 0, seagrass 0.4, wreckHarbour 0.6 | J: [fb-lb], [bsf-wrasse] | Rocks, reefs and seaweed. |
| Wave height Hs, m | min 0, idealLow 0.2, idealHigh 1.0, max 2 | J: [fb-lb] | No evidence found. Judgement. |
| Turbidity | No evidence found; treat as neutral. | J: [fb-lb] |  |
| Light (0-1) | dawn 0.8, day 1, dusk 0.7, night 0.1 | J: [villegasHR] | 92% of 25 Galician fish were detected more, and moved further, by day. |
| Tide phase (0-1) | low 0.7, flood 1, high 0.95, ebb 0.8 | J: [fb-lb] | No tide study found. Nearly neutral. |
| Season, Jan-Dec | 0.4 / 0.4 / 0.45 / 0.6 / 0.8 / 0.9 / 0.95 / 0.95 / 0.9 / 0.8 / 0.6 / 0.45 | J: [villegasRep], [euskadi], [bsf-season] | Females spawn January to April in Galicia. Basque list: all year. UK anglers catch most in summer. |
| Methods | Shore: bottom or float with crab or worm close to rock, soft lures. Boat: bottom fishing over reef. | C: [euskadiBait], [bsf-wrasse] | |
| Absent or inactive when | Night; sand or mud; cold spells. Home range is about 0.09 km², so a spot either holds them or does not. In Norway they went deeper in winter. | J: [villegasHR], [freitas21] | |

### Caballa (verdel) (*Scomber scombrus*)

Profile confidence: **medium**. Temperature confidence: **medium**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 8-20 °C | J: [mackEgg], [fb-ss] | Spawners avoid below 8.5 and above 13.5 °C, but that is egg habitat. The upper bound is judgement. |
| Temperature preferred | 11-16 °C | J: [fb-ss], [mackSpawn], [mackEgg] | FishBase: inshore in spring at 11-14 °C. Spawning optimum about 11 °C. Upper end widened for summer juveniles. |
| Depth, total | 0-1000 m | B: [fb-ss] | Usually 0-200 m. |
| Depth, useful to anglers | 5-60 m | J: [fb-ss], [bsf-mack] | Shore catches need deep water close in. |
| Current | ideal 0.1-0.9 m/s, limit 1.8 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 0.8, kelpReef 0.8, mixed 0.8, sand 0.8, mud 0.8, seagrass 0.8, wreckHarbour 1 | J: [fb-ss] | Pelagic: seabed is almost irrelevant. |
| Wave height Hs, m | min 0, idealLow 0, idealHigh 1.2, max 2.2 | J: [bsf-weather] | No evidence found. Judgement, mainly fishability. |
| Turbidity | Visual feeder: clear water preferred. | C: [bsf-day] |  |
| Light (0-1) | dawn 1, day 0.8, dusk 1, night 0.25 | J: [fb-ss], [mackLight] | Mainly diurnal (FishBase). Feeding falls to nearly zero below a light threshold, though surface feeding at night is possible. |
| Tide phase (0-1) | low 0.7, flood 1, high 0.9, ebb 0.9 | J: [bsf-mack] | Anglers favour tidal runs. Nearly neutral. |
| Season, Jan-Dec | 0.3 / 0.5 / 0.85 / 1 / 0.9 / 0.65 / 0.6 / 0.6 / 0.6 / 0.5 / 0.35 / 0.25 | J: [mackCant], [euskadi] | Spring spawning run along the Cantabrian coast; Basque season April and May with isolated fish all year. Galicia set slightly earlier by judgement. |
| Methods | Shore: feathers and small metal lures from piers. Boat: feathers, handline. | C: [bsf-mack] | |
| Absent or inactive when | The shoal has moved on. Presence is driven by migration, not by the spot. | J: [mackCant] | |

### Jurel (chicharro) (*Trachurus trachurus*)

Profile confidence: **low**. Temperature confidence: **low**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 10-21 °C | J: [scadEgg], [scadEgg2] | Proxy: eggs develop at 10.5-21.2 °C. No adult limits were found. |
| Temperature preferred | 12-18 °C | J: [scadEgg] | Proxy: best egg survival 12.2-15.8 °C, widened. |
| Depth, total | 0-1050 m | B: [fb-tt] | Usually 100-200 m. |
| Depth, useful to anglers | 3-60 m | J: [fb-tt], [bsf-scad] |  |
| Current | ideal 0.05-0.8 m/s, limit 1.6 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 0.8, kelpReef 0.8, mixed 0.8, sand 0.9, mud 0.7, seagrass 0.8, wreckHarbour 1 | J: [fb-tt] | Schools over sand; pelagic, so weak effect. |
| Wave height Hs, m | min 0, idealLow 0, idealHigh 1.2, max 2.2 | J: [bsf-weather] | No evidence found. Judgement. |
| Turbidity | No evidence found; treat as neutral. | J: [fb-tt] |  |
| Light (0-1) | dawn 0.8, day 0.5, dusk 1, night 0.9 | J: [bsf-scad] | Most active from sunset and nearer the bottom by day (angling source). |
| Tide phase (0-1) | low 0.8, flood 1, high 0.9, ebb 0.9 | J: [fb-tt] | No tide study found. Nearly neutral. |
| Season, Jan-Dec | 0.45 / 0.4 / 0.45 / 0.5 / 0.6 / 0.7 / 0.8 / 0.85 / 0.95 / 1 / 0.85 / 0.6 | J: [euskadi] | Basque list: almost all year, especially autumn. |
| Methods | Shore: small feathers, sabiki, light lures from piers at dusk. Boat: feathers, sabiki. | C: [bsf-scad] | |
| Absent or inactive when | Bright daytime in shallow water; shoal elsewhere. | J: [bsf-scad] | |

### Abadejo (*Pollachius pollachius*)

Profile confidence: **high**. Temperature confidence: **high**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 9-20 °C | J: [pollGrow], [gonse24] | Tested 9-21 °C: no growth at 21. One tagged fish ranged from about 9.5 to 18 °C. Bounds rounded. |
| Temperature preferred | 11-15 °C | A: [pollGrow], [gonse24] | Growth plateau 12-15 °C, lower at 18. Iroise Sea tags: 11-13 °C in winter and 13-14 °C in summer. |
| Depth, total | 0-200 m | B: [fb-pp], [gonse24] | FishBase 40-200, usually 40-100; tags show 0-80 m most of the time and up to 186 m. |
| Depth, useful to anglers | 5-80 m | J: [gonse24], [fb-pp] |  |
| Current | ideal 0.05-0.9 m/s, limit 1.6 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 1, kelpReef 1, mixed 0.8, sand 0.2, mud 0.1, seagrass 0.4, wreckHarbour 1 | J: [fb-pp], [bsf-poll] | Hard bottoms, kelp and wrecks. |
| Wave height Hs, m | min 0, idealLow 0.3, idealHigh 1.5, max 2.5 | J: [bsf-weather] | No evidence found. Judgement. |
| Turbidity | Visual hunter: clear water preferred. | C: [bsf-day] |  |
| Light (0-1) | dawn 1, day 0.7, dusk 1, night 0.5 | J: [bsf-poll], [gonse24] | Surface feeding at dusk is angling knowledge. One tagged fish dived by day and rose at night. |
| Tide phase (0-1) | low 0.7, flood 1, high 0.85, ebb 0.85 | J: [fb-pp] | No tide study found. Nearly neutral. |
| Season, Jan-Dec | 0.7 / 0.6 / 0.6 / 0.75 / 0.85 / 0.8 / 0.65 / 0.6 / 0.65 / 0.75 / 0.8 / 0.75 | J: [pollRep], [pollGrow], [openmeteo] | Galician spawning January to April, peak in February. In summer the 17-19 °C surface exceeds its preference, so it is deeper. UK shore season is summer, which does not transfer to warmer Galicia. |
| Methods | Shore: lures from deep rock marks at dawn and dusk. Boat: jigging and soft lures over reefs and wrecks. | C: [bsf-poll] | |
| Absent or inactive when | Warm surface water above about 18 °C; sand; shallow bays in summer. | J: [pollGrow] | |

### Congrio (*Conger conger*)

Profile confidence: **medium**. Temperature confidence: **very low**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 7-24 °C | J: [fb-cc] | No thermal data were found. Neutral wide range. |
| Temperature preferred | 10-20 °C | J: [fb-cc] | No evidence. Neutral wide range covering all local values. |
| Depth, total | 0-1171 m | B: [fb-cc] |  |
| Depth, useful to anglers | 3-100 m | J: [fb-cc], [bsf-conger] |  |
| Current | ideal 0-0.4 m/s, limit 1.0 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 1, kelpReef 0.8, mixed 0.8, sand 0.3, mud 0.3, seagrass 0.2, wreckHarbour 1 | J: [fb-cc], [bsf-conger] | Rock and sand (FishBase); holes, wrecks and very rough ground (anglers). |
| Wave height Hs, m | min 0, idealLow 0.2, idealHigh 1.5, max 2.5 | J: [fb-cc] | No evidence found. Judgement. |
| Turbidity | Hunts largely by scent: coloured water is acceptable. | C: [bsf-day] |  |
| Light (0-1) | dawn 0.4, day 0.1, dusk 0.8, night 1 | J: [fb-cc], [pita11] | Nocturnal (FishBase). In A Coruña it left its refuge at dusk or at night. |
| Tide phase (0-1) | low 0.85, flood 1, high 1, ebb 0.85 | J: [fwg-conger] | Anglers prefer slack water so that the bait holds bottom; that is about fishability. |
| Season, Jan-Dec | 0.5 / 0.45 / 0.45 / 0.5 / 0.6 / 0.75 / 0.85 / 0.9 / 0.9 / 0.85 / 0.7 / 0.55 | J: [fwg-conger], [bsf-season] | General guide says June to October; UK source says closest inshore in summer. Citizen records also follow diver effort, so they are not used. |
| Methods | Shore: heavy bottom gear at night with fish or squid. Boat: bottom fishing over wrecks and reef. | C: [bsf-conger], [euskadiBait] | |
| Absent or inactive when | Daytime in shallow water; clean sand. Large adults leave for deep water to spawn once. | J: [bsf-conger], [fb-cc] | |

### Calamar (*Loligo vulgaris*)

Profile confidence: **medium**. Temperature confidence: **medium**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 10-20 °C | J: [slb-lv] | Conflict inside SeaLifeBase: range 13-20, "preferred" 18, model 7.4-19.4 with mean 11. Chosen 10-20. |
| Temperature preferred | 13-17 °C | J: [squidThesis], [squidEnv], [slb-lv] | Egg development range 12-17 °C (secondary). Catch per effort rose at low SST in Mallorca. |
| Depth, total | 0-500 m | B: [slb-lv] | Usually 20-250 m. |
| Depth, useful to anglers | 5-40 m | J: [squidMove] | Detections peaked at 25-30 m; anglers fished 20-35 m. Harbours extend it shallower. |
| Current | ideal 0-0.4 m/s, limit 0.9 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 0.7, kelpReef 0.7, mixed 0.9, sand 1, mud 0.6, seagrass 0.9, wreckHarbour 1 | J: [octSpawn] | No strong evidence. Nearly neutral. |
| Wave height Hs, m | min 0, idealLow 0, idealHigh 0.7, max 1.6 | J: [squidEnv] | Low wind maximised catch. Swell itself was not tested. |
| Turbidity | Clear water assumed: lures must be visible. | J: [squidEnv] |  |
| Light (0-1) | dawn 0.7, day 0.15, dusk 1, night 0.75 | J: [squidEnv], [squidThesis], [squidMove] | Best 30 minutes are around sunset; more active from sunset to sunrise. |
| Tide phase (0-1) | low 0.8, flood 1, high 1, ebb 0.85 | J: [squidEnv] | No tide evidence; the studies come from a nearly tideless sea. |
| Season, Jan-Dec | 0.75 / 0.6 / 0.45 / 0.35 / 0.4 / 0.45 / 0.5 / 0.6 / 0.8 / 0.95 / 1 / 0.9 | J: [squidEnv], [euskadi], [squidGal] | Higher catch per effort in colder months (Mallorca). Basque season May to December, possible all year. Mature animals all year in Galicia. Autumn peak is judgement. |
| Methods | Shore: jigs from piers at dusk. Boat: jigging at 20-35 m around sunset. | C: [squidMove], [bsf-squid] | |
| Absent or inactive when | Bright day, wind, heavy swell. Low salinity after rain is suspected but has no source here. | J: [squidEnv] | |

### Pulpo (*Octopus vulgaris*)

Profile confidence: **high**. Temperature confidence: **medium**.

| Item | Value | Grade and source | Reasoning |
|---|---|---|---|
| Temperature tolerated | 10-23.5 °C | J: [octEbro], [slb-ov] | Growth was positive from 12.3 to 23.5 °C in the Ebro Delta. Lower bound is judgement from the SeaLifeBase model minimum of 10. |
| Temperature preferred | 13-20 °C | J: [octEbro], [octOtero] | Bottom at Cíes averaged 12.9 °C in the upwelling months, so cool water is normal here. A reported 17.5 °C growth optimum is UNVERIFIED. |
| Depth, total | 0-347 m | B: [slb-ov] | Usually 0-100 m. |
| Depth, useful to anglers | 1-30 m | J: [octDen], [octSpawn] | On sand, 76.5% of dens were at 5-10 m (survey 5-21 m). Spawning habitat 5-30 m on rock. |
| Current | ideal 0-0.4 m/s, limit 0.9 | J: [stoner04] | No species evidence; neutral wide range |
| Seabed (0-1) | rock 1, kelpReef 0.9, mixed 1, sand 0.7, mud 0.4, seagrass 0.6, wreckHarbour 0.8 | J: [octDen], [octSpawn] | Dens on both rock and sand in Galicia. |
| Wave height Hs, m | min 0, idealLow 0, idealHigh 1.0, max 2 | J: [octDen] | No evidence found. Judgement, mainly gear contact with the bottom. |
| Turbidity | Low salinity is harmful: feeding stops at 20 psu, falls at 25-30. | A: [octSal] |  |
| Light (0-1) | dawn 1, day 0.7, dusk 1, night 0.7 | J: [octTele] | Crepuscular in Galician telemetry (24 tagged), with regular daytime trips. |
| Tide phase (0-1) | low 1, flood 0.9, high 0.75, ebb 0.9 | J: [octTele] | No tide study found. Low water only improves access from shore. |
| Season, Jan-Dec | 0.85 / 0.85 / 0.7 / 0.5 / 0.4 / 0.4 / 0.6 / 0.7 / 0.75 / 0.8 / 0.85 / 0.9 | J: [octLpue], [octOtero] | Landings per effort peak in winter in NW Spain. Females lay mostly in spring and then guard eggs. Closed seasons must be handled as regulation, not here. |
| Methods | Shore: octopus jig near rock. Boat: octopus jig on the bottom. | C: [octDen] | |
| Absent or inactive when | Fresh water after heavy rain in inner rías; brooding females in spring and summer. Check whether recreational capture is allowed. | J: [octSal], [octOtero] | |

## 4. General factors

| Factor | Evidence | Weight | Grade and source | Why |
|---|---|---|---|---|
| pressureTrend | against or absent | **low** | C: [perch14], [squidEnv] | A small lab trial on yellow perch found no effect (P = 0.55). Low pressure went with higher squid catch in Mallorca, but it travels with wind and season. |
| moonPhase | mixed and small | **low** | A: [muskie14], [reefMoon17], [squidEnv] | 341,959 muskellunge catches: about 5% maximum effect overall. Five Gulf of Mexico species: effect in two, none in three. Squid catch was best near new moon. |
| tidalRange | no direct evidence found | **low** | C: [bsf-tides], [stoner04] | Range matters mainly through current and access. It duplicates the moon signal, so do not count both. |
| tidePhase | plausible, little measured | **medium** | C: [coros], [stoner04] | No study of these ten species against tide phase was found. Keep curves shallow. |
| dawnDuskNight | good for several species | **high** | A: [villegasHR], [pita11], [squidEnv], [octTele], [mackLight] | Best supported short-term factor, but the direction depends on the species: wrasse by day, conger at night, squid at sunset, octopus at twilight. |
| waterTemperature | good in general, weak locally | **medium** | A: [stoner04], [pollGrow], [ibarz07], [openmeteo] | Strong driver of feeding, but local monthly means span only about 14-19 °C. It discriminates mainly for dorada (cold end) and abadejo (warm end). |
| chlorophyllFronts | good at large scale, none at spot scale | **low** | A: [fronts21], [octUpw] | Fronts attract schooling fish and squid. Upwelling explains up to 85% of year-to-year octopus catch, which says nothing about a given day. Use low, slightly more for mackerel and horse mackerel. |

The review by Stoner says temperature, light, current and prey density have the largest effects on catch with baited gear, changing it by up to a factor of ten (A: [stoner04]). That supports those factors in general, not any curve above.

## 5. Suggested weights (expert judgement, all J)

They sum to 1 per species. `season` includes the small record multiplier from section 6. No catch data calibrates them.

| Species | temperature | tide | current | depth | structure | seabed | swell | wind | light | pressureMoon | chlorophyllFronts | season |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Lubina | 0.08 | 0.12 | 0.08 | 0.1 | 0.12 | 0.06 | 0.14 | 0.06 | 0.12 | 0.02 | 0.03 | 0.07 |
| Dorada | 0.16 | 0.11 | 0.06 | 0.1 | 0.05 | 0.13 | 0.08 | 0.04 | 0.08 | 0.02 | 0.03 | 0.14 |
| Sargo | 0.04 | 0.12 | 0.06 | 0.12 | 0.14 | 0.13 | 0.16 | 0.05 | 0.09 | 0.02 | 0.02 | 0.05 |
| Maragota | 0.08 | 0.06 | 0.04 | 0.12 | 0.16 | 0.2 | 0.09 | 0.03 | 0.13 | 0.01 | 0.01 | 0.07 |
| Caballa (verdel) | 0.13 | 0.05 | 0.06 | 0.1 | 0.04 | 0.01 | 0.06 | 0.07 | 0.12 | 0.02 | 0.1 | 0.24 |
| Jurel (chicharro) | 0.08 | 0.06 | 0.06 | 0.09 | 0.04 | 0.02 | 0.07 | 0.07 | 0.19 | 0.03 | 0.09 | 0.2 |
| Abadejo | 0.15 | 0.06 | 0.07 | 0.14 | 0.15 | 0.12 | 0.06 | 0.04 | 0.12 | 0.01 | 0.02 | 0.06 |
| Congrio | 0.03 | 0.05 | 0.07 | 0.09 | 0.17 | 0.16 | 0.05 | 0.03 | 0.25 | 0.02 | 0.01 | 0.07 |
| Calamar | 0.1 | 0.05 | 0.06 | 0.11 | 0.03 | 0.04 | 0.12 | 0.12 | 0.22 | 0.04 | 0.03 | 0.08 |
| Pulpo | 0.07 | 0.05 | 0.07 | 0.13 | 0.12 | 0.16 | 0.11 | 0.05 | 0.11 | 0.01 | 0.04 | 0.08 |

## 6. OBIS and GBIF records

### Requests that work (tested 2026-12-27)

Area used: `POLYGON((-9.6 41.8,-6.9 41.8,-6.9 44.3,-9.6 44.3,-9.6 41.8))`. It includes part of northern Portugal and offshore water.

- **GBIF:** `GET https://api.gbif.org/v1/occurrence/search?taxonKey={key}&geometry={WKT}&hasGeospatialIssue=false&occurrenceStatus=PRESENT&limit=300&offset=0`. Useful extras: `datasetKey`, `basisOfRecord`, `license`, `month`, `facet`, `facetLimit`.
- **OBIS:** `GET https://api.obis.org/v3/occurrence?taxonid={AphiaID}&geometry={WKT}&size=5000&fields=...`. Useful extras: `datasetid`, `startdate`, `enddate`. Next page: `after={last id}`. Density: `/occurrence/grid/{precision}`.

| | GBIF | OBIS |
|---|---|---|
| Page size | `limit` is cut to 300 without an error | 10,000; above that, HTTP 400 |
| Paging limit | HTTP 400 past offset 100,000 | cursor with `after` |
| Bad geometry | HTTP 400, **plain text** | **HTTP 500**, JSON with `error` |
| Unknown name | `species/match` reports no match | **HTTP 200**, total 0, `error: NAME_NOT_FOUND` |
| CORS | `*` | `*` |
| Rate limit | 429 when busy; no number published | none found |

Clockwise and counter-clockwise polygons gave the same counts in both. Call these from the build pipeline, not from each browser: the data change slowly.

### Counts around Galicia

| Species | GBIF | of which trawl-survey rows | trawl hauls | OBIS | citizen records blurred by more than 10 km |
|---|---|---|---|---|---|
| Lubina | 87 | 1 | 1 | 74 | 69 of 74 |
| Dorada | 21 | 0 | 0 | 18 | 2 of 16 |
| Sargo | 25 | 2 | 2 | 21 | 0 of 21 |
| Maragota | 152 | 0 | 0 | 139 | 0 of 138 |
| Caballa (verdel) | 6639 | 3690 | 1000 or more | 2949 | 0 of 17 |
| Jurel (chicharro) | 17918 | 15819 | 1000 or more | 2098 | 7 of 7 |
| Abadejo | 32 | 11 | 5 | 18 | 1 of 18 |
| Congrio | 17384 | 17251 | 1000 or more | 122 | 2 of 121 |
| Calamar | 566 | 515 | 132 | 32 | 2 of 32 |
| Pulpo | 655 | 397 | 190 | 178 | 4 of 178 |

*S. colias*: 67 in GBIF (59 trawl rows, 33 hauls) and 5 in OBIS. The haul facet stops at 1,000.

- **GBIF totals mislead.** ICES trawl data (DATRAS) store several rows per haul: 300 conger rows came from 60 hauls. They fall mostly in September and October because that is when the survey runs.
- **Egg surveys are not fish.** 2,930 mackerel and 2,091 horse mackerel rows come from ICES Eggs and Larvae.
- **iNaturalist blurs some species** to a random point in a 0.2° cell ([iNaturalist help](https://help.inaturalist.org/en/support/solutions/articles/151000169938-what-is-geoprivacy-what-does-it-mean-for-an-observation-to-be-obscured-)). Here that affects 69 of 74 sea bass and all 7 horse mackerel. Always filter on `coordinateUncertaintyInMeters`.
- **Records follow people.** 52% of the usable citizen records sit in two 0.25° cells around Vigo and Cíes.

### Licences and citation

- **GBIF:** each record has its own `license`. In this area: CC BY 4.0, CC BY-NC 4.0 and two CC0. iNaturalist, Observation.org and Diveboard datasets are BY-NC; DATRAS and Eggs and Larvae are BY.
- **OBIS:** the licence is per dataset, in `intellectualrights` from `/v3/dataset/{id}`. The iNaturalist and Observation.org subsets are BY-NC.
- OBIS asks users to cite every dataset used plus OBIS itself ([manual](https://manual.obis.org/citing.html)). GBIF returns a ready citation in `/v1/dataset/{key}`. Its citation page refused my request, so its exact rules for API users, including derived-dataset DOIs, are UNVERIFIED.
- With BY-NC data the app must stay non-commercial, or drop those records. Show dataset names and links in the credits, and record `rightsHolder` if single records are shown.

## 7. Correcting observation bias

**Idea.** Phillips et al. compare a species with all records of similar species made in the same way, because they share the same bias (A: [phillips09]). I apply it as a simple ratio with shrinkage. That adaptation and its parameters are judgement.

1. Take OBIS bony fish (293496) and cephalopods (11707) from the iNaturalist and Observation.org marine subsets only. Leave trawl and egg surveys out.
2. Drop records with uncertainty above 10 km. Keep one per species, day and 0.01° position.
3. Per 0.25° cell: `n` = species records, `N` = all records, `p` = species share in the whole area.
4. `R = ((n + K*p) / (N + K)) / p`, with `K = 50`. With no records, R = 1 (neutral).
5. `multiplier = clamp(1 + 0.10 * log2(R), 0.90, 1.10)`.
6. If the species has fewer than 10 usable records in the area, use 1. That now applies to lubina (5) and jurel (0).

**Real data:** 3047 records downloaded, 2367 kept.

| Cell | Species | n | N | p | raw ratio | shrunk R | multiplier |
|---|---|---|---|---|---|---|---|
| A Mariña west (43.50-43.75 N, 7.75-7.50 W) | Dorada | 3 | 34 | 0.0059 | 14.92 | 6.63 | 1.1 |
| A Mariña west (43.50-43.75 N, 7.75-7.50 W) | Maragota | 0 | 34 | 0.0482 | 0.0 | 0.6 | 0.925 |
| A Mariña west (43.50-43.75 N, 7.75-7.50 W) | Caballa (verdel) | 6 | 34 | 0.0068 | 26.11 | 11.16 | 1.1 |
| A Mariña west (43.50-43.75 N, 7.75-7.50 W) | Pulpo | 1 | 34 | 0.0629 | 0.47 | 0.78 | 0.965 |
| A Mariña east (43.50-43.75 N, 7.50-7.25 W) | Dorada | 4 | 29 | 0.0059 | 23.32 | 9.19 | 1.1 |
| A Mariña east (43.50-43.75 N, 7.50-7.25 W) | Congrio | 2 | 29 | 0.0431 | 1.6 | 1.22 | 1.029 |
| A Mariña east (43.50-43.75 N, 7.50-7.25 W) | Pulpo | 0 | 29 | 0.0629 | 0.0 | 0.63 | 0.934 |
| A Coruña (43.25-43.50 N, 8.50-8.25 W) | Sargo | 11 | 209 | 0.008 | 6.56 | 5.48 | 1.1 |
| A Coruña (43.25-43.50 N, 8.50-8.25 W) | Congrio | 1 | 209 | 0.0431 | 0.11 | 0.28 | 0.9 |
| A Coruña (43.25-43.50 N, 8.50-8.25 W) | Pulpo | 10 | 209 | 0.0629 | 0.76 | 0.81 | 0.969 |
| Vigo-Cíes (42.00-42.25 N, 9.00-8.75 W) | Maragota | 55 | 800 | 0.0482 | 1.43 | 1.4 | 1.049 |
| Vigo-Cíes (42.00-42.25 N, 9.00-8.75 W) | Congrio | 41 | 800 | 0.0431 | 1.19 | 1.18 | 1.024 |
| Vigo-Cíes (42.00-42.25 N, 9.00-8.75 W) | Pulpo | 67 | 800 | 0.0629 | 1.33 | 1.31 | 1.039 |
| Vigo-Cíes (42.00-42.25 N, 9.00-8.75 W) | Sargo | 2 | 800 | 0.008 | 0.31 | 0.35 | 0.9 |

Worked by hand, pulpo in A Mariña west: p = 149/2367 = 0.0629. R = ((1 + 50 x 0.0629) / (34 + 50)) / 0.0629 = 0.78. Multiplier = 1 + 0.10 x log2(0.78) = 0.965.

**How weak is it? Very.** The A Mariña cells hold 34 and 29 usable records of all species together. Three dorada records there give a raw ratio near 15, and shrinkage still leaves 6.6, so the clamp does the real work. For rare species one observer can reach the limit. Divers and photographers also see other species than anglers catch. A low value never means the fish is absent. **My recommendation: ship it switched off or as an information layer, capped at 10%, and never use it to lower a spot in A Mariña.**

## 8. Weakest evidence and open points

- Current speed and swell in metres: judgement for all ten species.
- Temperature for sargo and congrio: none found. Jurel relies on egg experiments.
- Season curves: no monthly Galician recreational catch data found. They lean on Basque, UK and Mediterranean sources.
- UNVERIFIED, not used as evidence: 17.5 °C optimum growth for octopus (Aguado Giménez and García García 2002, paper not readable); December to April squid spawning peak in Galicia (Guerra and Rocha 1994, seen only as a citation); model "preferred temperatures" that search results attribute to FishBase, absent from the live pages.

## 9. Sources

| Id | Source | Grade | What was read | Note |
|---|---|---|---|---|
| fb-dl | [FishBase: Dicentrarchus labrax](https://www.fishbase.se/summary/Dicentrarchus-labrax.html) | B | page |  |
| fb-sa | [FishBase: Sparus aurata](https://www.fishbase.se/summary/Sparus-aurata.html) | B | page |  |
| fb-ds | [FishBase: Diplodus sargus](https://www.fishbase.se/summary/Diplodus-sargus.html) | B | page |  |
| fb-lb | [FishBase: Labrus bergylta](https://www.fishbase.se/summary/Labrus-bergylta.html) | B | page |  |
| fb-ss | [FishBase: Scomber scombrus](https://www.fishbase.se/summary/Scomber-scombrus.html) | B | page |  |
| fb-sc | [FishBase: Scomber colias](https://www.fishbase.se/summary/Scomber-colias.html) | B | page |  |
| fb-tt | [FishBase: Trachurus trachurus](https://www.fishbase.se/summary/Trachurus-trachurus.html) | B | page |  |
| fb-pp | [FishBase: Pollachius pollachius](https://www.fishbase.se/summary/Pollachius-pollachius.html) | B | page |  |
| fb-cc | [FishBase: Conger conger](https://www.fishbase.se/summary/Conger-conger.html) | B | page |  |
| slb-lv | [SeaLifeBase: Loligo vulgaris](https://www.sealifebase.se/summary/Loligo-vulgaris.html) | B | page |  |
| slb-ov | [SeaLifeBase: Octopus vulgaris](https://www.sealifebase.se/summary/Octopus-vulgaris.html) | B | page | Pools "O. vulgaris" worldwide; its temperature figures are dominated by tropical cells. |
| fao-bass | [FAO: European seabass fact sheet](https://www.fao.org/fishery/docs/CDrom/aquaculture/I1129m/file/en/en_europeanseabass.htm) | B | page |  |
| wright24 | [Wright et al. 2024, sea bass data-storage tags, UK](https://doi.org/10.1186/s40462-024-00482-w) | A | abstract + full text (first 100k characters) |  |
| doyle17 | [Doyle et al. 2017, sea bass acoustic telemetry, Ireland](https://doi.org/10.1038/srep45841) | A | abstract |  |
| pita11 | [Pita & Freire 2011, telemetry of wrasse, bass and conger, A Coruña](https://doi.org/10.3989/scimar.2011.75n4759) | A | abstract | Preliminary study, very few fish. |
| lagoon | [Prévost Lagoon telemetry (seabream, seabass, salema), Archimer 96070](https://archimer.ifremer.fr/doc/00849/96070/104122.pdf) | A | relevant passages | Thermal limits are cited by it from other papers (secondary). |
| ibarz07 | [Ibarz et al. 2007, gilthead sea bream at low temperature](https://doi.org/10.1016/j.aquaculture.2006.11.008) | A | abstract (Europe PMC) |  |
| naseMore24 | [Naše more 2024, sea bream feed trial at low temperature](https://hrcak.srce.hr/file/468148) | A | relevant passage | States the culture optimum as background, not as its own result. |
| goldorada | [Gulf of Lion seabream telemetry, 222 fish (Movement Ecology)](https://pmc.ncbi.nlm.nih.gov/articles/PMC12927243/) | A | relevant passages |  |
| giacalone22 | [Giacalone et al. 2022, white seabream movement review](https://doi.org/10.1007/s10641-022-01258-0) | A | abstract |  |
| aspillaga16 | [Aspillaga et al. 2016, white seabream telemetry](https://doi.org/10.1371/journal.pone.0159813) | A | abstract + relevant passages |  |
| sargoSicily | [White seabream tracked on an artificial reef, Sicily (2010)](https://doi.org/10.1080/11250000903464059) | A | abstract | Four fish. |
| veiga10 | [Shore angling catch, southern Portugal (2010)](https://doi.org/10.1111/j.1095-8649.2010.02665.x) | A | abstract |  |
| villegasHR | [Villegas-Ríos et al. 2013, ballan wrasse telemetry, Galicia](https://agris.fao.org/search/en/records/679ba4b4969e37f4376ee8a5) | A | abstract (AGRIS) |  |
| villegasRep | [Villegas-Ríos et al. 2013, ballan wrasse reproduction, NW Spain](https://doi.org/10.1071/MF12362) | A | abstract (Crossref) |  |
| almaiz25 | [Almaiz Palma et al. 2025, ballan wrasse thermal tolerance](https://doi.org/10.3389/fmars.2024.1507994) | A | abstract | Juveniles of about 21 g. |
| aasen25 | [Aasen et al. 2025, wrasse and lumpfish delousing model](https://doi.org/10.1016/j.aquaculture.2025.743127) | A | abstract | Several wrasse species pooled. |
| freitas21 | [Freitas et al. 2021, cod, pollack and ballan wrasse depth use](https://doi.org/10.1111/1365-2656.13497) | A | abstract |  |
| mackCant | [Rodríguez-Basalo et al. 2022, mackerel in the Cantabrian Sea](https://doi.org/10.1111/fog.12594) | A | abstract |  |
| mackSpawn | [dos Santos Schmidt et al. 2023, mackerel spawning](https://doi.org/10.1093/icesjms/fsad098) | A | abstract |  |
| mackEgg | [Mackerel egg habitat study, Frontiers 2024](https://doi.org/10.3389/fmars.2024.1461982) | A | full text via WebFetch | Spawning habitat, not feeding. |
| mackLight | [Mackerel feeding versus light, MEPS 1998](https://doi.org/10.3354/meps172089) | A | abstract |  |
| colias13 | [Chub mackerel off Portugal, 2013](https://doi.org/10.3989/scimar.03861.07b) | A | abstract |  |
| scadEgg | [Horse mackerel egg development, J. Fish Biol. 1987](https://doi.org/10.1111/j.1095-8649.1987.tb05270.x) | A | abstract | Eggs, not adults. |
| scadEgg2 | [Cunha et al. 2008, horse mackerel eggs](https://doi.org/10.1093/icesjms/fsm166) | A | abstract | Eggs, not adults. |
| pollGrow | [Person-Le Ruyet et al. 2006, pollack growth and temperature](https://doi.org/10.1016/j.aquaculture.2005.06.029) | A | abstract (Europe PMC) | Juveniles of about 143 g. |
| gonse24 | [Gonse et al. 2024, pollack telemetry and archival tags](https://doi.org/10.1111/jfb.15750) | A | abstract + full text (first 100k characters) |  |
| pollRep | [Pollack reproduction, Galician shelf (2013)](https://doi.org/10.1017/s0025315413000283) | A | abstract |  |
| squidEnv | [Cabanellas-Reboredo et al. 2012, recreational squid jigging](https://doi.org/10.1093/icesjms/fss159) | A | abstract | Balearic Islands. |
| squidMove | [Cabanellas-Reboredo et al. 2012, squid telemetry](https://doi.org/10.3354/meps09925) | A | abstract | Balearic Islands, 26 squid. |
| squidThesis | [Cabanellas-Reboredo PhD thesis](https://ibdigital.uib.es/greenstone/sites/localsite/collect/tesisUIB/index/assoc/Cabanell.dir/Cabanellas_Reboredo_Miguel.pdf) | A | relevant passages |  |
| squidGal | [Aspectos biológicos y ecológicos de Loligo vulgaris y Loligo forbesi en las costas de Galicia (1995)](https://openalex.org/W2916622208) | A | abstract |  |
| octTele | [Octopus telemetry, Atlantic Islands of Galicia (2024)](https://doi.org/10.1186/s40317-024-00361-6) | A | abstract |  |
| octDen | [Octopus dens on sand, Cíes (2014)](https://doi.org/10.3989/scimar.04071.28f) | A | abstract |  |
| octSpawn | [Essential habitats of cephalopods, Cíes (OAPN report)](https://www.miteco.gob.es/content/dam/miteco/es/parques-nacionales-oapn/red-parques-nacionales/programa-investigacion/1-identificacionycaracterizacion13-43_tcm30-445360.pdf) | A | abstract |  |
| octEbro | [Octopus growth in tanks, Ebro Delta (2011)](https://doi.org/10.3989/scimar.2011.75n1053) | A | abstract |  |
| octSal | [Octopus and low salinity (2016)](https://doi.org/10.1080/10454438.2016.1190953) | A | abstract |  |
| octUpw | [Otero et al. 2008, octopus catch and upwelling, Galicia](https://doi.org/10.3354/meps07437) | A | abstract |  |
| octOtero | [Otero et al., octopus life cycle in Galicia (Xunta PDF)](https://gaia.xunta.gal/sites/default/files/documentos/2025-09/Resultado_21.pdf) | A | relevant passages |  |
| octLpue | [Costas et al. 2014, octopus landings NW Spain (ICES CM 2014/P:06)](https://www.ices.dk/sites/pub/CM%20Doccuments/CM-2014/Theme%20Session%20P%20contributions/P0614.pdf) | A | abstract and results | Conference paper. |
| stoner04 | [Stoner 2004, environment and baited gear (review)](https://doi.org/10.1111/j.0022-1112.2004.00593.x) | A | abstract |  |
| muskie14 | [Vinson & Angradi 2014, lunar cycle and muskellunge catch](https://doi.org/10.1371/journal.pone.0098046) | A | abstract | Freshwater species. |
| reefMoon17 | [Lunar cycle and Gulf of Mexico reef fish catch (2017)](https://doi.org/10.1080/02755947.2017.1293574) | A | abstract |  |
| perch14 | [VanderWeyst 2014, pressure and yellow perch feeding](https://faculty.bemidjistate.edu/ahafs/wp-content/uploads/sites/2/2024/10/2014-VanderWeyst-D.-The-effect-of-barometric-pressure-on-feeding-activity-of-yellow-perch.pdf) | C | abstract | Undergraduate project, 12 trials, freshwater. |
| fronts21 | [Belkin 2021, ocean fronts and fisheries (review)](https://www.mdpi.com/2072-4292/13/5/883) | A | abstract + introduction |  |
| phillips09 | [Phillips et al. 2009, target-group background](https://doi.org/10.1890/07-2153.1) | A | abstract |  |
| euskadi | [Basque Government: species and fishing seasons](https://www.euskadi.eus/web01-a2arraku/es/contenidos/informacion/especies_tallas_cupos/es_def/index.shtml) | C | page | Official page, but its season list is angling information for the Basque coast, not Galicia. |
| euskadiBait | [Basque Government: recreational bait table](https://www.euskadi.eus/contenidos/informacion/lic_recreo_cebos/es_11051/adjuntos/tablacebos.pdf) | C | full |  |
| bsf-bass | [British Sea Fishing: bass](https://britishseafishing.co.uk/bass/) | C | relevant passages | UK angling, not Galicia. |
| bsf-poll | [British Sea Fishing: pollock](https://britishseafishing.co.uk/pollock/) | C | relevant passages | UK angling, not Galicia. |
| bsf-mack | [British Sea Fishing: mackerel](https://britishseafishing.co.uk/mackerel/) | C | relevant passages | UK angling, not Galicia. |
| bsf-scad | [British Sea Fishing: scad](https://britishseafishing.co.uk/scad/) | C | relevant passages | UK angling, not Galicia. |
| bsf-conger | [British Sea Fishing: conger](https://britishseafishing.co.uk/conger/) | C | relevant passages | UK angling, not Galicia. |
| bsf-wrasse | [British Sea Fishing: wrasse](https://britishseafishing.co.uk/wrasse/) | C | relevant passages | UK angling, not Galicia. |
| bsf-season | [British Sea Fishing: seasons](https://britishseafishing.co.uk/techniques-and-info/sea-fishing-and-seasons/) | C | relevant passages | UK angling, not Galicia. |
| bsf-day | [British Sea Fishing: day and night](https://britishseafishing.co.uk/techniques-and-info/daynight-fishing/) | C | relevant passages | UK angling, not Galicia. |
| bsf-weather | [British Sea Fishing: weather and sea](https://britishseafishing.co.uk/techniques-and-info/weather-and-sea-conditions/) | C | relevant passages | UK angling, not Galicia. |
| bsf-tides | [British Sea Fishing: tides](https://britishseafishing.co.uk/techniques-and-info/understanding-tides/) | C | relevant passages | UK angling, not Galicia. |
| bsf-squid | [British Sea Fishing: squid on rod and line](https://britishseafishing.co.uk/catching-squid-with-a-rod-and-line/) | C | relevant passages | UK angling, not Galicia. |
| coros | [COROS: shore bass and tides](https://coros.com/es/stories/coros-fishing/shore-seabass-fishing-understanding-tides) | C | page via WebFetch |  |
| fwg-conger | [Fishing World Guide: congrio](https://www.fishingworldguide.com/es/fish/congrio) | C | page via WebFetch | General guide, not Galicia. |
| nomes | [Romay & Padín, fish names of O Grove (Real Academia Galega / Xunta)](https://redogal.xunta.gal/sites/default/files/publicacions/2020-12/36_Romay%26Padin_PeixesOGrove_Aunios.pdf) | B | table |  |
| openmeteo | [Open-Meteo Marine SST, 2024-2025, two points](https://marine-api.open-meteo.com/v1/marine) | B | queried | Model/analysis values, two years, not a climatology. |
| obis | [OBIS API v3](https://api.obis.org/v3/) | B | queried |  |
| gbif | [GBIF API v1](https://api.gbif.org/v1/) | B | queried |  |
