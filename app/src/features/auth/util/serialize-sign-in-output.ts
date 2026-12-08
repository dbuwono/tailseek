import type { SignInOutputBody } from '@tailseek/sdk'

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/**
 * MWA returns the signature and the signed message as base64 text, and @wallet-ui/react-native-kit (4.4) turns that
 * text into bytes with TextEncoder instead of decoding it. So the bytes we get are often the base64 characters. Decode
 * them when they read as base64; raw bytes (a binary signature, a SIWS message with spaces) never do. Ceiling: base64url
 * or unpadded base64 from another wallet is not decoded (the backend then answers 400). Delete this once wallet-ui
 * decodes base64 itself.
 */
function realBytes(bytes: Uint8Array): number[] {
  const text = String.fromCharCode(...bytes)
  if (text.length % 4 === 0 && BASE64.test(text)) return Array.from(atob(text), (c) => c.charCodeAt(0))
  return Array.from(bytes)
}

/** The wallet `signIn` result as JSON for `POST /auth/verify`: byte arrays become number arrays. */
export function serializeSignInOutput(output: { signature: Uint8Array; signedMessage: Uint8Array }): SignInOutputBody {
  return { signature: realBytes(output.signature), signedMessage: realBytes(output.signedMessage) }
}
