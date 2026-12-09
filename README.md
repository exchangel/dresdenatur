# dresdenatur

I built this for what is probably my last year in Dresden. I want to see as much of the nature
around the city and in Saxon Switzerland as I can, without finding out about the toad migration
or the snowflake meadows a week too late.

It is a small web app I install on my phone. It lists what is in season this week and next week,
ranks it by a few factors I can see and change (season, nature, weather, how popular a place
is), and sends me a short digest every Friday evening plus the odd alert when the weather looks
right for something rare: a sea of clouds, a toad night, the first frost, fireflies, icicles.

I go hiking every Sunday, so on Saturday evening it also sends the three places that look best
for the next day. The same list is behind the "This Sunday" button on the week page, with a
filter for places I have not been to yet. What is in season counts most, then how popular the
place is (Wikipedia page views over the last year), then the weather there. Places that are
closed that day go to the bottom.

The weather page under More shows, day by day, why a sea of clouds (or a toad night, frost,
icicles) is or is not likely: every hour against every threshold.

It does not tell me where to go. It shows the list and the reasons, and I pick.

Live: https://exchangel.github.io/dresdenatur/

## Running it

Node 20 or newer.

```
npm install
npm run dev        # builds data/*.yaml into public/build-data and starts Vite
npm test           # unit tests
npm run e2e        # browser tests against a production build (run npm run build first)
npm run lint
```

The data lives in `data/*.yaml`. `npm run data` checks it against the schema in
`src/lib/schema.ts` and writes `public/build-data/data.json`. A typo in a date or a missing
translation stops the build.

Other scripts, all run by hand or by the scheduled workflows:

```
npm run fetch:trees       # Dresden city trees, natural monuments, valuable trees
npm run fetch:osm         # region outline, checks place coordinates against OpenStreetMap
npm run fetch:paintings   # small copies of the public domain paintings
npm run draw:trees        # redraws the tree icons
npm run fetch:photos      # Commons photos named in the YAML: checks licenses, crops to 4:3
npm run fetch:popularity  # Wikipedia page views per place (the refresh job does this monthly)
npm run job:refresh       # iNaturalist season windows
DRY_RUN=1 FORCE=1 npm run job:digest   # prints the Friday digest instead of sending it
DRY_RUN=1 FORCE=1 npm run job:alerts   # same for tonight's alerts
DRY_RUN=1 FORCE=1 npm run job:sunday   # same for the Sunday picks; SUNDAY_FROM=2027-03-20 for another weekend
```

## Deploying

GitHub Pages, built by `.github/workflows/deploy.yml` on every push to `main`. In the repository
settings, Pages has to use "GitHub Actions" as the source.

The scheduled jobs need these, under Settings → Secrets and variables → Actions:

| Name                 | Kind     | What                                                      |
| -------------------- | -------- | --------------------------------------------------------- |
| `GMAIL_USER`         | secret   | Gmail address that sends the digest                       |
| `GMAIL_APP_PASSWORD` | secret   | Gmail app password (not the account password)             |
| `MAIL_TO`            | secret   | where the digest goes; defaults to `GMAIL_USER`           |
| `VAPID_PRIVATE_KEY`  | secret   | Web Push private key                                      |
| `PUSH_SUBSCRIPTION`  | secret   | the list settings shows after turning notifications on    |
| `VAPID_PUBLIC_KEY`   | variable | Web Push public key; also built into the app              |
| `ORS_KEY`            | variable | openrouteservice key; without it routes come from BRouter |
| `DIGEST_LANG`        | variable | `en`, `de` or `tr`                                        |
| `MIST_API`           | variable | weather API for the jobs; leave unset for the default     |

VAPID keys: `npx web-push generate-vapid-keys`.

Notifications go straight to the installed app, no extra app needed. On the iPhone that means
iOS 16.4 or later and the app opened from the home screen. Once the keys are set and the site is
redeployed: open the app on each device, Settings, "Turn on notifications". The push addresses
sync to the other devices, so on the PC settings shows the whole list; copy it into
`PUSH_SUBSCRIPTION` and run the "Test push" workflow. If a device stops getting notifications
(the job log says "gone"), turn them on again there and copy the list again.

## Weather

Weather comes through the API of my other app, mist (github.com/exchangel/mist-weather). mist
already had a Cloudflare Worker for its push notifications (`mist-push`); I gave it a small
read-only weather API so both apps use one source:

```
phone (dresdenatur)  ─┐                                ┌─> Open-Meteo  (forecast)
GitHub Actions jobs  ─┼─> mist-push.leventb151.workers.dev ─┤
mist itself          ─┘    /api/v1/forecast, /api/v1/alerts └─> Bright Sky (DWD warnings)
                          Cloudflare cache: 30 min / 10 min
```

- `GET /api/v1/forecast?pts=lat,lon;lat,lon&days=…&past=…&hourly=…&daily=…` answers in Open-Meteo's
  own shape, one entry per point, up to 60 points in one call. All places for the Sunday picks
  are one request.
- `GET /api/v1/alerts?lat=&lon=&lang=` gives the DWD warnings, already in the shape the app shows.
- The Worker snaps positions to 0.01° (about 1 km) and builds the query in a fixed order, and
  `mistUrl()` in `src/lib/weather.ts` does the same, so the phone, the jobs and mist hit the same
  cache entry. Forecasts are kept 30 minutes, warnings 10. Open-Meteo is asked once per half hour
  per spot, however many devices ask.
- Browsers may only read it from `exchangel.github.io` (and mist's own address); the jobs send no
  `Origin` header and are always allowed. More than 16 days or more than 60 points is refused.
  The Worker stores nothing about the caller.
- Fallback: `fetchPoints()` and `fetchOfficialAlerts()` in `src/lib/weather.ts` give mist 6 seconds. On
  any error, timeout or odd answer they ask Open-Meteo and Bright Sky directly with the same
  parameters, so nothing breaks when the Worker is down. The service worker keeps the last answer
  for offline use.
- `VITE_MIST_API` (app, at build time) and `MIST_API` (jobs) change the address; an empty value
  turns mist off. The Worker is deployed from the mist repository with `npx wrangler deploy` in
  `worker/`; dresdenatur itself needs no key or secret for it.

The Sunday picks run on Saturday between 18:00 and 22:00 Berlin time, every 20 minutes, and send
once. The server cannot know which places I have been to, because check-ins are only stored
encrypted. So the notification lists the overall top three, and the list it opens on the phone
is filtered to places I have not been to.

The Friday digest is scheduled at 16:00 and 17:00 UTC, because cron on GitHub runs in UTC and
Berlin switches between UTC+1 and UTC+2. Only the run that lands in the 18:00 Berlin hour sends.
The weekly data refresh writes a small commit every week, which also keeps GitHub from disabling
the scheduled workflows (it does that after 60 days without activity in a public repository).

## Sync

Checks and notes stay on the device in IndexedDB. To get them from the PC
to the phone the app writes one encrypted file to a secret GitHub Gist: PBKDF2-SHA256 with
600,000 iterations, AES-GCM, a new IV for every write. The token (a classic token with only the
`gist` scope, or a fine-grained one with "Gists" read and write) and the passphrase are typed in
once per device and never leave it. If I forget the
passphrase, the Gist is useless, so there is also a plain JSON export in settings.

Nothing personal is in this repository.

## Where the data comes from

See `SOURCES.md` for the full list and licenses, and `OPEN_ITEMS.md` for what I could not verify.
Every event, place and tree text either has a source link or is marked `general`.

## License

MIT, see `LICENSE`. Data and pictures keep their own licenses (`SOURCES.md`).
