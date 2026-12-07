import { DAY, MINUTE, RateLimiter } from "@convex-dev/rate-limiter"
import { WorkflowManager } from "@convex-dev/workflow"
import { Workpool } from "@convex-dev/workpool"
import { components } from "../../_generated/api"

export const workflow = new WorkflowManager(components.workflow, {
  workpoolOptions: { maxParallelism: 10 },
})

// Searches with each source, shared by every run and by company research, and how often a
// person can run a loop by hand or check a pasted link. Firecrawl's free plan allows 10
// searches a minute: a full bucket plus a minute's refill is 8, which leaves room. context.dev's
// free plan allows 2 requests at once, hence its small burst.
export const limits = new RateLimiter(components.rateLimiter, {
  firecrawl: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 2 },
  contextDev: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 2 },
  // Prepared applications' scrapes and browser steps, which Firecrawl counts apart from searches.
  firecrawlScrape: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 5 },
  runNow: { kind: "fixed window", rate: 3, period: DAY },
  checkLink: { kind: "fixed window", rate: 10, period: DAY },
  anonymousSearch: { kind: "fixed window", rate: 10, period: DAY },
  automationRun: { kind: "fixed window", rate: 50, period: DAY },
  automationEvent: { kind: "fixed window", rate: 200, period: DAY },
  automationFind: { kind: "fixed window", rate: 5, period: DAY },
  automationEmail: { kind: "fixed window", rate: 20, period: DAY },
  automationDescribe: { kind: "fixed window", rate: 20, period: DAY },
  goalEvaluate: { kind: "fixed window", rate: 10, period: DAY },
  resumeReview: { kind: "fixed window", rate: 10, period: DAY },
  prepare: { kind: "fixed window", rate: 10, period: DAY },
  agentNotify: { kind: "fixed window", rate: 20, period: DAY },
  agentContact: { kind: "fixed window", rate: 100, period: DAY },
  // Shards, since agents call tools side by side and one counter would make them collide.
  agentRead: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 120, shards: 10 },
  agentWrite: { kind: "fixed window", rate: 500, period: DAY, shards: 5 },
})

export const readPool = new Workpool(components.readPool, {
  maxParallelism: 8,
  retryActionsByDefault: true,
  defaultRetryBehavior: { maxAttempts: 3, initialBackoffMs: 1000, base: 2 },
})

export const applyPool = new Workpool(components.applyPool, {
  maxParallelism: 2,
  retryActionsByDefault: false,
})

// One at a time: every board's counts end up in the same few rows, so their writes wait in line
// here rather than collide while boards refresh side by side.
export const catalogPool = new Workpool(components.catalogPool, { maxParallelism: 1 })

export const summaryPool = new Workpool(components.summaryPool, {
  maxParallelism: 4,
  retryActionsByDefault: true,
  defaultRetryBehavior: { maxAttempts: 3, initialBackoffMs: 2000, base: 2 },
})
