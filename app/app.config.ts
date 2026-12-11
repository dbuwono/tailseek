import type { ConfigContext, ExpoConfig } from 'expo/config'

/** Room links on the API host open the app as verified App Links; an http API (a dev build) keeps only `tailseek://`. */
export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const app = config as ExpoConfig
  const api = process.env.EXPO_PUBLIC_API_URL
  if (!api?.startsWith('https://')) return app
  return {
    ...app,
    android: {
      ...app.android,
      intentFilters: [
        ...(app.android?.intentFilters ?? []),
        {
          action: 'VIEW',
          autoVerify: true,
          category: ['BROWSABLE', 'DEFAULT'],
          data: [{ host: new URL(api).hostname, pathPrefix: '/r/', scheme: 'https' }],
        },
      ],
    },
  }
}
