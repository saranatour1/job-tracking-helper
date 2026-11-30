import { isNonRetryableError } from "@convex-dev/workpool"
import { v } from "convex/values"
import { internal } from "../../_generated/api"
import type { Id } from "../../_generated/dataModel"
import { type ActionCtx, internalAction } from "../../_generated/server"
import { workLog } from "../../lib/log"
import { botAuthHeaders } from "../../lib/webBotAuth"
import { urlKey } from "../workflows/fit"
import { limits } from "../workflows/manager"
import { apiKeyOf } from "../workflows/sources"
import { webSearch } from "../workflows/sources/firecrawl"
import { OutOfCredits } from "../workflows/sources/source"
import {
  adLinks,
  type BoardKind,
  detailUrls,
  isCompanyBoard,
  feedHeaders,
  feedUrl,
  hnApi,
  parseFeed,
} from "./boards"
import {
  postingDomain,
  rdapRegistries,
  rdapRegistriesUrl,
  registeredAtOf,
  researchBatch,
  searchedDomain,
  ycByDomain,
  linksTo,
  ycHiringUrl,
  ycToProbe,
  ycUrl,
} from "./companies"

const fetchFeed = async (kind: BoardKind, url: string) =>
  fetch(url, { headers: { ...feedHeaders(kind), ...(await botAuthHeaders(url)) } })

// A role whose request fails is left out of the map; parseFeed decides what that means.
const readDetails = async (kind: BoardKind, slug: string, body: unknown) => {
  const urls = detailUrls(kind, slug, body)
  const details = new Map<string, unknown>()
  for (let i = 0; i < urls.length; i += 10)
    await Promise.all(
      urls.slice(i, i + 10).map(async ({ id, url }) => {
        const res = await fetchFeed(kind, url).catch(() => null)
        if (res?.ok) details.set(id, await res.json().catch(() => null))
      })
    )
  return details
}

const closeUnlisted = async (ctx: ActionCtx, boardId: Id<"jobBoards">, listed: Set<string>) => {
  const closed: Id<"jobs">[] = []
  let cursor: string | null = null
  for (;;) {
    const {
      page,
      isDone,
      continueCursor,
    }: {
      page: { _id: Id<"jobs">; urlKey: string }[]
      isDone: boolean
      continueCursor: string
    } = await ctx.runQuery(internal.api.jobs.boardPostings, { boardId, cursor })
    closed.push(...page.filter((j) => !listed.has(j.urlKey)).map((j) => j._id))
    if (isDone) break
    cursor = continueCursor
  }
  for (let i = 0; i < closed.length; i += 100)
    await ctx.runMutation(internal.api.jobs.closeJobs, { jobIds: closed.slice(i, i + 100) })
}

const fetchBoard = internalAction({
  args: { boardId: v.id("jobBoards") },
  returns: v.null(),
  handler: async (ctx, { boardId }) => {
    const board = await ctx.runQuery(internal.api.jobs.board, { boardId })
    if (!board) return null
    const log = workLog("jobs.fetchBoard", { kind: board.kind, slug: board.slug })
    const startedAt = Date.now()
    try {
      const res = await fetchFeed(board.kind, feedUrl(board.kind, board.slug))
      if (!res.ok) {
        const error = `The feed answered ${res.status}`
        await ctx.runMutation(internal.api.jobs.boardFetched, {
          boardId,
          jobs: 0,
          error,
        })
        // A board that's gone or never published a feed (some Personio companies don't)
        // won't change on a retry, so it's noted on the board and the fetch ends here.
        if (res.status >= 400 && res.status < 500) {
          log.set({ error })
          return null
        }
        throw new Error(error)
      }
      const body: unknown = board.kind === "personio" ? await res.text() : await res.json()
      const details = await readDetails(board.kind, board.slug, body)
      const jobs = parseFeed(board.kind, board.slug, body, startedAt, details).filter(
        (j) => j.url.startsWith("https://") && j.title
      )
      for (let i = 0; i < jobs.length; i += 100)
        await ctx.runMutation(internal.api.jobs.saveJobs, {
          boardId,
          jobs: jobs.slice(i, i + 100),
        })
      await closeUnlisted(ctx, boardId, new Set(jobs.map((j) => urlKey(j.url))))
      await ctx.runMutation(internal.api.jobs.boardFetched, {
        boardId,
        jobs: jobs.length,
        ...(isCompanyBoard(board.kind) && { company: jobs[0]?.company }),
      })
      log.set({ jobs: jobs.length })
      return null
    } catch (error) {
      log.error(error as Error)
      throw error
    } finally {
      log.emit()
    }
  },
})

// An age, an ad or a guessed board is never worth failing over.
const readJson = async (url: string, headers: Record<string, string> = {}) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) }).catch(() => null)
  return res?.ok ? await res.json().catch(() => null) : null
}

const readPage = async (url: string) => {
  const res = await fetch(url, {
    headers: await botAuthHeaders(url),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  return res?.ok ? await res.text().catch(() => "") : ""
}

// Ten at a time, like a board's details.
const readAll = async <T, R>(items: T[], read: (item: T) => Promise<R>) => {
  const out: R[] = []
  for (let i = 0; i < items.length; i += 10)
    out.push(...(await Promise.all(items.slice(i, i + 10).map(read))))
  return out
}

// One read of the YC list per batch, since it's 10 MB. A search that may work later fails the
// batch and leaves the rest due, so a bad minute doesn't mark a real company unverified for a month.
const researchBoards = internalAction({
  args: { boardIds: v.array(v.id("jobBoards")) },
  returns: v.null(),
  handler: async (ctx, { boardIds }) => {
    const log = workLog("jobs.researchBoards", { boards: boardIds.length })
    try {
      const res = await fetch(ycUrl, { signal: AbortSignal.timeout(60_000) })
      if (!res.ok) throw new Error(`The YC list answered ${res.status}`)
      const yc = ycByDomain(await res.json())
      const registries = rdapRegistries(await readJson(rdapRegistriesUrl))
      const { boards, canSearch } = await ctx.runQuery(internal.api.jobs.researchInputs, {
        boardIds,
      })
      let searching = canSearch
      for (const board of boards) {
        const posted = postingDomain(board.urls)
        let credits = 0
        let exhausted = false
        let named = board.link === "name" ? board.domain : null
        if (!posted && !named && searching) {
          try {
            const { retryAfter } = await limits.limit(ctx, "companySearch", { reserve: true })
            if (retryAfter) await new Promise((resolve) => setTimeout(resolve, retryAfter))
            const found = await webSearch(
              apiKeyOf("firecrawl") ?? "",
              `${board.company} official website`,
              5
            )
            credits = found.credits
            named = searchedDomain(
              board.company,
              found.postings.map((p) => p.url)
            )
          } catch (error) {
            if (error instanceof OutOfCredits) {
              exhausted = true
              searching = false
            } else if (!isNonRetryableError(error)) throw error
            log.set({ searchError: (error as Error).message })
          }
        }
        const domain = posted ?? named ?? undefined
        const registry = domain && registries.get(domain.split(".").at(-1) ?? "")
        const age = registry ? registeredAtOf(await readJson(`${registry}domain/${domain}`)) : null
        await ctx.runMutation(internal.api.jobs.saveResearch, {
          boardId: board.boardId,
          domain,
          link: posted ? "postings" : named ? "name" : undefined,
          yc: domain ? yc.get(domain) : undefined,
          registeredAt: age ?? undefined,
          credits,
          exhausted,
        })
      }
      // A full batch likely left more, so a backfill doesn't wait for the hourly run. Every saved
      // board stops being due, so this ends.
      if (boardIds.length === researchBatch)
        await ctx.scheduler.runAfter(0, internal.api.jobs.researchDue, {})
      return null
    } catch (error) {
      log.error(error as Error)
      throw error
    } finally {
      log.emit()
    }
  },
})

// A board an HN job ad links to joins the catalog. Ads linking to YC's own pages are skipped:
// its terms don't allow apps to read them.
const findHnBoards = internalAction({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const log = workLog("jobs.findHnBoards")
    try {
      const ids: unknown = await readJson(`${hnApi}/jobstories.json`)
      if (!Array.isArray(ids)) throw new Error("HN's job ads didn't answer")
      const ads = await readAll(ids.filter(Number.isInteger), (id) =>
        readJson(`${hnApi}/item/${id}.json`)
      )
      const added: Id<"jobBoards">[] = await ctx.runMutation(internal.api.jobs.addBoards, {
        urls: ads.flatMap(adLinks),
      })
      log.set({ ads: ads.length, added: added.length })
      return added.length
    } catch (error) {
      log.error(error as Error)
      throw error
    } finally {
      log.emit()
    }
  },
})

const probeKinds = ["ashby", "greenhouse", "lever"] as const satisfies BoardKind[]

// Ashby's page names the company's site and Lever's logo links to it. Greenhouse's shows neither.
const boardPage = (kind: (typeof probeKinds)[number], slug: string) =>
  kind === "ashby"
    ? `https://jobs.ashbyhq.com/${slug}`
    : kind === "lever"
      ? `https://jobs.lever.co/${slug}`
      : null

// Today's YC companies hiring, each tried on the boards most of them use. A slug is often someone
// else's (Ashby's "apollo" is Apollo.io, not YC's Apollo), so a board with open roles joins the
// catalog only when its roles or its page link to the YC company's site.
const probeYcBoards = internalAction({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const log = workLog("jobs.probeYcBoards")
    try {
      const res = await fetch(ycHiringUrl, { signal: AbortSignal.timeout(60_000) })
      if (!res.ok) throw new Error(`The YC list answered ${res.status}`)
      const now = Date.now()
      const companies = ycToProbe(await res.json(), Math.floor(now / (24 * 60 * 60 * 1000)))
      const tries = companies.flatMap(({ name, domain, slugs }) =>
        slugs.flatMap((slug) => probeKinds.map((kind) => ({ kind, slug, name, domain })))
      )
      const answers = await readAll(tries, async ({ kind, slug }) => {
        const url = feedUrl(kind, slug)
        return readJson(url, await botAuthHeaders(url))
      })
      const withRoles = tries.flatMap((board, i) => {
        const roles = answers[i]
          ? parseFeed(board.kind, board.slug, answers[i], now).filter(
              (j) => j.url.startsWith("https://") && j.title
            )
          : []
        return roles.length ? [{ board, roles }] : []
      })
      const checked = await readAll(withRoles, async ({ board, roles }) => {
        const page = boardPage(board.kind, board.slug)
        return (
          linksTo(roles.map((j) => `${j.url}\n${j.text}`).join("\n"), board.domain) ||
          (page !== null && linksTo(await readPage(page), board.domain))
        )
      })
      const found = withRoles.filter((_, i) => checked[i]).map(({ board }) => board)
      const added: number = found.length
        ? await ctx.runMutation(internal.api.jobs.addYcBoards, { boards: found })
        : 0
      log.set({
        companies: companies.length,
        tries: tries.length,
        withRoles: withRoles.length,
        found: found.length,
        added,
      })
      return added
    } catch (error) {
      log.error(error as Error)
      throw error
    } finally {
      log.emit()
    }
  },
})

export const actionsApi = { fetchBoard, researchBoards, findHnBoards, probeYcBoards }
