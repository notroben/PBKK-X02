# FotoMpel artwork

The author's own artwork, drawn in Figma and exported as PNG. This file says what is in the app, where it appears, and what was
never drawn. Everything lives in `frontend/public/` and is served from the site root (`/art/...`).

## In the app

| File | Where it appears | Format |
|---|---|---|
| `favicon.png` (32 × 32) | The browser tab (`index.html`) | PNG |
| `art/logo-wordmark.png` (160 × 32, transparent) | The header of every page, on its own: there is **no separate logo mark** | PNG |
| `art/services/photobooth-event.webp` | Home page card and the service page of *Photobooth Event* | lossless WebP, 300 × 150 |
| `art/services/videobooth-360.webp` | The same, for *Videobooth 360* | lossless WebP, 300 × 150 |
| `art/services/ipadbooth-event.webp` | The same, for *iPadbooth Event* | lossless WebP, 300 × 150 |
| `art/tompel/404.webp` | The "page not found" screen | lossless WebP, transparent, 214 × 160 |
| `art/tompel/empty.webp` | Every empty list: catalogue with no results, *Pesanan saya* with no orders, the staff order list | lossless WebP, transparent, 214 × 160 |

The whole set is about 90 KB; the budget was 3 MB.

- **Service pictures are named after the service's slug** (the end of its address). `ServiceThumb` asks for
  `art/services/<slug>.webp`, and a service that has no file, such as one an admin adds later, shows its first letter on a soft
  background instead.
- **Why PNG and WebP, not SVG.** The files came out of Figma as 1× PNG. Tracing a 160 × 32 logo or a picture of a cat into SVG
  gives lumpy shapes, worse than the PNG. A real SVG has to come from Figma itself (see below). The WebP files are lossless,
  because lossy compression smears the small text inside the pictures.
- **Originals.** `png-assets/` holds the files exactly as exported. The app does not read it, and Vite copies everything in
  `public/` into the build, so keep it out of the repository and the submission archive.

## Known limits

- **Soft on a high-density screen.** The wordmark is 160 × 32 px and is shown at that size, so a 150 % or 200 % display stretches
  it. To fix it, export from Figma at **2×** (or as **SVG**, with *Outline text* ticked), then replace `art/logo-wordmark.png`
  (or switch `Logo.tsx` to `.svg`). The same goes for the other pictures: 2× exports, 600 × 300 for the services.
- **`empty.webp` has English text in the picture** ("it's quiet in here..."), on an Indonesian site. Re-export it without the
  text, or with Indonesian text, to replace it.

## Never drawn

These slots were planned, and their screens stay text-only: Tompel for the verification queue when nothing is waiting, the
403 screen, an expired order, the order just placed, the home page headline, and the loading message; and the custom cursor set.
Phones have no cursor, so nothing depends on it.

## Adding or replacing a picture

1. Put the file under `frontend/public/art/` with a lower-case, hyphenated name.
2. For a **service picture**, that is all: name it `<slug>.webp`. Anything else needs a one-line change in the component that
   shows it (`Logo.tsx`, `ServiceThumb.tsx`, `EmptyState.tsx`, `NotFoundPage.tsx`).
3. Only artwork you made or may use. **No PhotoJo client photos or branded files** (design risk R14): the repository and the
   video are shared.
4. Check the size: `(Get-ChildItem frontend\public\art -Recurse -File | Measure-Object Length -Sum).Sum / 1MB` should stay
   under 3.
