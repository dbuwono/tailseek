import assert from 'node:assert/strict'
import test from 'node:test'

import { serializeSignInOutput } from './serialize-sign-in-output.ts'

const enc = (s: string) => new TextEncoder().encode(s)
const message = 'localhost:8787 wants you to sign in with your Solana account:\n7xKp\n\nSign in to Tailseek'
const signature = Uint8Array.from({ length: 64 }, (_, i) => (i * 37) % 256)

test('raw bytes pass through: a 64-byte signature stays 64 numbers', () => {
  const body = serializeSignInOutput({ signature, signedMessage: enc(message) })
  assert.deepEqual(body.signature, Array.from(signature))
  assert.deepEqual(body.signedMessage, Array.from(enc(message)))
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(body)))
})

test('base64 text bytes (what wallet-ui hands over for MWA) are decoded to the real bytes', () => {
  const body = serializeSignInOutput({
    signature: enc(Buffer.from(signature).toString('base64')),
    signedMessage: enc(Buffer.from(message).toString('base64')),
  })
  assert.equal(body.signature.length, 64)
  assert.deepEqual(body.signature, Array.from(signature))
  assert.equal(Buffer.from(body.signedMessage).toString(), message)
})

test('Seeker Connect hands over decoded bytes with its address: they pass through as they are', () => {
  const output = { address: '7xKp', publicKey: new Uint8Array(32), signature, signedMessage: enc(message) }
  assert.deepEqual(serializeSignInOutput(output), {
    signature: Array.from(signature),
    signedMessage: Array.from(enc(message)),
  })
})

test("unpadded base64url text (MWA's sign-in fallback) is decoded to the real bytes", () => {
  const unpadded = `${message} `
  assert.notEqual(Buffer.from(unpadded).toString('base64url').length % 4, 0)
  const body = serializeSignInOutput({ signature, signedMessage: enc(Buffer.from(unpadded).toString('base64url')) })
  assert.equal(Buffer.from(body.signedMessage).toString(), unpadded)
})
