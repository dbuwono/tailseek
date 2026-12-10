const { withMainApplication } = require('@expo/config-plugins')

const MARKER = '// tailseek-http-ping'

/**
 * OkHttp keeps one HTTP/2 connection per host. When the proxy drops it while the app sits idle, the next request
 * waits on the dead socket until the fetch times out. A ping every 15 s finds a dead connection and fails it fast,
 * so the request goes out on a fresh one.
 */
module.exports = function withHttpPing(config) {
  return withMainApplication(config, (c) => {
    let src = c.modResults.contents
    if (src.includes(MARKER)) return c
    src = src.replace(
      'import android.app.Application',
      'import android.app.Application\nimport com.facebook.react.modules.network.OkHttpClientProvider\nimport java.util.concurrent.TimeUnit',
    )
    src = src.replace(
      'super.onCreate()',
      `super.onCreate()\n    ${MARKER}\n    OkHttpClientProvider.setOkHttpClientFactory {\n      OkHttpClientProvider.createClientBuilder(applicationContext).pingInterval(15, TimeUnit.SECONDS).build()\n    }`,
    )
    c.modResults.contents = src
    return c
  })
}
