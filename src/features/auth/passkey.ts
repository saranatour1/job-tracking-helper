import { api } from "@/lib/api"
import type { FunctionArgs, FunctionReturnType } from "convex/server"

// The browser's passkey calls, with the base64url JSON that Convex Auth sends and takes. This uses
// the WebAuthn API directly: Convex Auth's own browser helpers only come inside hooks built for
// accounts that sign in with passkeys alone.

type CreationOptions = Extract<
  FunctionReturnType<typeof api.auth.startAddPasskey>,
  { success: true }
>["options"]
type RequestOptions = FunctionReturnType<typeof api.auth.startSignInWithPasskey>["options"]
type RegistrationResponse = FunctionArgs<typeof api.auth.finishAddPasskey>["response"]
type AuthenticationResponse = FunctionArgs<typeof api.auth.finishSignInWithPasskey>["response"]

/** Why the browser's part didn't finish, for the page to say. */
export class PasskeyError extends Error {
  constructor(readonly reason: "unsupported" | "cancelled" | "alreadyAdded" | "failed") {
    super(reason)
  }
}

const toBytes = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))

const toText = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")

const credentials = (list: { id: string; type: "public-key"; transports?: string[] }[]) =>
  list.map(({ id, type, transports }) => ({
    id: toBytes(id),
    type,
    ...(transports && { transports: transports as AuthenticatorTransport[] }),
  }))

const supported = () =>
  typeof window !== "undefined" && "PublicKeyCredential" in window && window.isSecureContext

// A closed or timed-out dialog is NotAllowedError; a device that already holds a passkey for this
// account says InvalidStateError when making another.
const reasonOf = (cause: unknown): PasskeyError => {
  const name = cause instanceof Error || cause instanceof DOMException ? cause.name : ""
  if (name === "NotAllowedError" || name === "AbortError") return new PasskeyError("cancelled")
  if (name === "InvalidStateError") return new PasskeyError("alreadyAdded")
  console.error("Passkey failed:", cause)
  return new PasskeyError("failed")
}

/** Makes a passkey on this device. */
export const createPasskey = async (options: CreationOptions): Promise<RegistrationResponse> => {
  if (!supported()) throw new PasskeyError("unsupported")
  let credential: PublicKeyCredential
  try {
    credential = (await navigator.credentials.create({
      publicKey: {
        ...options,
        challenge: toBytes(options.challenge),
        user: { ...options.user, id: toBytes(options.user.id) },
        excludeCredentials: credentials(options.excludeCredentials),
      },
    })) as PublicKeyCredential
  } catch (cause) {
    throw reasonOf(cause)
  }
  const response = credential.response as AuthenticatorAttestationResponse
  const transports = response.getTransports?.()
  return {
    id: credential.id,
    rawId: toText(credential.rawId),
    response: {
      clientDataJSON: toText(response.clientDataJSON),
      attestationObject: toText(response.attestationObject),
      ...(transports?.length && { transports }),
    },
    clientExtensionResults: {},
    type: "public-key",
  }
}

/** Asks the browser for one of this site's passkeys. */
export const getPasskey = async (options: RequestOptions): Promise<AuthenticationResponse> => {
  if (!supported()) throw new PasskeyError("unsupported")
  let credential: PublicKeyCredential
  try {
    credential = (await navigator.credentials.get({
      publicKey: {
        ...options,
        challenge: toBytes(options.challenge),
        allowCredentials: credentials(options.allowCredentials),
      },
    })) as PublicKeyCredential
  } catch (cause) {
    throw reasonOf(cause)
  }
  const response = credential.response as AuthenticatorAssertionResponse
  return {
    id: credential.id,
    rawId: toText(credential.rawId),
    response: {
      clientDataJSON: toText(response.clientDataJSON),
      authenticatorData: toText(response.authenticatorData),
      signature: toText(response.signature),
      ...(response.userHandle && { userHandle: toText(response.userHandle) }),
    },
    clientExtensionResults: {},
    type: "public-key",
  }
}

export const passkeyMessages = {
  unsupported: "This browser can't use passkeys.",
  cancelled: "The passkey request was closed before it finished.",
  alreadyAdded: "This device already has a passkey for your account.",
  failed: "Something went wrong with the passkey. Try again.",
} satisfies Record<PasskeyError["reason"], string>
