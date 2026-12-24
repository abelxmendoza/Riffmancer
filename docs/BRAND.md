# Riffmancer visual identity

The canonical palette is **Toxic Signal**:

| Token | Value | Use |
| --- | --- | --- |
| Background | `#080E0D` | App canvas and transport wells |
| Surface | `#14201B` | Panels, cards, and track surfaces |
| Primary | `#A3E635` | Primary actions, active states, and waveform progress |
| Secondary | `#22C55E` | Hover states, status indicators, and waveform context |
| Text | `#E5F7E7` | Headings and body copy, with opacity for muted text |

The logo direction is a skull constructed from musical notation. It uses the dark background with primary and secondary accents; it must not contain purple, white logo fills, or alternate product names.

- There is one logo: the emblem below. `frontend/public/riffmancer-skull.webp` (header) and `favicon.png` (browser tab) are its skull cut out without the lettering, which is unreadable that small. Don't redraw a simplified mark.
- `frontend/public/riffmancer-emblem.png` is the full-resolution branded emblem for sharing and large-format use.

## Pictures and motion

- The hero logo is the real emblem turned into 3D blocks (`frontend/src/stage/logo3d.ts`), so it always matches the artwork. The flat picture shows until 3D is ready, and stays when WebGL is missing or reduced motion is on.
- Drawings live in `frontend/src/components/art/` as code: skeleton hands, flat shapes, heavy lines. They use the `--art-*` colours so every theme recolours them. Genre posters keep their own two inks.
- Motion belongs to a drawing, or answers the person (a card leaning toward the mouse). No fade-ins on scroll. Anything new must stop under `prefers-reduced-motion`.
- Never use Suno's logo or artwork: it is their trademark. Name it in plain words beside our own drawing.
