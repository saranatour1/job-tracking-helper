import { type Infer, v } from "convex/values"
import type { Doc } from "../../_generated/dataModel"
import { internalAction } from "../../_generated/server"
import { workLog } from "../../lib/log"
import { internal } from "../../_generated/api"
import { previewOf } from "../jobs/links"
import { isPostingUrl, jobBoards, type Posting, urlKey } from "./fit"
import { apiKeyOf, sources } from "./sources"
import { type Found, OutOfCredits, RateLimited } from "./sources/source"
import { vJudgeResult, vProfile, vSearchArgs, vSearchResult } from "./validators"
import { turn, judge, sleep } from "./utils"

// A source that answers 429 gets one wait, as long as it asks for a minute or less. Another
// 429 hands the run to the next source, keeping what this one found so far.
const maxWait = 60_000

const search = internalAction({
  args: vSearchArgs,
  returns: vSearchResult,
  handler: async (ctx, { provider, queries, perQuery, postedToday }) => {
    const log = workLog("loop.search", { provider, queries: queries.length, perQuery })
    const apiKey = apiKeyOf(provider)
    const found = new Map<string, Posting>()
    let credits = 0
    let waited = false
    const ask = async (key: string, query: string): Promise<Found> => {
      await turn(ctx, provider)
      try {
        return await sources[provider].search(key, query, perQuery, postedToday, jobBoards)
      } catch (error) {
        if (!(error instanceof RateLimited) || waited || error.wait > maxWait) throw error
        waited = true
        await sleep(error.wait)
        return ask(key, query)
      }
    }
    try {
      if (!apiKey) throw new OutOfCredits(`${provider} has no API key`)
      for (const query of queries) {
        const result = await ask(apiKey, query)
        credits += result.credits
        for (const posting of result.postings.filter((p) => isPostingUrl(p.url))) {
          const key = urlKey(posting.url)
          if (!found.has(key)) found.set(key, posting)
        }
      }
      log.set({ found: found.size, credits })
      return { postings: [...found.values()], credits, outOfCredits: false, rateLimited: false }
    } catch (error) {
      if (error instanceof RateLimited) {
        log.set({ rateLimited: true, found: found.size, credits })
        return { postings: [...found.values()], credits, outOfCredits: false, rateLimited: true }
      }
      if (!(error instanceof OutOfCredits)) {
        log.error(error as Error)
        throw error
      }
      log.set({ outOfCredits: true, credits })
      return { postings: [], credits, outOfCredits: true, rateLimited: false }
    } finally {
      log.emit()
    }
  },
})

const judgeOne = internalAction({
  args: { jobId: v.id("jobs"), profile: vProfile },
  returns: vJudgeResult,
  handler: async (ctx, { jobId, profile }): Promise<Infer<typeof vJudgeResult>> => {
    const job: Doc<"jobs"> | null = await ctx.runQuery(internal.api.jobs.get, { jobId })
    if (!job) return { cost: 0, judged: null }
    const { cost, ...verdict } = await judge(profile, job)
    return {
      cost,
      judged: {
        jobId,
        url: job.url,
        urlKey: job.urlKey,
        title: job.title,
        company: job.company,
        location: job.location,
        snippet: previewOf(job.text, 300),
        ...verdict,
      },
    }
  },
})

export const actionsApi = { search, judgeOne }
