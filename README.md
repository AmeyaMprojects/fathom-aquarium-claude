# Fathom — a living aquarium

Generative sea creatures drawn as clouds of light with [p5.js](https://p5js.org): reef squid, four kinds of jellyfish, schooling fish, a manta ray, chambered nautiluses and seahorses, over a seabed with kelp, a wreck and an anchor.

Click the water to feed, startle, or release bubbles. Hover a creature to read its name. Open the ship's log (`L`) to change populations, current, trail length and detail.

## Run locally

```bash
python3 -m http.server 8417
```

Then open http://localhost:8417. No build step; p5.js is vendored in `lib/`.

## Files

- `creatures.js` — every creature, the seabed environment and the point renderer
- `sketch.js` — p5 setup, seabed painting, render loop and UI wiring
- `index.html`, `style.css`, `tokens.css` — the page and its interface
