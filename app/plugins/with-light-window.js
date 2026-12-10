const { AndroidConfig, withAndroidStyles } = require('@expo/config-plugins')

/**
 * The app is light only, but AppTheme is DayNight, so a phone in dark mode paints the window black: it shows under
 * the gesture bar and on a cold start. Give the window the app's background instead.
 */
module.exports = function withLightWindow(config) {
  return withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:windowBackground',
      value: '@color/splashscreen_background',
    })
    return c
  })
}
