# Tailseek Mobile

React Native (Expo SDK 58) app for the Solana Mobile Seeker. Android only.

## Requirements

- Node 22+
- Android Studio with the SDK, `ANDROID_HOME` set, and `platform-tools` on `PATH`
- A Seeker, or an Android emulator with a Mobile Wallet Adapter wallet installed

## Run

```bash
cp .env.example .env
npm install
npm run android    # builds the development client and installs it
npm start          # afterwards: Metro only
```

The app does not open in Expo Go: Mobile Wallet Adapter is a native module.

## Check

```bash
npm run check      # lint, typecheck, unit tests, Android bundle
```

CI (`.github/workflows/main.yml`) runs the same on every push to a branch other than `main`.

## Build an APK

```bash
eas build --platform android --profile preview
```

`development` and `preview` build the dev variant (`io.monklabs.tailseek.dev`), which installs beside the release app.

## Layout

Dependencies point inward: `presentation → domain ← data`. Only `core/container.ts` sees all three.

```
src/
  app/           expo-router routes
  core/          container.ts (composition root), cluster.ts (env → chain)
  domain/        entities, repository interfaces, use cases
  data/          repositories that satisfy the domain interfaces
  presentation/  components, hooks, lib
  services/      wallet provider, query client
  constants/     theme tokens
```
