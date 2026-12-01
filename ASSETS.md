# FotoMpel artwork list

What to draw or collect, where each file goes, and where it will appear. Every slot below has a placeholder today, so
nothing is broken while a file is missing.

**Aim to have the files in by Tue 8 Dec**, so they can be wired in and checked before the packaging dry run (Fri 11 Dec)
and the video (Sat 12 Dec).

**Dropping a file in a folder does not make it appear yet, except the favicon.** When your files are in, ask for them to
be wired in; each slot is a small code change.

## Rules for every file

| Rule | Why |
|---|---|
| **SVG** for logos, mascot and cursors; **WebP** for photos | Design decision D8 |
| All artwork together **under 3 MB** | The submission archive is limited to 10 MB |
| Transparent background, except photos | Pages are off-white (`#fafaf9`), cards are white |
| Accent colour `#333740` (Tompel's charcoal) | Buttons and links already use it |
| In SVG: turn text into paths, and embed no bitmap images | Fonts may be missing elsewhere; embedded images make files huge |
| File names exactly as below: lower case, hyphens | The code will look for these names |
| Only artwork you made or may use. **No PhotoJo client photos or branded files** | Design risk R14: the repository and the video are shared |

Folder layout, inside the project:

```
frontend/public/
├── favicon.svg                      (replace the file that is there)
└── art/                             (create this folder)
    ├── logo-mark.svg
    ├── logo-wordmark.svg
    ├── tompel/
    │   ├── 404.svg
    │   ├── empty.svg
    │   └── …
    ├── services/
    │   ├── photobooth-event.webp
    │   ├── videobooth-360.webp
    │   └── ipadbooth-event.webp
    └── cursor/
        ├── default.svg
        └── pointer.svg
```

## 1. Essential (what the video will show)

| File | Where it appears | Shown at | Make it |
|---|---|---|---|
| `favicon.svg` | The browser tab. **Works as soon as you replace it** | 16 to 32 px | Square. Readable at 16 px, and on a dark tab bar (give it a background shape) |
| `art/logo-mark.svg` | Top-left of every page, next to the word "FotoMpel" (today: a square with "F"); printed invoices | 32 px | Square. Must still read when printed in black and white |
| `art/services/photobooth-event.webp` | Home page card and `/layanan/photobooth-event` (today: a large first letter) | about 320 × 130 to 320 × 190 px | 1200 × 600 px, at most 200 KB. Keep the subject in the middle: the edges are cropped differently on each screen |
| `art/services/videobooth-360.webp` | The same, for Videobooth 360 | same | same |
| `art/services/ipadbooth-event.webp` | The same, for iPadbooth Event | same | same |
| `art/tompel/404.svg` | The "page not found" screen (today: a dashed box saying *Ilustrasi Tompel menyusul*) | about 160 px tall | Tompel lost or puzzled. Roughly 4 : 3 |
| `art/tompel/empty.svg` | Every empty list: no catalogue results, *Pesanan saya* with no orders, the staff order list | about 160 px tall | Tompel looking into an empty box |

The service pictures are named after the service's *slug* (the end of its address). A service an admin adds later keeps
the letter placeholder.

## 2. Nice to have

| File | Where it appears | Make it |
|---|---|---|
| `art/logo-wordmark.svg` | Replaces the mark **and** the text in the header, if you want custom lettering | About 160 × 32 px, on white |
| `art/tompel/done.svg` | *Verifikasi bayar* when nothing is waiting ("Kerja bagus!") | Tompel pleased or relaxing |
| `art/tompel/forbidden.svg` | The "you may not open this page" screen (`403`) | Tompel blocking the way |
| `art/tompel/expired.svg` | An order that has expired | Tompel asleep, or an empty calendar |
| `art/tompel/placed.svg` | The box shown right after an order is placed | Tompel celebrating |
| `art/tompel/hero.svg` | Home page, beside the headline (today: text only) | Square, about 480 × 480 |
| `art/tompel/loading.svg` | Beside "Memuat…" | Small, about 64 px. It may animate with SVG or CSS |

## 3. Optional: cursor kit

| File | Used for | Make it |
|---|---|---|
| `art/cursor/default.svg` | The normal arrow | 32 × 32 |
| `art/cursor/pointer.svg` | Over links and buttons | 32 × 32 |
| `art/cursor/text.svg` | In text fields (skip it unless it is clearly readable) | 32 × 32 |

- Give the SVG `width="32" height="32"` as well as a `viewBox`; without a size some browsers ignore it.
- Note the **hotspot** of each: the pixel that does the clicking, counted from the top-left corner (for example the tip of
  the arrow at `4, 2`). Send those numbers with the files.
- Keep a clear outline, so the cursor is visible on white and on charcoal.
- Phones have no cursor, so nothing depends on it. If time is short, skip this section first.

## 4. Not recommended: email artwork

The emails have a text header ("FotoMpel" on charcoal). Mail programs do not show SVG reliably, and a picture served from
your computer would not load for anyone else. Leave the emails as they are.

## Check before handing over

PowerShell, from the project root. The number should be under `3`:

```powershell
(Get-ChildItem frontend\public\art -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
```

- [ ] Names and folders match the tables above
- [ ] The favicon is readable in a real browser tab
- [ ] The logo mark reads at 32 px and in black and white
- [ ] No file contains client material, or anything you may not share
