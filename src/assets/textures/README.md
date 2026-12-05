# Textures

`parchment.svg` and `iron.svg` are original, tileable procedural textures using
SVG turbulence filters. No third-party image or game asset is embedded.

The interface combines these files with CSS gradients, stains, edge shadows and
a binding shadow on the left edge, so the screen shows a single right-hand book page. Replace the `--texture-paper` and `--texture-iron` variables
in `src/style.css` to substitute future artwork. The underlying paper colors,
gradients and iron background remain usable when the texture URLs are removed.
