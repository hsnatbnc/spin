# Spin

Can't decide? Spin the wheel, flip a coin, or roll the dice.

**Live app:** https://hsnatbnc.github.io/spin/

![screenshot](screenshot.png)

## Features

**Wheel**
- Editable options (2 to 30 per list): add, rename inline, remove
- Save several named lists, with two examples to start: "Lunch" and "Who pays?"
- Colorful canvas wheel, sharp on high-DPI screens, with marquee bulbs that chase while it spins
- Spins with a random strength and slows down like a real wheel; it ticks (Web Audio) and the pointer flicks as each segment passes, with a short vibration on supported phones
- Tap **Spin**, tap the wheel, or flick it with your finger. A harder flick spins it longer
- The winner appears in a pop-up with confetti
- **Remove winner after each spin** for elimination draws; bring removed options back at any time
- Fair results: the winner is picked with `crypto.getRandomValues` (unbiased), and the animation lands on it

**Coin**
- 3D flip animation, heads or tails
- Running tally with percentages, the last 24 results, and a reset button

**Dice**
- Roll 1 to 6 dice: d4, d6, d8, d10, d12 or d20
- Roll animation, each die's value and the total
- History of your last 10 rolls

Also: light and dark themes, sound on/off toggle, reduced-motion support, works fully offline.

## Install on your phone

- **iPhone / iPad (Safari):** open the link, tap **Share**, then **Add to Home Screen**.
- **Android (Chrome):** open the link, tap the **⋮** menu, then **Install app** (or **Add to Home screen**).

## Privacy

No accounts, no tracking, data stays on your device. Your lists, tallies and roll history are saved only in your browser's `localStorage`.

## Run locally

```sh
python3 -m http.server
```

Then open http://localhost:8000/.

## Tech notes

- Plain HTML, CSS and vanilla JavaScript. No build step, no frameworks, no external requests.
- `index.html`, `style.css` and `app.js` hold the whole app; `sw.js` precaches it for offline use (cache-first).
- The wheel is drawn on a `<canvas>` sized by `devicePixelRatio`; the face is rendered once to an offscreen canvas and rotated each frame.
- Spin fairness: a winning segment is chosen with rejection-sampled `crypto.getRandomValues`, then the wheel eases (cubic ease-out) to a random point inside that segment. Flick speed sets the number of turns and duration, never the outcome.
- Coin flips and dice rolls use the same unbiased random source.
- Sounds are synthesized with the Web Audio API; no audio files.

## License

MIT. See [LICENSE](LICENSE).
