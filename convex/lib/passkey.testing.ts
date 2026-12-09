// Tests only: the second dot in this file's name keeps Convex from deploying it.
// A software authenticator: it makes and uses one ES256 passkey the way a browser would, so tests
// run Convex Auth's real WebAuthn checks instead of mocking them.

const encoder = new TextEncoder()

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const sha256 = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))

// Just enough CBOR for an attestation object and a COSE key.
type Cbor = number | string | Uint8Array | Map<Cbor, Cbor>
const head = (major: number, length: number) =>
  length < 24
    ? new Uint8Array([(major << 5) | length])
    : length < 256
      ? new Uint8Array([(major << 5) | 24, length])
      : new Uint8Array([(major << 5) | 25, length >> 8, length & 255])
const cbor = (value: Cbor): Uint8Array => {
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value)
  if (typeof value === "string") {
    const bytes = encoder.encode(value)
    return concat(head(3, bytes.length), bytes)
  }
  if (value instanceof Uint8Array) return concat(head(2, value.length), value)
  return concat(head(5, value.size), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v)]))
}

// WebCrypto signs ECDSA as r || s; WebAuthn sends it DER-encoded.
const derInteger = (bytes: Uint8Array) => {
  let i = 0
  while (i < bytes.length - 1 && bytes[i] === 0) i++
  const trimmed = bytes.slice(i)
  const body = (trimmed[0] ?? 0) & 0x80 ? concat(new Uint8Array([0]), trimmed) : trimmed
  return concat(new Uint8Array([0x02, body.length]), body)
}
const der = (raw: Uint8Array) => {
  const body = concat(derInteger(raw.slice(0, 32)), derInteger(raw.slice(32)))
  return concat(new Uint8Array([0x30, body.length]), body)
}

const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))

/** One passkey on a device, for the site at `origin`. */
export const fakeAuthenticator = async (origin: string) => {
  const rpIdHash = await sha256(encoder.encode(new URL(origin).hostname))
  const keys = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair
  const credentialId = crypto.getRandomValues(new Uint8Array(16))
  let userHandle: string | undefined
  let counter = 0
  // User present and user verified; AT marks attested credential data.
  const flags = (attested: boolean) => new Uint8Array([0x01 | 0x04 | (attested ? 0x40 : 0)])
  const signCount = () => new Uint8Array([0, 0, 0, ++counter])
  const clientData = (type: string, challenge: string) =>
    encoder.encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }))

  return {
    /** What `navigator.credentials.create()` and `toJSON()` give for these options. */
    create: async (options: { challenge: string; user: { id: string } }) => {
      userHandle = options.user.id
      const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey)
      const coseKey = new Map<Cbor, Cbor>([
        [1, 2], // EC2
        [3, -7], // ES256
        [-1, 1], // P-256
        [-2, fromBase64Url(jwk.x!)],
        [-3, fromBase64Url(jwk.y!)],
      ])
      const authData = concat(
        rpIdHash,
        flags(true),
        signCount(),
        new Uint8Array(16), // no AAGUID
        new Uint8Array([0, credentialId.length]),
        credentialId,
        cbor(coseKey)
      )
      const attestationObject = cbor(
        new Map<Cbor, Cbor>([
          ["fmt", "none"],
          ["attStmt", new Map()],
          ["authData", authData],
        ])
      )
      return {
        id: toBase64Url(credentialId),
        rawId: toBase64Url(credentialId),
        response: {
          clientDataJSON: toBase64Url(clientData("webauthn.create", options.challenge)),
          attestationObject: toBase64Url(attestationObject),
          transports: ["internal"],
        },
        clientExtensionResults: {},
        type: "public-key" as const,
      }
    },
    /** What `navigator.credentials.get()` and `toJSON()` give for these options. */
    get: async (options: { challenge: string }) => {
      const authData = concat(rpIdHash, flags(false), signCount())
      const clientDataJSON = clientData("webauthn.get", options.challenge)
      const signed = concat(authData, await sha256(clientDataJSON))
      const signature = new Uint8Array(
        await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, signed)
      )
      return {
        id: toBase64Url(credentialId),
        rawId: toBase64Url(credentialId),
        response: {
          clientDataJSON: toBase64Url(clientDataJSON),
          authenticatorData: toBase64Url(authData),
          signature: toBase64Url(der(signature)),
          ...(userHandle && { userHandle }),
        },
        clientExtensionResults: {},
        type: "public-key" as const,
      }
    },
  }
}
