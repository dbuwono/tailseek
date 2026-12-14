import type { SignInOutputBody } from '@tailseek/sdk'

const BASE64 = /^[A-Za-z0-9+/_-]+={0,2}$/

/** Decode base64 because Wallet UI sometimes exposes the encoded text as bytes; MWA's sign-in fallback uses unpadded base64url. */
function realBytes(bytes: Uint8Array): number[] {
  const text = String.fromCharCode(...bytes)
  if (text.length % 4 === 1 || !BASE64.test(text)) return Array.from(bytes)
  const standard = text
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(text.length / 4) * 4, '=')
  return Array.from(atob(standard), (c) => c.charCodeAt(0))
}

export function serializeSignInOutput(output: { signature: Uint8Array; signedMessage: Uint8Array }): SignInOutputBody {
  return { signature: realBytes(output.signature), signedMessage: realBytes(output.signedMessage) }
}
