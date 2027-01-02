# Kacto site

Run `yarn install --frozen-lockfile` and `yarn start:all` at the repository root for the
[app](http://localhost:4000) and [site](http://localhost:4001) together. If the app is already
running, `yarn site:up` starts just the site. Vite proxies `/api` to port 4444.
Use the normal dev server to try both forms against the local API. Set
`VITE_API_PROXY_TARGET` when the local API runs on a different port.
Both forms submit to `POST /api/public/site-leads`. The API stores the name,
email, international phone number, CTA source and campaign parameters in
`site_lead` with a creation timestamp and a unique email address.

## Cloudflare Pages

The [release guide](../../DEPLOY.md#site-público-no-cloudflare-pages) describes the manual
release to the `kacto-site` project. The site has its own Wrangler configuration. To test the
static output with Pages rules, run `yarn build:site` at the root and `wrangler pages dev`
inside `apps/site`. Verify the homepage, `/version.json` and a missing URL (404).
For local form submissions use the Vite server, which includes the API proxy.

### Review before the API is ready

Use `yarn workspace @kacto/site build --mode review` for a standalone Pages preview.
Both waitlist forms remain visible with data entry and submission disabled. Deploy this
build only to a preview branch. The standard release builds the site again with the forms
enabled and checks the API's CORS policy before publishing.

## Deployment

Apply the API migrations and deploy the API before serving the new site.
Run `yarn build:site` from the root and serve `apps/site/dist` at the root of the public domain.
Keep the existing dashboard and its deployment separate.

- On the same origin, proxy `POST /api/public/site-leads` to the API, before any HTML fallback.
- For a separate API domain, set `VITE_API_URL` **including** `/api` at build time and add the
  site's exact origin to the API's `ALLOWED_ORIGIN`. No browser credentials are sent.

The form collects name, email, WhatsApp, CTA source and optional UTM fields. The first submission
for each normalized email wins. A new or repeated submission returns the same success response.
Verify with a test address and check the row in `site_lead`. No account or CRM contact is created.

## Media

The film at `#plataforma` shows the difference between per-seat pricing and
Kacto’s dedicated environment. The 49-second edits combine the opening footage,
fictional dashboard data, animated graphics, original narration and an instrumental
score. Each language has a `platform.mp4` and `platform.vtt` in its tour directory.
The films share a WebP cover and use the same on-demand player as the tours.
Opening the contact dialog or leaving the viewport pauses playback.

The eleven product tours use recordings of the dashboard with fictional customer data
and animated interaction details. Each locale in `src/assets/tours/` has a narrated MP4
with a quiet instrumental backing track and a WebP cover image per topic. The topics are
`inbox`, `people`, `deals`, `account`, `channels`, `knowledge`, `agents`, `email`, `marketplace`, `imports` and `webhooks`.
The last five are use cases. Agent approvals and campaign data are simulated. The webhook
tour connects a sample quote form to an isolated pipeline with fictional customer data.
The server holds the token. The public waitlist still uses its own endpoint. Keep the
running times in `src/films.ts` in sync when replacing a recording.

Use `?lang=pt`, `?lang=en` or `?lang=es` to select the copy, covers and narration.
At `#produto`, select a module name to see its cover or use the
play button on its thumbnail to start the tour. Changing language keeps the
selected topic and starts the localized recording from its beginning if playing.
The motion in the opening film pauses while a tour plays.

At `#comparativo`, visitors can mark Marina's sample deal as won and replay
the example. This only changes local state. Neither action posts a lead or
updates a CRM record.

The mobile navigation, `#dia` and the contact form use the app’s sky and landscape
art. At `#dia`, switching between sales and support preserves the time of day.
The motion and controls belong to the site. At `#rotina`, scrolling advances
the examples. Short viewports and reduced motion use a native horizontal strip.
The examples use local state and never send messages or modify account settings.

### Opening film

The desktop (1600 × 900) and portrait (720 × 1280) videos use H.264 with
the MP4 index at the beginning for streaming. The posters match their first frames.
Keep the picture media query in `index.html` in sync with the ratio in
`Hero.tsx` so the browser downloads only the matching poster. Playback waits
until the opening is visible. Reduced motion keeps the poster, and data saver
starts paused with the option to play. The first and last shots come from
consecutive parts of the same take so the loop resumes in motion.

The exterior shot comes from [Exterior design of an office building](https://www.pexels.com/video/exterior-design-of-an-office-building-6775059/)
under the [Pexels license](https://www.pexels.com/license/).
The other shots use the [Mixkit Stock Video Free License](https://mixkit.co/license/).

- [Sunlight crossing the branches of trees](https://mixkit.co/free-stock-video/sunlight-crossing-the-branches-of-trees-1709/)
- [Woman working in an office](https://mixkit.co/free-stock-video/woman-working-in-an-office-flips-smiling-4876/)
- [Business people at work meeting](https://mixkit.co/free-stock-video/business-people-at-work-meeting-4809/)
- [Two coworkers talking and laughing](https://mixkit.co/free-stock-video/two-coworkers-talking-and-laughing-4872/)
- [Office workers hands typing on their devices](https://mixkit.co/free-stock-video/office-workers-hands-typing-on-their-devices-4835/)
