# The tokens file in short

The tokens file says how the screens look, as JSON.
It never changes what is on them.

```json
{
  "color": { "accent": { "$value": "#0a6349" }, "on-accent": { "$value": "#ffffff" } },
  "font": { "body": { "$value": ["Inter", "sans-serif"] }, "title-size": { "$value": "2rem" } },
  "radius": { "card": { "$value": "12px" } }
}
```

Only these names count, and one that is left out keeps its plain value:

- `color`: `canvas`, `surface`, `text`, `muted`, `border`, `accent`, `on-accent`, `nav`, `on-nav`, `danger`, `danger-soft`
- `font`: `body`, `body-size`, `body-weight`, `strong-weight`, `small-size`, `line-height`, `heading`, `heading-weight`, `title-size`, `section-size`, `title-spacing`
- `radius`: `control`, `card`; `border`: `width`; `shadow`: `card`; `size`: `control`, `content`; `space`: `unit`

Text needs a contrast of 4.5 to 1 or more against what is behind it.
Fonts are only named, never loaded, so end each list with a common one, such as `sans-serif`.
