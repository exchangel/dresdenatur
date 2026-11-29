# Open items

Things I could not verify or decide yet. Each one says what is known and what to do.

## Needs me (tests on my own devices)

- **ntfy on the iPhone.** Some iOS users say notifications only arrive while the ntfy app is
  open. Test: install ntfy, subscribe to the topic, run the "Daily alerts" workflow by hand with
  `force` on (or `DRY_RUN` off locally) and lock the phone. If nothing arrives, set up the Web
  Push fallback (README, secrets table).
- **openrouteservice foot profiles.** I have no key, so I could only test BRouter, which works
  (Rathen → Bastei → Schwedenlöcher → Rathen: 3.5 km, 154 m up, 49 min). With a key set as
  `ORS_KEY` the app tries `foot-hiking` first and falls back to BRouter on any error. Test once
  with a key. The openrouteservice docs I read do not list `foot-hiking` by name, only `foot-*`.
- **GPX in mapy.com.** The file is plain GPX 1.1 with a track and waypoints. Open one in
  mapy.com to be sure.
- **Beauty ratings.** Every place starts at 3. Rate them in the app; the ratings sync.

## Which Nadelöhr

There are at least two places called Nadelöhr nearby in OpenStreetMap:

1. **Pfaffenstein** (Saxon Switzerland), `way/340860383`, 50.9016, 14.0800: the narrow stair
   passage up the rock, opened in 1897 (German Wikipedia, "Pfaffenstein"). It is in the app as
   a small thing inside Pfaffenstein.
2. **Near Tharandt / Freital (Weißeritz valley)**, `node/5169623557`, 50.9693, 13.6211, tagged
   as a tourist attraction.

Which one did I visit? If it was the second one, it needs its own place.

## Data

- **Bohemian Switzerland trail warnings.** The best page I found is
  `https://www.npcs.cz/en/bezpecnost` (safety, closed trails in the west of the park). There is no
  separate closures list in English. It is used as the `bohemian-switzerland` warning link.
- **Mushroom rules PDF.** The Sachsenforst PDF in the brief
  (`wehlen-online.de/.../38-25-Gebote-zum-Pilze-sammeln-...pdf`) now returns 404. The rule is
  still in the app; find the current link.
- **NABU media page** for the bird counts answers automated requests with 403. It probably works
  in a browser. The garden bird count dates (7-9 May 2027) come from the brief; the NABU page
  linked is the winter count page. Check the dates on the "Stunde der Gartenvögel" page.
- **"Gras macht Spaß" in Görlitz.** Only in the 2021 zoo magazine; not on the current website.
  Ask at the entrance.
- **Red panda day.** Which zoo? The brief only says 2026 was 27 September. No place is set.
- **Fish harvest and forest festival.** Probably Moritzburg, but not confirmed. No place is set.
- **Feeding animals in Bischofswerda, Zittau, Hoyerswerda.** Not confirmed, so not in the app.
- **Obere Schleuse.** No public transport stop with coordinates; it is a long walk from the
  Kirnitzsch valley buses. Add the right bus stop.
- **Königsbrücker Heide.** The coordinates are an information board on the west side from
  OpenStreetMap. A better entry point would help.
- **Fireflies.** No fixed spot yet. Also the English Wikipedia has no article on _Lamprohiza
  splendidula_, so the card links to "Firefly".
- **Turkish names.** Changed from the brief: _Larix decidua_ is "Avrupa melezi" (karaçam is
  _Pinus nigra_); _Tilia cordata_ is "Küçük yapraklı ıhlamur" (Wikidata); _Sorbus aucuparia_ is
  "Kuş üvezi" (Wikidata); _Platanus × hispanica_ is "Londra çınarı" (Wikidata). Märzenbecher is
  _Leucojum vernum_; "kardelen" is _Galanthus_ (snowdrop). I could not find an established
  Turkish name for _L. vernum_; the app uses "ilkbahar göl soğanı" (göl soğanı is the Turkish
  name of the genus Leucojum). Check with someone who knows.

## Tree features marked "general"

These are standard field marks but are not in the linked English Wikipedia article:

- Horse chestnut: large sticky buds.
- Norway spruce: cones hang and fall whole; dead spruce areas in Saxon Switzerland.
- Silver fir: cones stand upright.
- Scots pine: grows on the bare sandstone tops.
- European larch: soft needles in bunches (short shoots are in the article, the bunches are not).
- Sessile oak winter tip (acorn cups without stalks under the tree) is derived from the stalkless acorns.

The hairy leaf edge of the beech from the brief was not in the article and was left out.

## Alert thresholds

All numbers in `src/lib/config.ts` are starting guesses. After a season of "seen it / didn't see
it" answers, compare them with the alert log (`public/build-data/alerts-log.json`) and adjust.
The toad night rule in particular has no sourced number (NABU only says mild and rainy).

## Calibration

- Cranes: calibration is off. iNaturalist records in the Dresden box include cranes that breed
  nearby, which pushed the spring window to May.
- Most foraging items have too few iNaturalist records with flowering or fruiting annotations
  (under 30), so they keep the hand-written window. That is the intended fallback.

## Design decisions to look at again

- Events that run all year (koala weighing, feeding in Görlitz) get a season factor of 0.25
  instead of 1, otherwise they sit at the top of the list every single day.
- `?today=2027-03-20` at the end of a URL (for example `#/week?today=2027-03-20`) shows the app
  as if it were that day. Handy for checking the year ahead.
