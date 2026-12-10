# ScanLu

A small QR drink-ordering system for a home espresso bar. Guests scan a code,
order from their phone, and get a ticket that rings when the drink is ready. The
host runs the queue from an iPad.

Live: **https://zylioth.github.io/ScanLu**

<p align="center">
  <img src="docs/guest-menu.png" width="300" alt="The guest menu on a phone" />
  <img src="docs/order-sheet.png" width="300" alt="Choosing sugar, milk and an extra shot" />
</p>

---

## The short version

Three screens matter.

- Guests open `/menu`, pick a drink, choose sugar, ice, milk or an extra shot, and
  place the order with their name. No app, no account, no sign up.
- They get a ticket with a big number. When the drink is ready the phone rings
  and the ticket tears in half.
- The host works three columns on `/admin`: New, Making, Ready. One tap moves an
  order along, and every guest phone updates on its own.

The event name, menu, prices and limits are all data. Set them on the admin side
and the same install serves a different party.

## The look

Everything is drawn as a docket, the paper slip a kitchen prints for each order.
One ink, white paper, a grey counter and a single signal orange. Numbers are set in
DM Mono, the rest in Schibsted Grotesk. Edges are squared, the bottom of every
slip has a torn zigzag, and prices run to the name on a dotted leader. The ticket
a guest holds is the same slip the host sees on the board.

The colours and radii live in `src/styles/tokens.css`. Change the orange there
and the whole app, the PWA icons' source colours and the printed QR card follow
once you rerun `scripts/make-icons.mjs`.

![The host board](docs/host-board.png)

![Insights for one day](docs/insights.png)

## What's inside

**Guests**

- Menu with categories, bilingual names, sold out and "only 4 left" states, and a
  live wait estimate.
- Option sheet with price deltas. The quantity stepper stops at the limit.
- Cart, ticket, and plain wording for every limit that stops them.
- Ready state: chime, vibration, blinking title, ticket tear, slide to confirm,
  and a screen wake lock so the ticket stays lit while they wait.
- English and Bahasa Melayu, remembered per device.

**Host**

- Live board with age timers that go amber then red, payment chips, notes, and a
  10 second undo after every move.
- Manual order, for walk-ins or anyone whose phone will not cooperate.
- Insights for any day: orders, drinks, money taken, top drinks, and drinks per
  hour.
- Menu editor with photo upload straight from the iPad camera.
- Options, ingredients with stock, and optional packs, so a bag of beans can be
  counted as 150 g, 250 g or 500 g.
- QR page that prints an A6, A5 or A4 card, or downloads a PNG.
- Pause orders from anywhere, light and dark themes, sound you can mute.

## Try it in 30 seconds

```bash
npm install
npm run dev
```

Open http://localhost:5173/menu in a phone sized window, and
http://localhost:5173/admin in a second tab. The host passcode is **1234**.

This is demo mode. No database, no account: everything lives in `localStorage`
and two tabs sync through `BroadcastChannel`, which is enough to watch an order
travel from phone to board and back. The seed is a small home bar of eleven
drinks, with a few orders already on the board.

What demo mode cannot do, plainly: data never leaves that browser, so two devices
do not share orders. Photographs are stored as compressed data URLs. Clearing
site data resets everything to the seed.

## Running it for real

Real use means a Supabase project, because the phones and the iPad have to share
one database. One project serves one event at a time.

1. In the Supabase SQL editor, run `supabase/migrations/0001_init.sql`, then
   `supabase/seed.sql`.
2. Run `supabase/migrations/0002_admin_clear_today.sql` for the Clear today
   button, `0003_ingredient_packs.sql` for counting stock in bags and boxes, and
   `0004_per_person_limit_daily.sql` so each guest's drink allowance restarts every
   day. Without 0004 the allowance counts the whole event, so a guest who used it
   on day one cannot order on day two. Everything else works without them.
3. Turn on **Anonymous sign-ins** under Authentication, Sign In / Providers.
   Guests cannot order without it.
4. Create your own account under Authentication, Users, then add it as a host:

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com'
   on conflict (user_id) do nothing;
   ```

   Anyone in that table can sign in. Add a second host the same way, which is how
   you cover shifts.
5. Put the project URL and the publishable key in `.env.local`:

   ```
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_...
   ```

With those two values present the app talks to Supabase. Without them it quietly
falls back to the browser demo, and nothing else changes.

Host sign in is an email and a password, typed on the device. There is no account
address in the code, so the admin screen names nobody, and the address is
remembered on that device after the first sign in.

## Deploying

`.github/workflows/deploy.yml` builds and publishes on every push to `main`.

- `npm run build:pages` builds with `--base=/ScanLu/`, because Pages serves a
  subpath, then copies `index.html` to `404.html`, because Pages has no rewrite
  rules and a deep link needs the app shell back.
- First deploy only: if the run fails on `configure-pages`, set Settings, Pages,
  Source to **GitHub Actions** and re-run the job.
- The Supabase values live in the workflow. They are public on purpose: they are
  baked into the JavaScript every guest downloads anyway.

To check the subpath build exactly as Pages serves it:

```bash
npm run build:pages
node scripts/serve-pages.mjs 4174
```

## How it is built

React 19, Vite, TypeScript, Tailwind v4, React Router, zustand, i18next, wrapped
in a PWA service worker so the guest menu opens instantly on a weak signal.

One `Backend` interface has two implementations: `src/lib/localBackend.ts` for the
browser demo, and `src/lib/supabaseBackend.ts` for production. The React layer
never learns which one it is talking to, which is why the whole app runs with no
accounts at all.

Business rules exist twice on purpose: in TypeScript for the demo, and in Postgres
functions for production. Placing an order, reserving stock, enforcing per person
limits and handing out display numbers all happen inside `place_order`, in one
transaction behind an advisory lock. Two phones pressing Pay in the same instant
cannot oversell the last cup.

```
src/
├─ pages/        guest screens, and admin/* for the host
├─ components/   ticket, board cards, sheets, ui primitives
├─ lib/          backend switch, both backends, audio, image, i18n, errors
├─ locales/      en.json, ms.json
└─ styles/       design tokens and the ticket animations
supabase/        migrations, seed, RLS tests
scripts/         browser checks, screenshots, icons
docs/            the images in this file
```

## Security notes

- The key in this repo is Supabase's **publishable** key. It is the same key every
  guest phone downloads, and on its own it opens nothing.
- Row Level Security decides what can be read. A guest sees their own orders and
  the menu, nothing else. Admins, events, stock and inventory movements come back
  empty.
- Orders are written only through `security definer` functions that check the
  caller. No client has INSERT, UPDATE or DELETE on orders, so a stray API call
  cannot change a status or a line item.
- The `service_role` key must never appear in a `VITE_*` variable or in this repo.
- Host screens are protected in the database, not by hiding pages in the bundle.
- While orders are open, anyone holding the link can place one. Use Pause between
  events.

## Checks

Need a dev server running, apart from the two that do not.

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | oxlint |
| `npm run build` | Typecheck, then a production build |
| `node scripts/smoke.mjs` | Real Chrome walk through the guest and host flows |
| `node scripts/features.mjs` | Regressions: options surviving a refetch, a manual order reaching the board, Insights for another day, sign out |
| `node scripts/realtime.mjs` | Two tabs, one browser, no reload: orders and status changes sync |
| `node scripts/checks.mjs` | Dark theme, Malay, a 320 px phone, keyboard focus, print sizes |
| `node scripts/a11y-check.mjs` | Contrast for every colour pair the UI renders |
| `node scripts/readme-shots.mjs` | Regenerates the four images above |

The scripts look for Chrome. On a machine without it, point `PW_EXECUTABLE` at any
Chromium binary and they will use that instead.

Images from those runs land in `screenshots/`, which git ignores because they are
rewritten on every run. The four in this README live in `docs/` and are only
replaced when someone runs the last script on purpose.

`supabase/tests/rls_and_limits.sql` runs against a real database and checks that a
guest cannot read another guest's order or escape the limits.

## Known gaps

No payments, no history export, no web push, and no per-admin attribution on the
board. `DECISIONS.md` records what was chosen and why.

## License

MIT, see [`LICENSE`](LICENSE). Take it, change it, run your own open house with
it, sell it if you want.

The licence asks one thing: keep the copyright notice with copies of the code.
Beyond that, if you build on this, a link back to this repo is appreciated but
not required.

It is built on React, Vite, Tailwind CSS, Supabase and lucide icons, all under
their own licences. The typefaces are Schibsted Grotesk and DM Mono, served
through Fontsource under the SIL Open Font License.

