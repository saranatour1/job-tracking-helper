// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test"
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { internal } from "../../_generated/api"
import schema from "../../schema"

const modules = import.meta.glob([
  "../../**/*.ts",
  "!../../components/notifications/**",
  "!../../**/*.test.ts",
])

beforeEach(() => void vi.stubEnv("FIRECRAWL_API_KEY", "fc-test"))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const setup = () => {
  const t = convexTest(schema, modules)
  rateLimiter.register(t)
  return t
}

const posting = "https://jobs.lever.co/acme/1"

// Answers each search in turn: the postings found, or a 429 with its Retry-After in seconds.
const answers = (...replies: (string[] | { retryAfter: string })[]) => {
  const fetch = vi.fn(async () => {
    const reply = replies.shift()
    if (!reply) throw new Error("Unexpected search")
    if (!Array.isArray(reply))
      return new Response("{}", { status: 429, headers: { "Retry-After": reply.retryAfter } })
    const web = reply.map((url) => ({ url }))
    return new Response(JSON.stringify({ data: { web }, creditsUsed: 2 }))
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

const search = (t: ReturnType<typeof setup>, queries: string[]) =>
  t.action(internal.api.workflows.search, {
    provider: "firecrawl",
    queries,
    perQuery: 5,
    postedToday: false,
  })

describe("a search Firecrawl turns away", () => {
  it("waits as long as it asks once, then carries on", async () => {
    const fetch = answers({ retryAfter: "0" }, [posting])
    const found = await search(setup(), ["climate"])

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(found).toMatchObject({ credits: 2, outOfCredits: false, rateLimited: false })
    expect(found.postings.map((p) => p.url)).toEqual([posting])
  })

  it("hands the run on after a second 429, without calling it out of credits", async () => {
    const fetch = answers({ retryAfter: "0" }, { retryAfter: "0" })

    expect(await search(setup(), ["climate"])).toEqual({
      postings: [],
      credits: 0,
      outOfCredits: false,
      rateLimited: true,
    })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("keeps what it found, and doesn't wait more than a minute", async () => {
    const fetch = answers([posting], { retryAfter: "120" })
    const found = await search(setup(), ["climate", "remote"])

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(found).toMatchObject({ credits: 2, outOfCredits: false, rateLimited: true })
    expect(found.postings.map((p) => p.url)).toEqual([posting])
  })
})
