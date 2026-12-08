import { v } from "convex/values"
import { internal } from "../../_generated/api"
import { type Provider, providers } from "../loops/catalog"
import { workflow } from "./manager"

const findJobs = workflow.define({
  args: { runId: v.id("loopRuns") },
  handler: async (step, { runId }): Promise<void> => {
    const plan = await step.runMutation(internal.api.loops.beginRun, {
      runId,
      workflowId: step.workflowId,
    })
    if (!plan) return
    const spent: { provider: Provider; credits: number }[] = []
    const exhausted: Provider[] = []
    const busy: Provider[] = []
    let provider: Provider | undefined
    for (const source of plan.sources) {
      const found = await step.runAction(
        internal.api.workflows.search,
        {
          provider: source,
          queries: plan.queries,
          perQuery: plan.perQuery,
          postedToday: plan.postedToday,
        },
        { retry: { maxAttempts: 2, initialBackoffMs: 2000, base: 2 } }
      )
      spent.push({ provider: source, credits: found.credits })
      if (found.outOfCredits) {
        exhausted.push(source)
        continue
      }
      // Turned away for now with nothing found: the next source tries. Its credits aren't used up.
      if (found.rateLimited && !found.postings.length) {
        busy.push(source)
        continue
      }
      provider = source
      const boards = await step.runMutation(internal.api.jobs.addBoards, {
        urls: found.postings.map((p) => p.url),
      })
      await Promise.all(
        boards.map((boardId) =>
          step
            .runAction(internal.api.jobs.fetchBoard, { boardId }, { retry: true })
            .catch(() => null)
        )
      )
      break
    }
    if (plan.localSearches?.length) {
      const boards = await step.runMutation(internal.api.jobs.addSearches, {
        searches: plan.localSearches,
      })
      await Promise.all(
        boards.map((boardId) =>
          step
            .runAction(internal.api.jobs.fetchBoard, { boardId }, { retry: true })
            .catch(() => null)
        )
      )
    }
    const jobIds = await step.runQuery(internal.api.jobs.candidates, {
      userId: plan.userId,
      queries: plan.queries,
      remoteOnly: plan.remoteOnly,
      companies: plan.companies,
      since: plan.since,
      limit: plan.daily,
    })
    if (jobIds.length) {
      await step.runMutation(internal.api.loops.queueJudging, {
        runId,
        jobIds,
        profile: plan.profile,
      })
      await step.awaitEvent({ name: "judged" })
    }
    const note =
      busy.length && !provider
        ? `${busy.map((p) => providers[p].name).join(" and ")} turned away this run's searches for now, so it found no new boards.`
        : undefined
    await step.runMutation(internal.api.loops.finishRun, {
      runId,
      provider,
      spent,
      exhausted,
      note,
    })
  },
})

export const workflowApi = { findJobs }
