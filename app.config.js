import { existsSync, readFileSync } from 'fs';

export const missingRequiredEnv = (env = process.env, examplePath = '.env.example') => {
  if (!existsSync(examplePath)) return [];

  return readFileSync(examplePath, 'utf8')
    .split('\n')
    .filter((line) => !/#\s*optional/i.test(line))
    .map((line) => /^\s*([A-Z][A-Z0-9_]*)\s*=/.exec(line)?.[1])
    .filter((key) => key && !env[key]);
};

const DEV_VARIANT = {
  name: 'Tailseek Dev',
  scheme: 'tailseek-dev',
  package: 'io.monklabs.tailseek.dev',
};

export default ({ config }) => {
  const isDevVariant = process.env.APP_VARIANT === 'dev';

  if (process.env.EAS_BUILD === 'true') {
    const missing = missingRequiredEnv();
    if (missing.length > 0) {
      throw new Error(
        `Missing from the EAS environment: ${missing.join(', ')}. .env.example lists these as ` +
          'required. Add each with `eas env:create`, or tag the line `# optional`.',
      );
    }
  }

  return {
    ...config,
    name: isDevVariant ? DEV_VARIANT.name : config.name,
    scheme: isDevVariant ? DEV_VARIANT.scheme : config.scheme,
    android: {
      ...config.android,
      package: isDevVariant ? DEV_VARIANT.package : config.android.package,
    },
  };
};
