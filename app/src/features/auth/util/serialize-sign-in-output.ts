import type { SignInOutputBody } from '@tailseek/sdk'

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/** Decode base64 because Wallet UI sometimes exposes the encoded text as bytes. */
function realBytes(bytes: Uint8Array): number[] {
  const text = String.fromCharCode(...bytes)
  if (text.length % 4 === 0 && BASE64.test(text)) return Array.from(atob(text), (c) => c.charCodeAt(0))
  return Array.from(bytes)
}

export function serializeSignInOutput(output: { signature: Uint8Array; signedMessage: Uint8Array }): SignInOutputBody {
  return { signature: realBytes(output.signature), signedMessage: realBytes(output.signedMessage) }
}
