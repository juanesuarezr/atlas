# Design system

All styles live in `src/web/styles.css`, shared controls in `src/web/ui.tsx`. No component library.

**Idea:** a night chart. The planet is the light, panels are quiet and flat, colour carries meaning.

## Rules

1. **One line per thing.** Detail appears when it is opened.
2. **Notices are grouped** in one line with one action.
3. **The panel belongs to the task.** Money and days need no globe.
4. **No number without its quality**: live, saved, estimated, yours, expired or unknown, in words and not only in colour.
5. No gradients, glass, decorative cards or invented urgency.

## Colour

| Token | Value | Means |
| --- | --- | --- |
| `--ink`, `--ink2`, `--ink3` | `#0a0f12`, `#11191d`, `#1a2529` | Background, panel, control. Depth comes from these three, not from shadows |
| `--text`, `--muted` | `#eef0ea`, `#a3b0b0` | Text, secondary text |
| `--line` | 13% of the text colour | Separators |
| `--sun` | `#ffb454` | The main action, the selection, "check this" |
| `--sea` | `#6cc3dd` | Links, demo data |
| `--moss` | `#94c78e` | Live data, inside the budget |
| `--coral` | `#ff8f73` | Error, over the budget |

One dark theme: the globe sets the light of the screen, and a light panel beside it would glare. Printing uses black on white. A light theme is a P3 idea.

## Type

Geologica Variable, bundled. Weight 300 for text, 400 for titles and emphasis, 450 on the main button. Numbers use fixed-width figures.

| Use | Size |
| --- | --- |
| Labels and tags | 11.5 px |
| Secondary | 12.5 to 13 px |
| Text | 14 px |
| Form fields on a phone | 16 px, so the browser does not zoom |
| Section figures | 16 to 18 px |
| Title | 22 px and up |

**Known debt:** the sheet uses 17 different font sizes. The table is the goal, and new work must use it.

## Shape and depth

Corners: 3 px on tags, 4 px on controls, 6 px on lists and dialogs. Round only for dots. The single shadow belongs to what floats over content, such as a search list.

## Layout

| Width | Layout |
| --- | --- |
| 860 px or more | Panel of 420 px (372 px up to 1,180 px) beside the globe, time ribbon below |
| Under 860 px | One thing at a time: the panel, the map or the question. Sections at the bottom, near the thumb |

## Controls

`Button` (primary, quiet, icon), `Dialog`, `Choice`, `PlaceSearch`, `Tag`. One primary button per screen. Every control has a name for screen readers, a visible focus ring in `--sun`, and works by keyboard. Icons are Lucide, always with text or a label.

## Motion

150 ms for colour, 120 ms for a press, curve `cubic-bezier(.2, .7, .2, 1)`. The camera moves only when the place changes. With reduced motion there is no animation, and the preview becomes a list of steps you advance.

## The map

- **Solid line:** real geometry. **Dashed line:** schematic. Arcs are flights, never a real flight path.
- Every layer can be turned off. Everything on the map is also in a list, and ATLAS is complete without WebGL.
