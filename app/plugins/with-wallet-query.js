const { withAndroidManifest } = require('@expo/config-plugins')

const WALLET = 'com.solanamobile.wallet'

/** Android 11+ hides other apps unless the manifest names them: Buy opens the Seeker Wallet by its package. */
module.exports = function withWalletQuery(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest
    const queries = (manifest.queries ??= [{}])
    const q = queries[0]
    q.package ??= []
    if (!q.package.some((p) => p.$['android:name'] === WALLET)) q.package.push({ $: { 'android:name': WALLET } })
    return c
  })
}
