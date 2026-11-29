import { defineTable } from "convex/server"
import { v } from "convex/values"

// GitHub and Google sign-ins from before Convex Auth 2, copied from its old accounts table, so a
// returning user's first 2.x sign-in finds their account instead of making an empty one.
export const legacyAccountsTable = defineTable({
  provider: v.union(v.literal("github"), v.literal("google")),
  providerAccountId: v.string(),
  userId: v.id("users"),
}).index("by_provider_and_providerAccountId", ["provider", "providerAccountId"])
