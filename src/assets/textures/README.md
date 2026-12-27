# Textures

Original fantasy questbook textures bundled locally in WebP format:

- `parchment.webp`: Aged medieval parchment page (fibres, foxing, grain, soft creases, no tea/water rings).
- `leather.webp`: Worn dark oxblood-brown leather book cover framing the right-hand page.
- `medallion-frame.webp`: Circular antique brass/gold filigree medallion bezel with a dark slate-teal enamel recess for the gold screen icon.
- `title-plaque.webp`: 9-sliced dark hammered-iron and riveted brass header plaque (used for `.title-bar` and `.toast`).
- `button-crimson.webp`: 9-sliced crimson-burgundy enamel and riveted brass button frame (used for `.quest-button` and `.close-button`).

`parchment.svg` and `leather.svg` remain as lightweight procedural fallbacks. The CSS custom properties `--texture-paper`, `--texture-leather`, `--texture-medallion`, `--texture-plaque`, and `--texture-button` in `src/style.css` control all texture assignments, and underlying colors/gradients remain usable if any texture URL is removed.
