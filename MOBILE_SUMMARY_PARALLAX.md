# MOBILE_SUMMARY_PARALLAX (exp/parallax-depth-v2)
- Adopted: **Option A (8-Layer GPU `translate3d()` composition)** in `src/components/MacMiniParallaxStage.astro` (over depth-map shader to preserve 0%–100% disocclusion, zero WebGL overhead, and crisp Retina vectors).
- Layers (Z=1..8): Isometric grid / Ground shadow / Base foot / M4 core / Non-scaling bus flow traces / Top shell / Floating telemetry chips (`#141416`, AA>=6.96:1) / Specular chamfer rim.
- 390px Mobile Metrics: `CLS = 0.000` (`entries: []`), `avg 16.67ms` / `max 16.8ms` (locked 60fps), `0` idle `rAF` mutations after settle, `hOverflow = 0`, `touch-action: pan-y`.
- Reduced Motion: `prefers-reduced-motion: reduce` forces static `--px=0, --py=0` and `transition-duration: 0s` (verified on Chromium & WebKit).
- Bundle Delta vs `main`: **`+11.15 KB` (`+11,417 B`)** <= `+30 KB` cap (`HTML +8,304 B`, `JS -2,093 B`, `CSS +5,206 B`, `WebP 0 B`, external CDN `0`).
- Scope / 0-Diff: Only `MacMiniParallaxStage.astro` + surgical mount in `index.astro` (`0-diff` on `global.css`, `seo_audit.py`, `<title>`, `<meta>`, prose, and 38 A8 slots).
- Gates: `npm run check` PASS | `OPSEC p0=0/p1=0/p2=0` | `pytest 191/191` | `node --test 6/6` | `preship` PASS | `UI loop 84/84 (100/100)` | `WebKit 322/322` | `runtime 760/760`.
- Status: Draft PR only (not merged / not deployed).
