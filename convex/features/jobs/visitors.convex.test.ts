// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test"
import { convexTest } from "convex-test"
import { describe, expect, it } from "vite-plus/test"

import { api } from "../../_generated/api"
import schema from "../../schema"

const modules = import.meta.glob(["../../**/*.ts", "!../../**/*.test.ts"])
const visitor = "0b6f3a52-5d0e-4d8a-9f0e-2f4c1b7a9e11"

const setup = () => {
  const t = convexTest(schema, modules)
  rateLimiter.register(t)
  return t
}

describe("visitor searches", () => {
  it("get 10 a day per browser, and repeating one costs nothing", async () => {
    const t = setup()
    for (let n = 1; n <= 10; n++) {
      await t.mutation(api.api.jobs.allowSearch, { visitor, q: `search ${n}` })
      await t.mutation(api.api.jobs.allowSearch, { visitor, q: `search ${n}` })
    }
    await expect(t.mutation(api.api.jobs.allowSearch, { visitor, q: "one more" })).rejects.toThrow(
      "That's 10 searches today"
    )
    expect(await t.query(api.api.jobs.visitorSearch, { visitor })).toBe("search 10")
  })

  it("refuse a key this app didn't make", async () => {
    const t = setup()
    await expect(
      t.mutation(api.api.jobs.allowSearch, { visitor: "x", q: "pilot" })
    ).rejects.toThrow("Reload the page")
  })

  it("only search for what that browser spent a search on", async () => {
    const t = setup()
    await t.run(async (ctx) => {
      const boardId = await ctx.db.insert("jobBoards", {
        kind: "lever",
        slug: "hooli",
        company: "Hooli",
        addedAt: 0,
        jobs: 2,
      })
      for (const [n, text] of ["gardener", "pilot"].entries())
        await ctx.db.insert("jobs", {
          boardId,
          urlKey: text,
          url: `https://jobs.lever.co/hooli/${text}`,
          title: text,
          company: "Hooli",
          location: "",
          remote: false,
          postedAt: n,
          seenAt: n,
          text,
        })
    })
    const titles = async (q: string, key?: string) =>
      (
        await t.query(api.api.jobs.search, {
          q,
          ...(key && { visitor: key }),
          paginationOpts: { numItems: 25, cursor: null },
        })
      ).page.map((r) => r.title)
    // Not spent yet: the newest roles, not a search.
    expect(await titles("gardener", visitor)).toEqual(["pilot", "gardener"])
    await t.mutation(api.api.jobs.allowSearch, { visitor, q: "gardener" })
    expect(await titles("gardener", visitor)).toEqual(["gardener"])
    // No key, or another browser's, gets the newest roles.
    expect(await titles("gardener")).toEqual(["pilot", "gardener"])
    expect(await titles("gardener", "9d1c0a3e-4b5f-4e6a-8c7d-0e1f2a3b4c5d")).toEqual([
      "pilot",
      "gardener",
    ])
  })
})
