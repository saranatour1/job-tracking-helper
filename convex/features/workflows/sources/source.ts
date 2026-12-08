import { NonRetryableError } from "@convex-dev/workpool"
import type { Posting } from "../fit"

export type Found = { postings: Posting[]; credits: number }

export type Source = {
  search: (
    apiKey: string,
    query: string,
    limit: number,
    postedToday: boolean,
    domains: string[]
  ) => Promise<Found>
}

export class OutOfCredits extends Error {}

// Too many requests for now. `wait` is the Retry-After header in ms, or 30 seconds without one.
export class RateLimited extends Error {
  constructor(
    message: string,
    readonly wait: number
  ) {
    super(message)
  }
}

const waitOf = (header: string | null) =>
  header && /^\d+$/.test(header.trim()) ? Number(header) * 1000 : 30_000

export const post = async (
  url: string,
  apiKey: string,
  body: object,
  outOfCredits: (status: number, json: unknown) => boolean
) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const json: unknown = await res.json().catch(() => null)
  if (outOfCredits(res.status, json)) throw new OutOfCredits(`${url} is out of credits`)
  if (res.status === 429)
    throw new RateLimited(`${url} answered 429`, waitOf(res.headers.get("retry-after")))
  if (res.status >= 400 && res.status < 500 && res.status !== 408)
    throw new NonRetryableError(`${url} answered ${res.status}`)
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return json
}

export const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
export const text = (value: unknown) => (typeof value === "string" ? value : "")
export const count = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback
