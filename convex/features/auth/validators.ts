import { v } from "convex/values"
import { vGoogleProfile } from "@convex-dev/auth/methods/google/server"
import { vGithubProfile } from "@convex-dev/auth/methods/github/server"

const vGithubMethod = v.object({ name: v.literal("github"), profile: vGithubProfile })

export const vCreateUserArgs = {
  method: v.union(
    v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }),
    v.object({ name: v.literal("google"), profile: vGoogleProfile }),
    vGithubMethod
  ),
}

export const vGithubSignInArgs = { method: vGithubMethod, userId: v.id("users") }

export const vPasswordSignInArgs = {
  method: v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }),
  userId: v.id("users"),
}
