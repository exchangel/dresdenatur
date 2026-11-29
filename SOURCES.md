# Sources and licenses

## Map

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
  The attribution is shown on the map at all times.
- Map tiles, styles and fonts: [OpenFreeMap](https://openfreemap.org/) (styles `liberty` and `dark`;
  the dark one is recoloured in the app to the green theme).
- Relief and contour lines: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS Open
  Data (Mapzen, terrarium encoding), contours drawn in the browser by
  [maplibre-contour](https://github.com/onthegomap/maplibre-contour) (BSD-3-Clause).
- Marked hiking routes: [Waymarked Trails](https://hiking.waymarkedtrails.org/) overlay, CC BY-SA, from
  OpenStreetMap route relations.
- Place and stop coordinates were looked up once with the Overpass API and Nominatim and are
  stored with their OSM ids in `data/places.yaml`. `npm run fetch:osm` checks them again.
- Region outline for "% of Saxon Switzerland seen": the union of OSM relations
  [1595534](https://www.openstreetmap.org/relation/1595534) (Nationalpark Sächsische Schweiz)
  and [15775245](https://www.openstreetmap.org/relation/15775245) (Landschaftsschutzgebiet
  Sächsische Schweiz), simplified. German side only, about 380 km².

## Dresden open data (Landeshauptstadt Dresden, Datenlizenz Deutschland – Namensnennung 2.0)

| Dataset                                                     | Service                                                                                                               |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Stadtbäume (city trees, about 124,400)                      | `https://kommisdd.dresden.de/net3/public/ogc.ashx?NodeId=1633&Service=WFS&Request=GetCapabilities`, layer `cls:L1261` |
| Naturdenkmale (natural monuments, 138)                      | `https://kommisdd.dresden.de/net3/public/ogc.ashx?NodeId=51&Service=WFS&Request=GetCapabilities`, layer `cls:L34`     |
| Besonders wertvolle Gehölze (especially valuable trees, 92) | `https://kommisdd.dresden.de/net3/public/ogc.ashx?NodeId=1058&Service=WFS&Request=GetCapabilities`, layer `cls:L807`  |

Found through the GovData catalogue (`govdata.de`, search "Naturdenkmale Dresden").
The city tree layer has `art_botanisch`, `art_deutsch`, `jalter` (age in years) and
`baumhoehe_akt` (height), not the `gattung`/`pflanzjahr` fields I expected, so the app keeps
species, age and height. The service ignores `startIndex`, so `fetch-trees.ts` asks for
everything in one request.

## Weather

[Open-Meteo](https://open-meteo.com/), CC BY 4.0. Daily forecasts for the ranking, hourly
forecasts (including the 925 hPa temperature) for the alert models.

## Species

- [iNaturalist](https://www.inaturalist.org/) API v1: weekly histograms are counted to calibrate
  season windows. For "where it was recorded" the weekly job also counts records per square of
  about 1 km (`public/build-data/inat-spots.json`). Only the count, the square and the latest date
  are kept, never observers or exact points, and records with hidden coordinates are skipped.
- Taxon ids were checked against the iNaturalist API, names and English Wikipedia links against
  [Wikidata](https://www.wikidata.org/) (CC0).
- Tree identification features were checked against the English Wikipedia article linked on
  each card. The texts are my own words.

## Routing

- [openrouteservice](https://openrouteservice.org/) `foot-hiking` when a key is set.
- [BRouter](https://brouter.de/) (`hiking-mountain` profile) otherwise, and as fallback.
- Hiking time by the DIN 33466 rule (4 km/h, 300 m/h up, 500 m/h down).

## Paintings (Wikimedia Commons, license checked per file by `fetch-paintings.ts`)

| File                                                                                                                                                                                                                                                         | Painter                           | License       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- | ------------- |
| [Caspar David Friedrich - Wanderer above the Sea of Fog.jpeg](https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Wanderer_above_the_Sea_of_Fog.jpeg)                                                                                           | Caspar David Friedrich, c. 1817   | Public domain |
| [Caspar David Friedrich - Felsentor im Uttewalder Grund.jpg](https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Felsentor_im_Uttewalder_Grund.jpg)                                                                                             | Caspar David Friedrich, 1801      | Public domain |
| [Caspar David Friedrich - Ausblick ins Elbtal (1807).jpg](<https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Ausblick_ins_Elbtal_(1807).jpg>)                                                                                                 | Caspar David Friedrich, 1807      | Public domain |
| [Johan Christian Claussen Dahl - Schlucht in der Sächsischen Schweiz (Neue Pinakothek, München).jpg](<https://commons.wikimedia.org/wiki/File:Johan_Christian_Claussen_Dahl_-_Schlucht_in_der_S%C3%A4chsischen_Schweiz_(Neue_Pinakothek,_M%C3%BCnchen).jpg>) | Johan Christian Dahl, 1820        | Public domain |
| [Hammer CG (C01)Amselfall.jpg](<https://commons.wikimedia.org/wiki/File:Hammer_CG_(C01)Amselfall.jpg>)                                                                                                                                                       | Christian Gottlob Hammer, c. 1820 | Public domain |

The places in the Wanderer painting come from the English and German Wikipedia articles on the
painting: the Kaiserkrone rocks, the Gamrig, the Zirkelstein and the Rosenberg (Růžovský vrch)
or Kaltenberg (Studenec).

## Photos

Small copies of Wikimedia Commons photos on the event and foraging cards, downloaded by
`npm run fetch:photos`, which only accepts public domain, CC0, CC BY and CC BY-SA. The author,
license and a link to the file page are shown under every photo and kept in
`public/build-data/photo-credits.json`.

## Texts

Place, tree and event texts are written by me from the pages linked in `data/*.yaml`
(mostly German and English Wikipedia, official tourism and national park pages). Nothing is
copied from Wikipedia.

## Fonts

Roboto Slab and Lato, both SIL Open Font License, bundled through Fontsource.

## Code

MIT.
