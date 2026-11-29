# dresdenatur

I built this for what is probably my last year in Dresden. I want to see as much of the nature
around the city and in Saxon Switzerland as I can, without finding out about the toad migration
or the snowflake meadows a week too late.

It is a small web app I install on my phone. It lists what is in season this week and next week,
ranks it by a few factors I can see and change (season, nature, weather, my own rating), and
sends me a short digest every Friday evening plus the odd alert when the weather looks right for
something rare: a sea of clouds, a toad night, the first frost, fireflies.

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
npm run job:refresh       # iNaturalist season windows
DRY_RUN=1 FORCE=1 npm run job:digest   # prints the Friday digest instead of sending it
DRY_RUN=1 FORCE=1 npm run job:alerts   # same for tonight's alerts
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

VAPID keys: `npx web-push generate-vapid-keys`.

Notifications go straight to the installed app, no extra app needed. On the iPhone that means
iOS 16.4 or later and the app opened from the home screen. Once the keys are set and the site is
redeployed: open the app on each device, Settings, "Turn on notifications". The push addresses
sync to the other devices, so on the PC settings shows the whole list; copy it into
`PUSH_SUBSCRIPTION` and run the "Test push" workflow. If a device stops getting notifications
(the job log says "gone"), turn them on again there and copy the list again.

The Friday digest is scheduled at 16:00 and 17:00 UTC, because cron on GitHub runs in UTC and
Berlin switches between UTC+1 and UTC+2. Only the run that lands in the 18:00 Berlin hour sends.
The weekly data refresh writes a small commit every week, which also keeps GitHub from disabling
the scheduled workflows (it does that after 60 days without activity in a public repository).

## Sync

Checks, notes and ratings stay on the device in IndexedDB. To get them from the PC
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
