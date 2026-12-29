# Design: anit.dev, "Ember"

A single quiet column on warm paper (light) or warm near-black (dark). Two things carry the identity: a slow
field of light drifting behind the page, and one living border that follows the pointer from row to row.
Everything else is calm, precise type.

## Color

All tokens are custom properties in `src/styles/global.css`. They switch with the `.dark` class on `<html>`.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | warm paper `#f6f4ef` | warm near-black `#0c0c0b` | page |
| `--surface` | a step darker | a step lighter | code, thumbnails, notes |
| `--raise` | a step lighter | a step lighter | cards |
| `--ink` | graphite | warm white | headings, primary text |
| `--ink-2` | muted | muted | body copy |
| `--ink-3` | faint | faint | metadata, dates, tags |
| `--line`, `--line-strong` | ink at 10% / 20% | ink at 9% / 20% | hairlines, borders |
| `--accent` | deep ember `#b64317` | ember `#ff7a3d` | links, the "now" dot, focus |

- One accent (ember). Teal appears only inside the background light and the living border.
- No violet or lavender anywhere. No `#000` or `#fff`. No gradient text.
- Both themes meet WCAG AA for text.

## Typography

- The system face for everything (SF Pro on Apple devices, Segoe UI on Windows, Roboto on Android). No web fonts.
- Headlines are 500 with tight tracking (-0.04em on the hero). Section titles are small (15px, 500) over one hairline.
- Mono (system stack) only for metadata: dates, years, tags, counts and the hero status line.
- Dates and numbers use `tabular-nums`.

## Layout

- One column, `--measure` 40rem wide.
- The home hero fills the first screen (up to 44rem tall) and is vertically centred.
- Section head: title, optional count or "All …" link, one hairline under it.
- Rows (experience, posts) have no separators. Their hover frame reaches `--bleed` past the text edge, so the text
  stays on the column line.
- One card style (`.card`) for projects, two columns: cover on top. One inset (12px) for the cover and the text, so
  their edges line up, and the cover's corners are concentric with the card's (18px outside, 6px inside).
- Tags wrap as whole words with spacing, never a separator at the start of a line.
- Icons: `Icon.astro` corrects optical size per glyph (LinkedIn and RSS draw smaller in their boxes than GitHub or
  Instagram; X reads heavy), so a row of icons looks even.

## Motion

- One page-load entrance: hero headline lines rise out of masks (700ms, 80ms apart), then the rest fades up 12px
  (520ms, 60ms apart), `cubic-bezier(0.22, 1, 0.36, 1)`.
- Background (`src/scripts/ambient.ts`): domain-warped noise in ember and teal, quarter resolution, about 30 fps.
  Two lights wander on slow paths and stir the field on their own, and always carry a little glow, so the field
  never empties; a soft knee rounds off the brightest peaks. The pointer stirs it too. Each click sends a wave
  packet out across the whole screen that bends the light like a drop on still water, with its own speed,
  wavelength and warm or cool crest (up to three at once). Dark mode keeps the glow concentrated (little base glow,
  redder ember, bluer teal), because thin wide glows on near-black read as brown and warm-teal overlaps as olive.
  A fixed grain layer sits over it. Still frame on touch screens
  and under reduced motion; a CSS gradient when WebGL is missing (`.no-bg`).
- Living border (same file): any element with `data-glow` (and optional `data-glow-radius`) gets a shader hairline
  on hover. It breathes with noise, swells under the pointer, and travels and reshapes between items of the same
  group (a list, a card grid, a row of buttons). The canvas moves into that group and scrolls with it, so it never
  lags behind the page; in a new group it fades in fresh instead of flying across. A group is the nearest
  `[data-glow-group]`, else the nearest ancestor holding more than one `[data-glow]`. While scrolling, the item
  under a still pointer is hit-tested each frame. Only for a fine pointer with motion allowed; otherwise rows show
  a plain hairline frame (`.no-glow`).
- Hover: buttons step up 1px and press to scale .985, cards lift 2px, images zoom 1.03 inside their frame, arrows
  nudge 3px, nav and text links draw a 1px line left to right. 150ms in, 120ms out, 90ms press.
- Under `prefers-reduced-motion: reduce` everything is still.

- Playful layer (`src/scripts/playful.ts`, overshoot easing allowed only here): the hero name waves letter by letter,
  project covers drift toward the pointer, post rows
  float their cover beside the pointer, photos fan out, the portrait tilts up, icons pop, and the theme switch opens
  as a circle from the toggle.

## Components

- `BaseLayout.astro`: head and SEO (canonical, OG/Twitter, JSON-LD), the background canvas and grain, nav, footer.
- Brand mark: the AX monogram (`src/icons/logo.svg`), always black and white. It keeps its own 46:32 shape; it is
  never stretched to a square. In the nav it uses the ink colour. App icons place it white on a black tile:
  `public/favicon.svg` is the source, and `favicon.ico` (16/32/48), `apple-touch-icon.png` (180, square, iOS
  rounds it), `icon-192/512.png` and `icon-maskable-512.png` (mark kept inside the safe zone) are rendered from it.
- `Icon.astro`: local inline SVG icons (no network at build time). Each carries `data-icon` for hover rules.
- `ProjectRow.astro` (card) and `PostRow.astro` (row): the two list grammars.
- `Figure.astro`: the one way to show images with a caption (MDX and pages). `cols` for a row of images, `ratio`
  to crop them to one shape. Captions are small `ink-3` text after a short rule, left aligned; credits go at the
  end of the caption.
- `ThemeToggle.astro`: a single button that follows the OS until clicked.
- `.btn` / `.btn-solid`: the one button, as a hairline pill or filled.
