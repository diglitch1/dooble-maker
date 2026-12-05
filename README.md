# Dobby Dooble

Make your own **spot-the-match card game** from your own pictures, and print it
double-sided at home. Every two cards share exactly one picture; whoever spots it first
wins the round.

Everything runs **in your browser**. Your pictures are never uploaded: cut-outs, layouts and
the PDF are all made locally, and the project is saved in your browser so you can come back
to it.

## Features

- **Your own pictures.** Drop in files or a whole folder (PNG, JPG, WebP). Words work as
  symbols too, which is handy for names or when you are a few pictures short.
- **Clean cut-outs.** Plain backgrounds (white, off-white, grey) are removed automatically
  with soft edges, specks are cleaned up and every picture is trimmed to its real content.
  Per picture you can tune the strength, clear enclosed gaps, crop each side, turn it, or
  make it bigger or smaller.
- **Sizing that is actually fair.** Pictures are scaled by how much visible ink they have,
  not by their file's rectangle, so a thin banana and a round tomato read as equally big.
- **Tight, overlap-free layouts.** Pictures are packed by their real outline, not by a box,
  with a free choice of rotation (any angle, slight tilt, upright), size differences, and
  spacing. Click any card in the preview to reshuffle just that one.
- **Any deck size.** 3, 4, 5, 6, 8, 9, 10 or 12 pictures per card (7 up to 133 pictures).
  Too few pictures? You get the largest deck that still matches perfectly, and the app says
  how many more you need. Too many? The spare ones are marked so you can choose.
- **Card front:** round, rounded square or square, any size in mm, card colour, border,
  and an optional sticker edge around every picture.
- **Card back:** start from the *Simple* or *Party* style, then change anything: colour,
  patterns, a frame around the edge, an optional centre picture (for example a portrait
  you drew) with its background removed and a soft circle behind it, your own pictures
  packed around it, sparkles, and a title with outline plus two subtitle lines.
- **Cover page** with title, subtitle, colours and a collage of your pictures, and an
  editable "How to play" page on its back.
- **Print-ready PDF.** A4, A3, A5 or Letter. Fronts and backs are interleaved for duplex
  printing (long or short edge), backs are mirrored to the right spots, printed with
  **bleed** so a slightly off printer leaves no white rim, and there are cut lines. An
  **alignment test sheet** measures how far your printer shifts the back, and you can
  correct for it in mm. No duplex printer? Export fronts only, then backs only.

## How the matching works

The cards are the lines of a [finite projective plane](https://en.wikipedia.org/wiki/Projective_plane#Finite_projective_planes)
of order *n*: *n*² + *n* + 1 pictures, as many cards, *n* + 1 pictures per card, and any
two lines meet in exactly one point. Planes are built over the finite fields GF(*q*) for
*q* = 2, 3, 4, 5, 7, 8, 9, 11. When pictures are missing, the app drops the cards that
contain them (choosing which ones so that as many cards as possible survive); any subset of
cards still matches perfectly.

## Printing tips

1. Print at **100 % / actual size**, never "fit to page".
2. Turn on the alignment test sheet for the first print. Hold it against a window, read
   where the back's cross sits on the front's scale, and enter it under *Print*.
3. Thick paper (200 to 300 g/m²) feels like real cards and does not show the back through.
4. Cut along the grey lines. A circle cutter or a corner rounder makes it much faster.

## Tech

- **Vite + React + TypeScript**, static build, deploys to any static host.
- Cut-outs: border flood fill with soft edges on a `<canvas>`, no server and no ML model.
- Layout: a mask-based packer running in a Web Worker (binary-searched scale, snug
  placement, round-robin growth).
- PDF: [`pdf-lib`](https://pdf-lib.js.org/). Pictures are embedded once and placed as
  vectors, so the file stays small and sharp.

## Develop

```bash
npm install
npm run dev      # start the dev server
npm test         # unit tests: deck maths, cut-outs, packing, paper layout, PDF
npm run build    # type-check + production build to dist/
```

## Deploy

Any static host works:

- **Netlify**: `netlify.toml` sets build `npm run build`, publish `dist`.
- **Vercel**: `vercel.json` sets the build command and output directory.
- **GitHub Pages**: publish `dist/`; asset paths are relative, so a project subpath works.

## Notes

- You need the rights to the pictures you print. Spot-the-match is a game mechanic; this
  project is not affiliated with any commercial card game.
- Background removal works best on plain backgrounds. For busy photos turn it off per
  picture and the picture is used as a rectangle.
