import { api } from "@/lib/api"
import { Link, Navigate, Outlet, createFileRoute, useRouterState } from "@tanstack/react-router"
import { useQuery } from "@/hooks/use-queries"

import { Button } from "@/components/ui/button"
import { SiteFooter, SiteHeader } from "@/features/landing/site-frame"
import { useAccess } from "@/hooks/use-access"
import { usePauseWhenAway } from "@/hooks/use-away"
import { lazy, Suspense } from "react"

// Only someone signed in sees the sidebar and its dialogs, so visitors to Jobs don't download them.
const AppShell = lazy(() =>
  import("@/features/shell/app-shell").then((shell) => ({ default: shell.AppShell }))
)

// New accounts start on Preferences. Saving or "Skip for now" there stops this.
const FirstRun = () => {
  const me = useQuery(api.users.me)
  const path = useRouterState({ select: (s) => s.location.pathname })
  return me && !me.onboarded && path === "/pipeline" ? <Navigate to="/preferences" replace /> : null
}

// Jobs sits under this layout so members keep their sidebar there, but it's open to anyone.
const AppLayout = () => {
  const { loading, member, inApp } = useAccess()
  usePauseWhenAway()
  // The routes this layout is rendering right now, not an address: arriving from Home or
  // leaving for Sign in, the address moves a render before the routes do.
  const open = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId.startsWith("/_app/jobs")),
  })
  // Nothing shows until we know who this is: no loading rows above the page. Jobs and a role's
  // page go ahead in the visitor's frame, since crawlers read them from here.
  // One boundary around every frame, so the server's markup for this layout sits between Suspense
  // markers. Hydrating straight under <body>, React skips a node it can't match and leaves it on
  // the page. Inside a boundary it throws that markup away and renders the frame fresh.
  return (
    <Suspense fallback={null}>
      {loading && !open ? null : member || (inApp && !open) ? (
        <>
          <FirstRun />
          <AppShell>
            <Outlet />
          </AppShell>
        </>
      ) : !open ? (
        <Navigate to="/sign-in" replace />
      ) : (
        <div className="flex h-svh flex-col">
          <SiteHeader>
            <Button variant="ghost" render={<Link to="/sign-in" />}>
              Sign in
            </Button>
          </SiteHeader>
          <Outlet />
          <SiteFooter />
        </div>
      )}
    </Suspense>
  )
}

export const Route = createFileRoute("/_app")({ component: AppLayout })
