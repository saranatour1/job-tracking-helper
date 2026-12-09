import { api } from "@/lib/api"
import type { FunctionArgs, FunctionReturnType } from "convex/server"

// The two passkey dialogs Convex Auth's hooks can't run here, since they need a username: adding a
// first passkey, and signing in with no username to type. The browser turns the JSON both ways.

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

// A closed or timed-out dialog is NotAllowedError; a device that already holds a passkey for this
// account says InvalidStateError when making another.
const ask = async <T>(dialog: () => Promise<Credential | null>): Promise<T> => {
  if (typeof globalThis.PublicKeyCredential?.parseCreationOptionsFromJSON !== "function")
    throw new PasskeyError("unsupported")
  try {
    return ((await dialog()) as PublicKeyCredential).toJSON() as T
  } catch (cause) {
    const name = cause instanceof DOMException ? cause.name : ""
    if (name === "NotAllowedError" || name === "AbortError") throw new PasskeyError("cancelled")
    if (name === "InvalidStateError") throw new PasskeyError("alreadyAdded")
    console.error("Passkey failed:", cause)
    throw new PasskeyError("failed")
  }
}

/** Makes a passkey on this device. Only the fields the server takes go back. */
export const createPasskey = async (options: CreationOptions): Promise<RegistrationResponse> => {
  const { id, rawId, response } = await ask<RegistrationResponseJSON>(() =>
    navigator.credentials.create({
      publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
    })
  )
  const { clientDataJSON, attestationObject, transports } = response
  return {
    id,
    rawId,
    response: { clientDataJSON, attestationObject, ...(transports?.length && { transports }) },
    clientExtensionResults: {},
    type: "public-key",
  }
}

/** Asks the browser for one of this site's passkeys. */
export const getPasskey = async (options: RequestOptions): Promise<AuthenticationResponse> => {
  const { id, rawId, response } = await ask<AuthenticationResponseJSON>(() =>
    navigator.credentials.get({
      publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
    })
  )
  const { clientDataJSON, authenticatorData, signature, userHandle } = response
  return {
    id,
    rawId,
    response: { clientDataJSON, authenticatorData, signature, ...(userHandle && { userHandle }) },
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
