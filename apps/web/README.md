# Voxa website

The site for voxa.app, and the store images. Plain HTML and CSS with self-hosted fonts: no build step, no trackers, no requests to other sites.

## Pages

| File                         | URL                             | Linked from                                |
| ---------------------------- | ------------------------------- | ------------------------------------------ |
| `public/index.html`          | https://voxa.app/               | Store listings                             |
| `public/privacy.html`        | https://voxa.app/privacy        | The app (`config.privacyUrl`), the stores  |
| `public/terms.html`          | https://voxa.app/terms          | The app (`config.termsUrl`), the stores    |
| `public/delete-account.html` | https://voxa.app/delete-account | Google Play's data safety form, help pages |

Deploy the `public/` folder to any static host and turn on clean URLs (`/terms` serves `terms.html`); most hosts have a setting for it.

```bash
pnpm --filter @voxa/web dev      # http://localhost:4100
pnpm --filter @voxa/web test     # links, page basics, honest claims
```

Before launch, fill in the `[bracketed]` placeholders in the privacy policy and terms, and have a lawyer review them. When a feature, plan, limit or provider changes, update these pages in the same change, as with the help articles. The tests fail on claims the app can't back (for example "40+ languages" or a free trial).

## Store images

`store/screens.html` holds the six phone screenshots, the Google Play feature graphic and the icon. Render them all into `store-assets/`:

```bash
pnpm --filter @voxa/web store-assets
```

It needs Playwright with Chromium. The sizes and order are in [STORE_LISTING.md](../../docs/launch/STORE_LISTING.md#screenshots).
