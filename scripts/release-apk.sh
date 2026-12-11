#!/usr/bin/env bash
# Builds the signed release APK and publishes it as a GitHub release.
# Usage: scripts/release-apk.sh v0.1.0 [--prerelease]   (the tag must match "version" in app/app.json)
set -euo pipefail

tag=${1:?usage: scripts/release-apk.sh vX.Y.Z [--prerelease]}
shift
root=$(cd "$(dirname "$0")/.." && pwd)
app=$root/app
sdk=${ANDROID_HOME:-$HOME/Library/Android/sdk}
fail() { echo "release-apk: $*" >&2; exit 1; }

version=$(node -p "require('$app/app.json').expo.version")
[ "$tag" = "v$version" ] || fail "tag $tag does not match app.json version $version"
[ -z "$(git -C "$root" status --porcelain)" ] || fail "commit or stash your changes first"
[ -f "$app/google-services.json" ] || fail "app/google-services.json is missing (push notifications)"
for p in STORE_FILE STORE_PASSWORD KEY_ALIAS KEY_PASSWORD; do
  grep -q "^TAILSEEK_UPLOAD_$p=" "$HOME/.gradle/gradle.properties" 2>/dev/null ||
    fail "TAILSEEK_UPLOAD_$p is not in ~/.gradle/gradle.properties"
done

cd "$app"
# Prebuild loads only the development env files, and app.config.ts takes the App Link host from the API URL.
set -a; . ./.env.production; set +a
# A release is always mainnet; the shell env wins over app/.env* when gradle bundles the JS.
export EXPO_PUBLIC_SOLANA_CLUSTER=mainnet
ANDROID_HOME=$sdk npx expo prebuild -p android --clean --no-install
(cd android && ANDROID_HOME=$sdk ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a)

apk=$app/android/app/build/outputs/apk/release/app-release.apk
apksigner=$(ls -d "$sdk"/build-tools/* | tail -1)/apksigner
# A missing key silently falls back to debug signing; never publish that.
"$apksigner" verify --print-certs "$apk" | grep -q "CN=Android Debug" && fail "the APK is signed with the debug key"

out=$(mktemp -d)/tailseek.apk
cp "$apk" "$out"
# gh takes the repo from the checkout's remote, so the script survives a repo transfer.
gh release create "$tag" "$out" --target "$(git -C "$root" rev-parse HEAD)" \
  --title "Tailseek $tag" --generate-notes "$@"
