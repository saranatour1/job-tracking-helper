import { v } from "convex/values"
import { components } from "../../_generated/api"
import type { Id } from "../../_generated/dataModel"
import { env, type MutationCtx } from "../../_generated/server"
import { authedMutation } from "../../lib/functions"
import {
  maxPasskeys,
  passkeyFreshSignInMs,
  vAddPasskeyError,
  vCreationOptions,
  vRegistrationResponse,
} from "./validators"

// Passkeys belong to this site's domain, so one made on a preview or local copy won't work here.
const site = new URL(env.SITE_URL)
export const passkeySite = {
  rpId: site.hostname,
  origin: site.origin,
  rpName: "Job Tracking Helper",
}

// Convex Auth's own values: its supported key types (ES256, RS256), and a browser timeout a minute
// under the challenge's 10-minute life, so a slow person sees the browser give up first.
const algorithms = [-7, -257]
const ceremonyTimeoutMs = 9 * 60 * 1000

const toBase64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")

/** Whether this request's session started within `passkeyFreshSignInMs`. */
const signedInRecently = async (ctx: MutationCtx, userId: Id<"users">) => {
  const identity = await ctx.auth.getUserIdentity()
  if (!identity) return false
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId })
  const session = sessions.find((s) => s.sessionId === identity.subject)
  return session !== undefined && Date.now() - session.creationTime <= passkeyFreshSignInMs
}

const passkeyCount = async (ctx: MutationCtx, userId: Id<"users">) =>
  (await ctx.runQuery(components.authPasskey.registration.listPasskeys, { userId })).length

const addError = v.object({ success: v.literal(false), error: vAddPasskeyError })

/** Starts adding a passkey: the options for the browser's create call. */
const startAddPasskey = authedMutation({
  args: {},
  returns: v.union(v.object({ success: v.literal(true), options: vCreationOptions }), addError),
  handler: async (ctx) => {
    if (!(await signedInRecently(ctx, ctx.userId)))
      return { success: false as const, error: "SIGN_IN_AGAIN" as const }
    if ((await passkeyCount(ctx, ctx.userId)) >= maxPasskeys)
      return { success: false as const, error: "TOO_MANY_PASSKEYS" as const }
    const { challenge, userHandle, excludeCredentials } = await ctx.runMutation(
      components.authPasskey.registration.startRegistrationForExistingUser,
      { verifiedUserId: ctx.userId }
    )
    const user = await ctx.db.get("users", ctx.userId)
    // What the browser's passkey list calls this account.
    const label = user?.email || user?.userName || user?.name || passkeySite.rpName
    return {
      success: true as const,
      options: {
        rp: { id: passkeySite.rpId, name: passkeySite.rpName },
        user: { id: toBase64Url(userHandle), name: label, displayName: user?.name || label },
        challenge: toBase64Url(challenge),
        pubKeyCredParams: algorithms.map((alg) => ({ alg, type: "public-key" as const })),
        timeout: ceremonyTimeoutMs,
        // The authenticator refuses to make a second passkey for an account it already holds.
        excludeCredentials: excludeCredentials.map(({ id, transports }) => ({
          id: toBase64Url(id),
          type: "public-key" as const,
          ...(transports && { transports }),
        })),
        authenticatorSelection: {
          residentKey: "required" as const,
          requireResidentKey: true as const,
          userVerification: "required" as const,
        },
        attestation: "none" as const,
        extensions: {},
      },
    }
  },
})

/** Checks the browser's new passkey and saves it to the account. */
const finishAddPasskey = authedMutation({
  args: { response: vRegistrationResponse },
  returns: v.union(v.object({ success: v.literal(true) }), addError),
  handler: async (ctx, { response }) => {
    // Checked again: the session may have been signed out or swapped since the start.
    if (!(await signedInRecently(ctx, ctx.userId)))
      return { success: false as const, error: "SIGN_IN_AGAIN" as const }
    if ((await passkeyCount(ctx, ctx.userId)) >= maxPasskeys)
      return { success: false as const, error: "TOO_MANY_PASSKEYS" as const }
    // shortcut: Convex Auth 2.1 only adds a passkey after the person uses one they already have,
    // so accounts from Google or GitHub could never add a first. This calls its component directly,
    // with the user checked above. It still verifies the response and that the challenge is this
    // user's. Move to its own flow once Convex Auth lets other sign-ins add one.
    const result = await ctx.runMutation(
      components.authPasskey.registration._internal_dangerous_finishRegistrationForExistingUser,
      {
        expectedRpId: passkeySite.rpId,
        expectedOrigin: passkeySite.origin,
        verifiedUserId: ctx.userId,
        response,
      }
    )
    if (!result.success) {
      const { error } = result.userError
      return {
        success: false as const,
        error: error === "CHALLENGE_EXPIRED" ? error : ("PROTOCOL_ERROR" as const),
      }
    }
    return { success: true as const }
  },
})

/** Removes one of the signed-in person's passkeys. Google or GitHub still signs them in. */
const removePasskey = authedMutation({
  args: { passkeyId: v.string() },
  returns: v.null(),
  handler: async (ctx, { passkeyId }) => {
    await ctx.runMutation(components.authPasskey.registration.deletePasskey, {
      userId: ctx.userId,
      passkeyId,
    })
    return null
  },
})

export const passkeysApi = { startAddPasskey, finishAddPasskey, removePasskey }
