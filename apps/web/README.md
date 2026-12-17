# Imperial Biryani: customer website (UI preview)

React 19 + Vite single-page site for Imperial Biryani: menu and ordering, cart and checkout, live order
tracking, accounts with returning-customer recognition, table and banquet bookings, Crown Club points,
and the **Imperial Assistant** chat. Built by Solvagence.

## Scripts

| Command          | What it does                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------- |
| `npm run dev`    | Local dev server                                                                             |
| `npm run build`  | Production build to `dist/`, then `scripts/harden.mjs` (obfuscation + offline-openable HTML) |
| `npm run check`  | Quality gate: oxlint (correctness, React hooks, jsx-a11y, no-undef) + Prettier check         |
| `npm run format` | Format all source with Prettier                                                              |

## Structure

```
src/
  App.jsx              state orchestration, routing by #hash, actions
  main.jsx             entry
  styles.css           design system (Emerald, Ivory & Champagne)
  content/             data.js (menu, rules), i18n.js (EN/HI/BN/UR), legal.js (policy drafts)
  lib/                 utils.js (pure helpers, storage), hooks.js
  components/          ui.jsx (shared UI, accessible Overlay), layout.jsx (header, footer, consent)
  sections/            page sections: Hero, Signatures, Menu, Ritual, Offers, Floors, Info
  overlays/            dialogs: DishModal, Cart, Checkout, Track, Account, Auth, Reserve, Legal
  assistant/           Assistant.jsx (chat UI) and engine.js (intent + multi-turn engine)
scripts/harden.mjs     post-build hardening
deploy/                production security headers
```

## Quality and compliance

- Accessibility: WCAG 2.2 AA, verified with axe-core on every screen, mobile and Urdu (RTL).
- Lint: zero warnings, no suppression comments. Formatting: Prettier.
- No source maps shipped; bundle minified and obfuscated. Obfuscation is a deterrent, not encryption:
  no secret, key or pricing authority may live in front-end code. In production, prices, OTP,
  payments, orders and the assistant's AI model run server-side.
- Preview uses browser storage only and a demo OTP (123456); `noindex` is set until launch.
- Policy texts in `content/legal.js` are drafts: complete all `[bracketed]` fields and obtain legal review.
