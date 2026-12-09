import { v } from "convex/values"
import { vGoogleProfile } from "@convex-dev/auth/methods/google/server"
import { vGithubProfile } from "@convex-dev/auth/methods/github/server"

const vGithubMethod = v.object({ name: v.literal("github"), profile: vGithubProfile })

export const vCreateUserArgs = {
  method: v.union(
    v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }),
    v.object({ name: v.literal("usernamePasskey"), profile: v.object({}) }),
    v.object({ name: v.literal("google"), profile: vGoogleProfile }),
    vGithubMethod
  ),
}

export const vGithubSignInArgs = { method: vGithubMethod, userId: v.id("users") }

export const vPasswordSignInArgs = {
  method: v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }),
  userId: v.id("users"),
}

/** How long after signing in someone can add a passkey. Convex Auth only lets an account that
 * already has a passkey add one, after using it, so an account that signed in with Google or
 * GitHub proves itself by a recent sign-in instead: a stolen session alone can't add one. */
export const passkeyFreshSignInMs = 10 * 60 * 1000

/** Convex Auth's own cap: every passkey goes into every sign-in's list. */
export const maxPasskeys = 20

// The WebAuthn options and responses, as Convex Auth's passkey component sends and takes them.
const vCredential = v.object({
  id: v.string(),
  type: v.literal("public-key"),
  transports: v.optional(v.array(v.string())),
})

export const vCreationOptions = v.object({
  rp: v.object({ id: v.string(), name: v.string() }),
  user: v.object({ id: v.string(), name: v.string(), displayName: v.string() }),
  challenge: v.string(),
  pubKeyCredParams: v.array(v.object({ alg: v.number(), type: v.literal("public-key") })),
  timeout: v.number(),
  excludeCredentials: v.array(vCredential),
  authenticatorSelection: v.object({
    residentKey: v.literal("required"),
    requireResidentKey: v.literal(true),
    userVerification: v.literal("required"),
  }),
  attestation: v.literal("none"),
  extensions: v.object({}),
})

export const vRegistrationResponse = v.object({
  id: v.string(),
  rawId: v.string(),
  response: v.object({
    clientDataJSON: v.string(),
    attestationObject: v.string(),
    transports: v.optional(v.array(v.string())),
  }),
  clientExtensionResults: v.object({}),
  type: v.literal("public-key"),
})

/** Why adding a passkey didn't work, for the account page to say. */
export const vAddPasskeyError = v.union(
  v.literal("SIGN_IN_AGAIN"),
  v.literal("TOO_MANY_PASSKEYS"),
  v.literal("CHALLENGE_EXPIRED"),
  v.literal("PROTOCOL_ERROR")
)
