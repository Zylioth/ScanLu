# Decisions

Where I had to choose, and why. `system.md` wins on conflicts; anything it left
open is recorded here.

## Architecture

**Two backends behind one interface.** `src/lib/backend.ts` picks a backend from
the environment. Demo mode (`localBackend.ts`) keeps the whole app runnable with
zero setup, which matters for a home project: you can try the ticket animation
tonight and connect Supabase later without touching a component. The Supabase
path (`supabaseBackend.ts`) is a thin adapter over tables and RPCs.

**Demo mode is same-browser only.** `localStorage` plus `BroadcastChannel` syncs
tabs, not devices. This is stated in the README and as a strip under the admin
header, so nobody relies on it at the open house by accident.

**Supabase is live, and the guest path is proven against it.** The project runs
`0001_init.sql` plus `seed.sql`. Checked against the real database: the views the
adapter reads, RLS hiding another guest's orders, an anonymous session,
`place_order` returning `order_id` / `display_number` / `estimated_ready_at`, a
`postgres_changes` INSERT arriving on the guest's own channel, and
`customer_cancel_order` putting the stock back. The admin RPCs
(`set_order_status`, `ring_again`) and image upload were not part of that check,
because they need a host login, and this file has no record of them being run
since. Treat the first host sign-in at a real event as their integration test.

**Each host signs in as themselves.** Hosts used to share one admin password.
Now a host is a Supabase Auth user whose id is in `public.admins`, and they sign
in with their own email and password. The address is remembered on that device
after the first sign in, and no account address is written in the code, so the
admin screen names nobody. Covering a shift means inserting one more row. The
board does not yet record which host moved an order, which is listed under known
gaps in the README. Demo mode still takes the numeric passcode.

**A guest is signed in once, not once per query.** Every guest call goes through
`ensureGuestSession`, so opening the menu no longer fires several anonymous
sign-ins in parallel, each creating a separate user. The guest menu query also
names its columns and leaves out `recipes`: a guest has no use for the recipe
lines, and shipping them told every phone how the drinks are made and what stock
they draw on.

The migration was validated offline before that too: every statement parses
against the real PostgreSQL grammar (`libpg_query`), and the RPC names and
parameter names are byte-identical to the `rpc()` calls in
`supabaseBackend.ts`.

**"Clear today" deletes, because numbers cannot be reused.** Order numbers are
protected by a unique index on the event, the day and the number, so zeroing the
counter while the rows survive would make the next insert collide. `clear_today`
therefore restores the stock, deletes the day's orders and drops that day's
counter row in one security definer function, admin only. Other days are left
alone, which is why the button says today. It needs
`supabase/migrations/0002_admin_clear_today.sql`; without it the adapter reports
a missing migration rather than a generic network error.

**The sheet held focus with a ref, not a dependency.** `Sheet` re-ran its setup
effect whenever `onClose` changed identity, and its cleanup restores focus to
whatever was focused before the sheet opened. Every parent passes an inline
arrow, so every keystroke in the drink editor ran the cleanup and took focus
away, which made the form type one character per click. The callback now lives
in a ref and the effect depends on `open` alone.

**Modifier options are saved one row at a time.** Saving a whole group would mean
delete and re-insert its options, which gives every option a new id. A guest with
the item sheet already open would then send ids the server no longer knows, and
`place_order` quietly drops unknown ones, so their "oat milk" would vanish from
the order. Each option is upserted on its own instead.

**The admin does not show a price upcharge, but it preserves one.** Oat milk
carries `price_delta = 1` from the seed. The editor has no price field, so the
value is carried through on save rather than written as zero; otherwise renaming
an option would silently drop its charge.

**Stock changes are logged, not just written.** Editing an ingredient's stock
level writes an `adjustment` movement for the difference, and "Fill" writes a
`restock` movement up to the full level. Otherwise the movement table would say
stock appeared from nowhere, and stock levels are the one number a host has to be
able to trust after a busy night. Deleting an ingredient relies on the foreign
keys: recipe lines cascade away, and options that used it are set to null.

**The numbers screen reads orders, it does not query a summary table.** Every
figure on `/admin/stats` is computed in the browser from `listOrders()`, which the
admin board already loads. No counters, no rollup table, nothing that can drift
from the orders themselves, and no backend or SQL change. It only counts real
orders, never estimates, and money is hidden entirely in free mode rather than
showing a meaningless zero.

**Insights can be read for any day.** A row of days sits above the figures. It is
built from the days that have orders, plus today, plus whatever day is selected,
so the day on screen can never drop out of the row. Dates are keyed in the Brunei
calendar day (the same key order numbers use), and labels are anchored at noon UTC
so a day cannot slip across midnight. Clearing today removes that day's orders, so
its numbers go with it.

**The host can take an order by hand.** `/admin/new-order` exists for walk-ins and
anyone whose phone will not cooperate. It calls the same `placeOrder` as a guest
(source `admin`), so stock reservation and display numbers behave identically
rather than a second way of writing orders. It passes `override`, which skips the
per-person and per-hour limits, because the host is standing in front of the
guest and those guards are noise there. Stock is still enforced. It is drawn as two panels
(the menu and the docket being built) so the host sees the order grow as they tap.

**Ingredients can be counted in packs.** Stock is still stored in the base unit
(g, ml, pcs) because recipes do their maths in those. `pack_size` and `pack_name`
(migration `0003`, both nullable) let the screen speak in bags and boxes: a 250 g
bag of beans, a one litre carton of milk. An ingredient with no pack size behaves
exactly as before, and the app still works if `0003` was never run.

**Menu photos live in Storage, and the URL is derived, never stored.** The screen
crops, zooms and encodes once, then hands the finished WebP blob to the backend,
so what the host framed is what guests get. It is stored at a stable
`<itemId>/hero.webp` and overwritten on replace, because the old timestamped name
left the previous photo in the bucket on every change. `image_url` is not written
to the table at all: it is built from `image_path` plus `image_updated_at` as a
cache buster when reading. Removing a photo, or deleting the drink, deletes the
file too. Demo mode keeps a small data URL in localStorage, which is what that
mode is for.

The admin menu reads `listAllMenuItems()`, which does not filter on `is_active`.
The guest query does, so using it in the editor meant switching a drink off
removed it from the only screen that could switch it back on.

**The dark theme only swaps surfaces, never paper or ink.** The `brand-*`,
`cream-*` and `cocoa-*` tokens are the absolute colours of the ticket paper, the
text on a button and the ink bars, so they are the same in both themes. Remapping
them once turned primary buttons near-black on a dark background and the modal
backdrop into a white veil. Only canvas, panel, panel-2, ink, ink-muted and
hairline flip, plus the text-safe status inks and danger. Because the primary
button is ink, it is black on near-black in dark mode, so `Button` carries a faint
ring (`ring-1 ring-ink/25`) to stay visible. The contrast script asserts these pairs.

**The legacy colour names stayed through the restyle.** The docket look replaced
the emerald and gold palette with ink, white and one orange, but the token names
`brand-*`, `gold-*`, `cream-*` and `cocoa-*` were kept so no component had to be
renamed. They are read by role, and `tokens.css` lists the roles: `brand-700/800/900`
is the ink, `brand-500` and `gold-500` the signal orange, `cream-50` white,
`cocoa-900` ink. New code should prefer the semantic names (canvas, panel, ink,
hairline).

**Schibsted Grotesk and DM Mono replaced Fraunces, Instrument Sans and IBM Plex
Mono.** A docket is set in a grotesque with a mono for numbers, not a warm serif.
Schibsted Grotesk carries headings (weight 800, tight tracking) and body, so there
is one family to load, and DM Mono sets order numbers, prices and timers so they
line up down the board. Both are self hosted through Fontsource, so no network at
runtime.

**One realtime channel is shared by every query hook.** `realtime-js` returns the
existing channel when the topic matches, so the second `useQuery` to subscribe was
thrown by `.on()` ("cannot add postgres_changes callbacks after subscribe()") and
the admin board silently lost its live updates. The adapter now opens one channel,
fans events out to a listener set, and closes it a second after the last listener
leaves so StrictMode's double mount does not tear it down. Each channel also gets
a numbered topic, so a channel that is still being removed is never handed back.

**The SQL test file avoids psql meta-commands** (`\set`, `\echo`) so it runs in
the Supabase SQL editor as well as psql. Use
`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_limits.sql`.

**Business rules are duplicated on purpose.** The demo backend and the Postgres
functions each enforce the same limits. Sharing one implementation would have
meant either a fake SQL layer in the browser or no local demo. The React layer
never enforces; it displays and maps error codes.

**Rolling 60 minute window** for `max_cups_per_hour`, not clock hours
(`system.md` allowed either but asked for it to be documented).

**The per-person allowance restarts each day.** `max_cups_per_person` counts only
the cups a guest ordered today (Brunei calendar day, `orders.order_day`), in both
`place_order` and `get_public_status`, and in the demo backend. It used to count
every order for the whole event, so on a two day open house a guest who used their
four drinks on day one was told "maximum reached" on day two. The counting is on
the server; no cache is involved. A "person" is still one browser (an anonymous
sign-in kept in that browser), so clearing site data gives a fresh allowance.
Needs `0004_per_person_limit_daily.sql`; without it the old whole-event count
stays.

**Order numbers reset per event per day** in `Asia/Brunei`, format `A-001`, letter
rolling every 999.

**ETA is a heuristic:** cups ahead in the queue multiplied by the slowest prep
time in the order, plus the order's own prep. Honest and cheap; it is displayed
as "about N min", never as a promise.

## Product

**Hosting is GitHub Pages, not Cloudflare Pages.** `system.md` suggested
Cloudflare, but this app is a static bundle with Supabase behind it, so any
static host works and Pages keeps code and hosting in one place. Two things had
to change for a subdirectory deploy: `BrowserRouter` takes its `basename` from
Vite's `BASE_URL` (without it, `/ScanLu/menu` matched no route), and the QR
targets the site root instead of `/ScanLu/menu`, because Pages answers every
deep link with `404.html` and a scanned code should land on a 200. The
`404.html` copy keeps deep links working on refresh.

**The app is called ScanLu; the event is data.** `APP_NAME` in `src/lib/brand.ts`
is the product (browser title, manifest, admin sign-in). The name on the guest
header, the ticket and the printed QR card comes from `events.event_name`, which
seeds as "ScanLu" but can be renamed per occasion without a code change.

**Paused orders get a card, not a banner.** A thin strip at the top is easy to
miss for someone who scans while the host is catching up, so the guest menu now
leads with a full card (with its own line illustration): what happened, the
host's own message, and a line saying they can still browse. A slim bottom bar repeats the state while
they scroll, and it sits in the slot the cart bar would use, so it never covers
a control. Item cards stop rendering their add button and get a dashed border.
They are deliberately **not** dimmed: `opacity` on the card dropped body text to
about 4.2:1, under AA, so the state is carried by the missing button and the
border instead of by muting the text.

**`auto_accept` is seeded `false`.** `system.md` says the column defaults to
true. The column still defaults to true in SQL, but the seeded demo event starts
with it off so the board shows the whole lifecycle (New, Making, Ready) instead
of an always-empty New column. Flip it in Admin settings for the real event.

**No swipe gestures on order cards.** `design.md` listed swipe-to-advance as a
bonus and required buttons. Only buttons are built, with undo. Fewer ways to
mis-fire on a wet iPad.

**"Ring again" is a bell icon button next to Collected** rather than a text
button, so the primary action keeps the full width.

**Photo upload crops to a centre 4:3 with a zoom slider**, not free panning.
Acceptance was "three taps from the iPad"; drag-to-position would have added a
gesture layer for a rare fix. The original file is kept in memory, so moving the
slider re-crops from the source instead of re-compressing.

**The guest menu list is for choosing, the sheet is for reading.** Cards show the
name, a one line summary and the price, with a small picture. The full description
lives in the sheet that opens on tap, where there is room. A status chip row only
renders when a drink is sold out, low or capped, so a card never carries empty
space. Above 768 px the menu becomes two columns and the page widens, so an iPad
shows the whole menu instead of five drinks; below that it is one stack, because
two narrow cards read worse than one. The tagline hides below 400 px so the sticky
header stays a small share of a small phone.

**No payments, on purpose.** ScanLu is a personal tool, not a shop. The host is
the barista at their own open house (Hari Raya especially), and the point is that
guests order from their phone instead of crowding into a small kitchen. A cousin
or neighbour who wants a drink gets the QR or the link and orders the same way.
Nobody pays, so there is no payment step, no payment gateway and no cash
reconciliation. `system.md` lists payment marking under Phase 2, and it stays out
because the use case does not need it, not because it is late. The payment chip
and the method on the manual order screen are leftovers from that earlier scope:
they show whatever the order carries and nothing depends on them. Money figures
on the Insights screen are hidden in free mode for the same reason.

**It is open source so people can fork it into their own.** The MIT licence is
deliberate: someone who wants a version for their own event, shop or stall is
welcome to take it. That is why the event name, menu, prices and limits are data
rather than code, why the colours live in `tokens.css`, and why the demo backend
runs with no account. A fork that does want payments would add them on top; this
repo will not.

## Visual

Reading this as: a home hospitality ordering tool for guests on phones and a host
on an iPad. The look is the **docket**: the paper slip a kitchen prints for each
order. It replaced the first design (emerald, gold, cream, Fraunces, a ketupat
lattice) in the restyle of the guest side, then the host side.

One-line reasons for the main decisions:

- **One ink, white paper, a grey counter and one signal orange**: a docket is
  printed in a single ink, so the palette is too. The orange is rationed to the
  one action a screen exists for (Place order, Add to order) and to the ready
  state; everything else is ink.
- **The ticket a guest holds is the slip the host sees on the board**: the same
  object on both sides, which is why host order cards are drawn as dockets too.
- **Squared edges, a torn zigzag along the bottom, prices on a dotted leader**:
  the paper cues that make it read as a slip. Radii are 4, 6 and 10 px, so
  nothing looks like a soft app card.
- **Schibsted Grotesk for text, DM Mono for numbers**: tabular figures keep order
  numbers, prices and timers aligned when the host glances down the board.
- **Line illustrations for empty and paused states only** (`Illustrations.tsx`):
  empty cart, empty menu, paused card and quiet board columns. They fill space
  that would otherwise read as broken, and they are not decoration elsewhere.
- **The host screens sit under a top bar shell** (`AdminShell`), so the board
  keeps the full width of the iPad.
- **Shadows in three steps only**: elevation means "this is interactive or it is
  the ticket", not decoration.
- **Motion is rationed**: quick 120 to 220 ms transitions everywhere, and the
  entire animation budget goes to the ready tear. Nothing else bounces.
  `prefers-reduced-motion` cuts all of it to near zero.

**The printed QR card has four styles** (`QrCardStyle` in `qrCard.ts`): Docket
(white, ink frame, orange band), Ink (inverted), Signal (orange paper) and Plain
(white, QR only, bigger). Plain drops the band and frame and prints a larger
QR. The QR itself is always ink on white whatever the card
looks like, because scanners read contrast, not taste. A6, A5 and A4 sizes are
drawn from the same code, as is the PNG download.
- **Chimes are synthesised with WebAudio**, not shipped as mp3. No binary asset
  to keep in sync, about 2 KB of code, and the guest chime (warm bell) is
  audibly different from the admin chime (short two-tone).

## Deliberate omissions

These are Phase 2 and 3 items from `system.md`, out of the version agreed for
this build:

- CSV export and any history beyond reading one day's Insights at a time.
  (Manual order entry, the ingredients screen and the settings form were on this
  list and have since been built.)
- Low-stock chips on the board. The ingredients screen exists now, so this is
  unblocked, but it has not been done.
- Web Push for locked phones. The ticket tells the guest to keep the page open.
- Cloudflare Turnstile on anonymous sign-in. The Supabase path signs in
  anonymously without a captcha; do not expose it publicly until that is wired.
- PNG icons for every size in the manifest are generated by
  `scripts/make-icons.mjs` from geometry, because the wordmark and logo are still
  placeholders. They take their colours from the docket palette, so rerun the
  script after changing the orange. Replace the script's mark, or drop in real
  files, when the open house has a name.
- `supabase/tests/rls_and_limits.sql` asserts what can be asserted from a single
  session; true concurrency behaviour relies on the advisory lock and the row
  locks in `place_order`, and should be hammered with a script before the event.
