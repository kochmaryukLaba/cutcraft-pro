# CutCraft Pro

**[Open the live demo](https://cutcraft-pro.cutcraft.workers.dev/)** (no sign-up; your data stays in your browser)

Industrial 2D sheet nesting, 3D parametric cabinet CAD, production economics, and print-ready workshop documentation for custom furniture & millwork shops.

Runs 100% client-side with offline PWA support, bundled fonts, and zero external API calls.

## Key Capabilities

- **2D Sheet Nesting Engine (`Panel Saw` & `CNC Nesting`)**
  - Strict guillotine-only optimization for sliding table / beam saws with numbered through-cut sequence overlay (`Cut Lines`).
  - Full MaxRects (BSSF/BAF) + Guillotine multi-heuristic auto-optimization for CNC nesting routers.
  - Kerf-safe spacing, trim allowance, grain-direction locking, finished-vs-cut edge-thickness deduction, and warehouse offcuts-first nesting.
  - Interactive pan/zoom CAD canvas with part inspector, offcut harvesting, and single-sheet or multi-sheet **DXF (R12)** export.
- **3D Parametric Cabinet Builder & Cut List BOM**
  - Interactive 3D wireframe/solid preview for base, wall, tall, and drawer cabinets with automatic hardware & drawer-slide sizing.
  - Standard EU (`2800×2070` Egger/Kronospan) and US (`4×8 ft` Baltic Birch/MDF/Melamine) panel catalog + bulk cut-list editing + RFC-4180 CSV import/export.
- **Shop Economics & Client Quotes**
  - Full cost breakdown (sheets, stock offcut credit, edge banding, hardware, labor stages, overhead, VAT/US Sales Tax), margin/ROI telemetry, discount sensitivity curve, and order weight estimation (`kg` / `lbs`).
  - Branded A4 Client Proposals, Shop Work Orders with cut maps, and 3×N A4 Part Labels with real **Code 128B** vector barcodes.
- **International & Offline-First**
  - Languages: **English, Deutsch, Español, Français**.
  - Currencies: **USD, EUR, GBP** (with editable FX rates).
  - Units: **Metric (`mm`, `m²`, `kg`)** and **Imperial (`in`, `sq ft`, `lbs`)**.
  - Installable **PWA** (`manifest.webmanifest` + Service Worker) with bundled `.woff2` fonts and strict Content Security Policy.
  - Project-level **Undo / Redo** (`Ctrl+Z` / `Ctrl+Shift+Z`) and quick JSON backup (`Ctrl+S`).

## Development

```bash
npm install
npm run dev      # Start dev server
npm test         # Run Vitest suite
npm run build    # Type-check and build production bundle to dist/
npm run preview  # Preview production build locally
```

## Fonts

Plus Jakarta Sans and JetBrains Mono are bundled under the [SIL Open Font License 1.1](https://openfontlicense.org).

## Deployment

Static production output in `dist/` can be deployed directly to **Vercel** (`vercel.json` included), **Cloudflare Pages / Netlify** (`public/_headers` included), or any static web server over HTTPS.
