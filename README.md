# dooble maker

![Three example cards: any two share exactly one picture](docs/header.png)

Make your own **spot-the-match card game** from your own pictures and print it at home.
Every two cards share exactly one picture: whoever spots it first wins the round.

Everything runs **in your browser**. Your pictures are never uploaded; cut-outs, card
layouts and the PDF are all made locally, and your project is saved in the browser so you
can come back to it.

## How it works

1. Drop in your pictures, or a whole folder (PNG, JPG, WebP). Words work as pictures too.
   Plain backgrounds are cut away automatically and every picture is trimmed and sized
   by how much of it is actually visible, so nothing ends up tiny or huge.
2. Pick how many pictures go on each card (3 to 12). The app tells you how many pictures
   that needs and how many cards you get. Click any card in the preview to reshuffle it.
3. Style the cards: shape, size, colours, border. Design the back (colours, patterns, a
   frame, a centre picture, your pictures around the edge, a title) and add a cover page
   with the rules if you like.
4. Download the PDF, print it double-sided, cut out the cards and play.

### Print tips (baked into the PDF)

- Print at **100 % / actual size**, never "fit to page", or the cards won't line up.
- Pick the same flip edge as your printer (long edge is the usual default).
- The back is printed slightly larger than the card (bleed), so a small misalignment
  leaves no white rim. If your printer is further off, print the **alignment test sheet**
  first and enter the shift in mm.
- No duplex printer? Download fronts only, put the stack back in, then print backs only.
- Thick paper (200 to 300 g/m²) feels like real cards and hides the back.

## Tech

- **Vite + React + TypeScript**, static build, deploys to any static host.
- The cards come from a finite projective plane, which guarantees exactly one shared
  picture between any two cards.
- Background removal and layout run on `<canvas>` and in a Web Worker (no server).
- PDF: [`pdf-lib`](https://pdf-lib.js.org/).

## Develop

```bash
npm install
npm run dev      # start the dev server
npm test         # run unit tests
npm run build    # type-check + production build to dist/
```

## Deploy

Any static host works:

- **Netlify**: `netlify.toml` sets build `npm run build`, publish `dist`.
- **Vercel**: `vercel.json` sets the build command and output directory.
- **GitHub Pages**: publish the `dist/` folder; asset paths are relative, so a project
  subpath works.

## Notes

- You are responsible for having the rights to the pictures you print.
- Not affiliated with the official Dobble game.
