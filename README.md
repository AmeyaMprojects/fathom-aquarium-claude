# Fathom — a living aquarium

Generative sea creatures drawn as clouds of light with [p5.js](https://p5js.org): reef squid, four kinds of jellyfish, schooling fish, a manta ray, chambered nautiluses and seahorses, over a seabed with kelp, a wreck and an anchor.

Click the water to feed, startle, or release bubbles. Hover a creature to read its name. Open the ship's log (`L`) to change populations, current, trail length and detail.

## What happens in the tank

- **Time of day.** The light follows your clock: warm rays at dawn, an orange wash at dusk, and after dark only the jellies and the plankton glow. Scrub the hour in the ship's log.
- **Food web.** Fish, jellies, mantas, seahorses and nautiluses graze a shared plankton field that regrows faster by day; squid hunt fish. Fed animals breed, starved ones fade out, and a wanderer drifts in when a species runs low. The log charts every population over the last five minutes.
- **Sound** (press `M`). Built with p5.sound on a D minor pentatonic: jellies hum on each pulse, schools shimmer when they turn, squid breathe out as they jet, and a low drone deepens at night.

## Run locally

```bash
python3 -m http.server 8417
```

Then open http://localhost:8417. No build step; p5.js and p5.sound are vendored in `lib/`.

## Files

- `creatures.js` — every creature, the seabed environment and the point renderer
- `ecology.js` — plankton, energy, breeding, starvation and arrivals
- `sound.js` — p5.sound voices driven by creature events
- `sketch.js` — p5 setup, seabed painting, render loop and UI wiring
- `index.html`, `style.css`, `tokens.css` — the page and its interface
