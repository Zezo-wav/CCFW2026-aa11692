# DIY spaces along the L: simple version

A dark street map, the L train, and a pink dot for every DIY space while it
was open. Scrolling through the chapters moves the map and the year.

## Files

| File | What it does |
|---|---|
| `index.html` | The page: the map, the p5 canvas on top, the text cards |
| `style.css` | The dark look, the cards, the year |
| `sketch.js` | Everything else: draws the L and the dots, and runs the scrolling |
| `chapters.json` | The story: each chapter's title, text, year and where to look |
| `data/` | `lline.json` and `venues.json` from the prep sketch |

## How it works

1. The street map (MapLibre) fills the screen. The p5 canvas sits on top of it.
2. Every frame, p5 asks the map where each station and venue is on screen
   (`toScreen`) and draws there, so the dots stay on their streets.
3. A venue's dot shows only in the years it was open (`start` to `end`).
4. When a chapter's card reaches the middle of the screen, Scrollama tells
   `goToChapter()`, which sets the year, the names to show, and flies the map.
5. Chapters with a `yearEnd` move through the years as you scroll.

## A chapter in chapters.json

```json
{
  "title": "1970s · The lofts",
  "text": "…",
  "year": 1975,
  "yearEnd": 1979,
  "focus": { "venues": ["studio-rivbea"], "stations": ["14 St-Union Sq"] },
  "highlight": ["studio-rivbea"]
}
```

`yearEnd` and `highlight` are optional. `focus` decides what the map frames.
