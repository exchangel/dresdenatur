# Open items

Things I could not verify or decide yet. Each one says what is known and what to do.

## Needs me (tests on my own devices)

- **Notifications on the iPhone.** Turn them on in the installed app, copy the list into
  `PUSH_SUBSCRIPTION`, run "Test push" and lock the phone. Then wait for a real alert or the
  Friday digest and check it also arrives when the app has not been opened for a few days.
- **openrouteservice foot profiles.** I have no key, so I could only test BRouter, which works
  (Rathen → Bastei → Schwedenlöcher → Rathen: 3.5 km, 154 m up, 49 min). With a key set as
  `ORS_KEY` the app tries `foot-hiking` first and falls back to BRouter on any error. Test once
  with a key. The openrouteservice docs I read do not list `foot-hiking` by name, only `foot-*`.
- **GPX in mapy.com.** The file is plain GPX 1.1 with a track and waypoints. Open one in
  mapy.com to be sure.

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

## Photos and "how to tell"

Done for larch and every wild foraging item except rowan and the yew. Still missing: rowan,
the yew, the pick-your-own items (strawberry fields, cherries, apples and pears, mushrooms) and
the animal events; add them the same way
(`look`, `where`, `photos` in the YAML, then `npm run fetch:photos`).

## Tree features marked "general"

These are standard field marks but are not in the linked English Wikipedia article:

- Horse chestnut: large sticky buds.
- Norway spruce: cones hang and fall whole; dead spruce areas in Saxon Switzerland.
- Silver fir: cones stand upright.
- Scots pine: grows on the bare sandstone tops.
- European larch: soft needles in bunches (short shoots are in the article, the bunches are not).
- Sessile oak winter tip (acorn cups without stalks under the tree) is derived from the stalkless acorns.

The hairy leaf edge of the beech from the brief was not in the article and was left out.

## Seasons of places

- The Obere Schleuse boats start at Easter (28 March 2027). The end in October is still a guess.
- Edmundsklamm boats: 1 April to 1 November comes from the Hřensko timetable PDF. Check that
  2027 is the same once it is published.
- Heather bloom in the Königsbrücker Heide rests on a Wikipedia photo caption and a page about
  heather bloom in a nearby heath. Good enough to show, but check the timing on site.
- The sea of fog card is not shown as a row in the week; the evening alert announces it.

## Alert thresholds

All numbers in `src/lib/config.ts` are starting guesses. After a season of "seen it / didn't see
it" answers, compare them with the alert log (`public/build-data/alerts-log.json`) and adjust.
The toad night rule in particular has no sourced number (NABU only says mild and rainy).

## Checked on 9 December 2026, still open

I went through every place for opening times, Sunday transport and closures (national park
closures list, park FAQ of 8 December, VVO line timetables valid from 13 December, RVSOE ferry
timetable). What I could not settle:

- **Amselfall.** Not named on the national park closures list or in the FAQ. The place note says
  "check on site" until I know.
- **Kromlau on a Sunday.** Train to Weißwasser is fine; I found no confirmed Sunday bus on to
  Kromlau. Check the VVO/ZVON timetable before the rhododendron weekend.
- **Weißeritztalbahn in winter.** The winter timetable for Freital-Hainsberg to Rabenau was not
  readable; check it before going to the Rabenauer Grund by train.
- **Elbe boats 2027.** The Sächsische Dampfschiffahrt timetable for 2027 is not out yet, so the
  start of the boat season is last year's.
- **Christmas tree cutting.** The date (third Advent, Ottomühle, cash only) is sourced, the
  hours are not.
- **S3 after 13 December.** Dresden–Tharandt keeps running; Tharandt–Freiberg does not. Watch for
  more short closures.
- **Tree photos.** No good free photo yet for the winter buds of silver fir and larch; those two
  cards show the drawing only.
- **Sunday picks on the phone** do not know which places I have been to, because check-ins are
  encrypted. The notification gives the overall top three; the list it opens is filtered.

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
