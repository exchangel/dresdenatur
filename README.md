![dresdenatur](docs/cover.png)

# dresdenatur

I made this to make it easier to explore the nature around Dresden and keep track of it. It
shows what is in season this week, from toads and blossoms to berries and fog.

**[Open the app](https://exchangel.github.io/dresdenatur/)** · works on a phone, a tablet and a
computer, and offline

## What it does

- **Week**: what is on now, best first. Every score can be opened to see what it is made of.
- **Map**: places, small sights, hiking routes with GPX, and a fog that clears where I have been.
- **Places and trees**: when to go, and how to tell trees apart by leaf, bud and bark.
- **Sunday**: ideas for the next hike.
- **Notifications**: a Friday digest, and a message when a sea of fog, frost or fireflies are likely.
- **Yearbook**: everything I checked in a year, with my own photos, ready to print.

English, German and Turkish.

## Run it

Node 20 or newer.

```
npm install
npm run dev
npm test
npm run e2e     # browser tests, after npm run build
```

Every push to `main` goes to GitHub Pages.

## Where things are

| Folder     | What is in it                                                     |
| ---------- | ----------------------------------------------------------------- |
| `data/`    | events, places, trees and foraging as YAML, checked when building |
| `src/`     | the app. `theme.css` is the look I use in all my projects         |
| `jobs/`    | the scheduled digest, alerts and data updates                     |
| `scripts/` | downloads and drawings, run by hand                               |

Weather comes from [mist](https://github.com/exchangel/mist-weather), or straight from Open-Meteo
if mist does not answer. To try a job without sending anything:

```
DRY_RUN=1 FORCE=1 npm run job:digest
```

## Privacy

Checks, notes and photos stay on the device. Sync is optional: it puts checks and notes, encrypted
with a passphrase, into a secret GitHub Gist.

## License

MIT, see `LICENSE`. Data and pictures keep their own licenses, listed in `SOURCES.md`. What I still
have to check is in `OPEN_ITEMS.md`.
