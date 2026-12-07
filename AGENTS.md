# AGENTS.md

Rules for anyone, human or agent, writing code in this repo.

## What this is

Tailseek, a React Native (Expo) app for the Solana Mobile Seeker. Android only: the wallet is reached through Mobile Wallet Adapter, which needs a native module, so the app runs in a development build and never in Expo Go.

Specs, plans and decisions live in the `hackathon-brain` vault under `projects/tailseek/`, not in this repo.

## Layers

Dependencies point inward: `presentation → domain ← data`. Only `core/container.ts` sees all three.

```
src/
  app/           expo-router routes; a route file composes, it holds no logic
  core/          container.ts (composition root), cluster.ts (env → chain)
  domain/        entities, repository interfaces, use cases; no React, no SDK imports
  data/          repositories that satisfy the domain interfaces
  presentation/  components, hooks, lib (pure helpers)
  services/      SDK wiring that must live in React: wallet provider, query client
  constants/     theme tokens
```

- A new feature goes: entity → repository interface → use case → repository in `data/` → wire in `core/container.ts` → hook in `presentation/hooks` → screen.
- A screen reads data through a hook, a hook through `container`. Neither imports from `data/`.
- Signing goes through `useMobileWallet()`. Reads go through a repository, so they work without a wallet session.
- Imports use `@/…`. A test imports by relative path with the `.ts` extension, because Node runs it directly.

## Checks

`npm run check` runs what CI runs: lint, typecheck, unit tests, Android bundle. A logic helper gets a `*.test.ts` beside it, on Node's own runner, with no framework.

## Environment

`.env.example` is the list of keys a build needs. `app.config.js` refuses an EAS build when a key not tagged `# optional` is missing, so a key added there is added to EAS in the same PR. Every `EXPO_PUBLIC_*` value is readable in the bundle.

## Colours and spacing

Take them from `src/constants/theme.ts`. A raw hex value in a component is a missing token.

## Performance on Android

The Seeker is an Android phone, and on Android Reanimated runs its frames on the main thread. These rules were measured on another app of ours and carried over.

- A loop that never ends (spinner, shimmer, pulse) uses React Native `Animated` with `useNativeDriver: true`, on `transform` and `opacity` only. Reanimated is for one-shot transitions and gestures.
- Never animate `width`, `height`, `top`, `left`, `margin`, `padding` or `flex`.
- A loop stops when its screen is blurred, the app is in the background, or Reduce Motion is on.
- No `react-native-svg`, mask, `MaskedView` or `BlurView` in a list row or in anything that redraws while animating.
- A remote image uses `expo-image` with `cachePolicy="memory-disk"`, and `recyclingKey` in a list.
- A long list uses FlashList with memoized rows, pages by cursor on `onEndReached`, and has no "Show more" button.
