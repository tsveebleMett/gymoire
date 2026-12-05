# Textures

`parchment.svg` and `iron.svg` are original, tileable procedural textures using
SVG turbulence filters. No third-party image or game asset is embedded.

The interface combines these files with CSS gradients, stains, edge shadows and
a book-gutter effect. Replace the `--texture-paper` and `--texture-iron` variables
in `src/style.css` to substitute future artwork. The underlying paper colors,
gradients and iron background remain usable when the texture URLs are removed.
