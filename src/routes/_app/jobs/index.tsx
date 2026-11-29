import { createFileRoute } from "@tanstack/react-router"

import { Jobs } from "@/features/jobs/jobs"
import { jobsSearch, sinceOnTheHour } from "@/features/jobs/search"
import { storedVisitor } from "@/features/jobs/visitor"
import { api } from "@/lib/api"
import { httpClient } from "@/lib/convex"
import { publicHead, site } from "@/lib/seo"

const pageSize = 25

export const Route = createFileRoute("/_app/jobs/")({
  component: Jobs,
  validateSearch: jobsSearch,
  loaderDeps: ({ search: { q, remote, posted, board, fits, pages } }) => ({
    q,
    remote,
    posted,
    board,
    fits,
    pages,
  }),
  staleTime: Number.POSITIVE_INFINITY,
  loader: async ({ deps: { q, remote, board, posted, fits, pages = 1 } }) => {
    const { http, signedIn } = await httpClient()
    const visitor = storedVisitor() ?? undefined
    const me = signedIn ? http.query(api.users.me, {}) : Promise.resolve(null)
    const member = me.then((m) => Boolean(m && !m.anonymous))
    const args = {
      q,
      remoteOnly: remote,
      boardId: board,
      since: sinceOnTheHour(posted),
      fits,
    }
    const read = (cursor: string | null) =>
      http.query(api.jobs.search, {
        ...args,
        visitor,
        paginationOpts: { numItems: pageSize, cursor },
      })
    const jobs = async () => {
      let found = await read(null)
      for (let i = 1; i < pages && !found.isDone; i++) {
        const next = await read(found.continueCursor)
        found = { ...next, page: [...found.page, ...next.page] }
      }
      return { page: found.page, isDone: found.isDone }
    }
    const filtered = Boolean(remote || board || posted)
    const [who, found, stats, companies, prepared, matching, visited] = await Promise.all([
      me,
      jobs(),
      http.query(api.jobs.stats, {}),
      http.query(api.jobs.companies, {}),
      member.then((yes) => (yes ? http.query(api.prefilled.list, {}) : [])),
      filtered && !q && !fits
        ? http.query(api.jobs.count, { remoteOnly: remote, boardId: board, since: args.since })
        : null,
      visitor ? http.query(api.jobs.visitorSearch, { visitor }) : null,
    ])
    return {
      allowedSearch: who?.allowedSearch ?? visited,
      jobs: found,
      stats,
      companies,
      prepared,
      matching,
    }
  },
  // Google wants each page of a list to be its own canonical, not page one.
  // https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading
  head: ({ match: { search } }) => {
    const head = publicHead({
      title: `Open roles | ${site.name}`,
      description:
        "Search open roles from company job boards on Greenhouse, Lever, Ashby, Personio and more, refreshed daily.",
      path: search.pages ? `/jobs?pages=${search.pages}` : "/jobs",
      index: [search.q, search.remote, search.posted, search.board, search.fits, search.role].every(
        (v) => v === undefined
      ),
    })
    return {
      ...head,
      links: [
        ...head.links,
        { rel: "alternate", type: "text/markdown", href: `${site.url}/jobs/llms.txt` },
      ],
    }
  },
})
