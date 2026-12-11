const { withAppBuildGradle } = require('@expo/config-plugins')

const MARKER = '// tailseek-release-signing'
const PROPS = ['STORE_FILE', 'STORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD'].map((p) => `TAILSEEK_UPLOAD_${p}`)

const RELEASE_CONFIG = `
        ${MARKER}
        if (${PROPS.map((p) => `findProperty('${p}')`).join(' && ')}) {
            release {
                storeFile file(findProperty('${PROPS[0]}'))
                storePassword findProperty('${PROPS[1]}')
                keyAlias findProperty('${PROPS[2]}')
                keyPassword findProperty('${PROPS[3]}')
            }
        }`

/** Without the TAILSEEK_UPLOAD_* properties the template's debug signing stays, so a dev build needs no key. */
function addReleaseSigning(contents) {
  if (contents.includes(MARKER)) return contents
  const withConfig = contents.replace(/(signingConfigs \{\s*debug \{[^}]*\})/, `$1${RELEASE_CONFIG}`)
  const withUse = withConfig.replace(
    /(release \{[^}]*?)signingConfig signingConfigs\.debug/,
    "$1signingConfig signingConfigs.findByName('release') ?: signingConfigs.debug",
  )
  if (withUse === contents || !withUse.includes(MARKER) || !withUse.includes("findByName('release')")) {
    throw new Error('with-release-signing: build.gradle template changed, update the plugin.')
  }
  return withUse
}

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    c.modResults.contents = addReleaseSigning(c.modResults.contents)
    return c
  })
