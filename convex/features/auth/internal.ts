import { ConvexError, v } from "convex/values"
import { env, internalMutation } from "../../_generated/server"
import { workLog } from "../../lib/log"
import { maxNameLength, UserName } from "../users/validators"
import { vCreateUserArgs, vGithubSignInArgs, vPasswordSignInArgs } from "./validators"

const createUser = internalMutation({
  args: vCreateUserArgs,
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    // Someone who signed in before Convex Auth 2 gets their account back on their first 2.x
    // sign-in, which comes here because the new OAuth tables don't know them yet.
    if (method.name === "github" || method.name === "google") {
      const legacy = await ctx.db
        .query("legacyAccounts")
        .withIndex("by_provider_and_providerAccountId", (q) =>
          q.eq("provider", method.name).eq("providerAccountId", method.profile.id)
        )
        .unique()
      if (legacy) {
        await ctx.db.delete("legacyAccounts", legacy._id)
        if (await ctx.db.get("users", legacy.userId)) return legacy.userId
      }
    }
    // A passkey is added to an account from the account page, so it never makes one. The app
    // doesn't export Convex Auth's passkey sign-up; this holds if that changes.
    if (method.name === "usernamePasskey") {
      throw new ConvexError("Sign in with Google or GitHub first, then add a passkey")
    }
    // Production takes new accounts only from GitHub and Google; passwords are for local dev.
    if (!env.SITE_URL.startsWith("http://localhost") && method.name === "usernamePassword") {
      throw new ConvexError("Sign-ups are closed")
    }
    const userId = await ctx.db.insert(
      "users",
      method.name === "google"
        ? {
            name: method.profile.name,
            // An address Google hasn't verified may not be theirs, and it goes on their applications.
            ...(method.profile.emailVerified && { email: method.profile.email }),
          }
        : {}
    )
    const log = workLog("account.joined", { userId })
    log.set({ provider: method.name, outcome: "joined" })
    log.emit()
    return userId
  },
})

// Runs on every GitHub sign-in, right after createUser on the first. It imports once
// and only fills blanks, so what someone edits or clears later stays that way.
const onGithubSignIn = internalMutation({
  args: vGithubSignInArgs,
  returns: v.null(),
  handler: async (ctx, { method: { profile }, userId }) => {
    const user = await ctx.db.get("users", userId)
    if (!user || user.githubImportedAt) return null
    const { login, name, email, emailVerified, avatarUrl } = profile
    const owner = await ctx.db
      .query("users")
      .withIndex("by_userName", (q) => q.eq("userName", login))
      .first()
    await ctx.db.patch("users", userId, {
      // Profile rejects a longer name, and that would block every later profile save.
      name: user.name || name?.slice(0, maxNameLength),
      email: user.email || (emailVerified ? email : undefined),
      userName: user.userName || (!owner && UserName.allows(login) ? login : undefined),
      github: user.github || login,
      avatarUrl,
      githubImportedAt: Date.now(),
    })
    return null
  },
})

// Runs on every password sign-in and sign-up. Production signs in with GitHub only, so the server
// refuses passwords there too, not just the hidden form; local dev keeps them for testing.
const onPasswordSignIn = internalMutation({
  args: vPasswordSignInArgs,
  returns: v.null(),
  handler: async () => {
    if (!env.SITE_URL.startsWith("http://localhost"))
      throw new ConvexError("Password sign-in is only for local development")
    return null
  },
})

export const internalApi = { createUser, onGithubSignIn, onPasswordSignIn }
