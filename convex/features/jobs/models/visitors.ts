import { defineTable } from "convex/server"
import { v } from "convex/values"

// A browser that searched Jobs without an account, by the random key it keeps.
// shortcut: rows are never swept, like the anonymous users they replace. Add a sweep if this grows.
export const visitorsTable = defineTable({ key: v.string(), allowedSearch: v.string() }).index(
  "by_key",
  ["key"]
)
