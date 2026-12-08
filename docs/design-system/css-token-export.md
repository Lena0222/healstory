# Healstory browser-preview CSS tokens

2026-11-06 · Figma token export · Project-local stylesheet

## Source and scope

- Figma source: [Typography and token frame 198:4836](https://www.figma.com/design/kvrcoRrzltyqL7tgGW6K41/Healstory-Design-System?node-id=198-4836).
- Figma MCP `get_variable_defs` supplied the frame's color, spacing, shape, category-color, and typography definitions. The existing `src/design-system/figma-tokens.json` supplies the complete Light/Dark color sets and the full exported typography ramp.
- `src/app/globals.css` is Healstory-only. Its `@theme static` block exposes Tailwind v4-compatible tokens; the matching `:root` declarations and `.type-*` classes also work in the current plain-CSS browser preview.
- Figma spacing values are retained as pixel values (for example, `spacing/md` is `12px`). Typography classes group Figma size, weight, and line height.
- The stylesheet is loaded only by the browser preview. The Android app uses React Native and `src/native/theme.ts`; CSS tokens and a CSS CDN font do not change the native app.
- Pretendard variable webfont is loaded from the official project's recommended jsDelivr URL. Native font registration and device-level font verification remain separate work.

## Synchronization

This is a static export, not automatic Figma synchronization. After token changes, re-read Figma definitions and update this stylesheet and `figma-tokens.json` together. Do not replace values with guessed colors or spacing.

Typography classes follow `.type-{group}-{size}`, such as `.type-body-large` or `.type-display-medium`.
