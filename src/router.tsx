import { createRouter as createTanStackRouter } from "@tanstack/react-router"
import { refreshJobs } from "@/features/jobs/search"
import { storedVisitor } from "@/features/jobs/visitor"
import { onAuthChange } from "@/lib/convex"
import { registerSiteTools } from "@/lib/web-mcp"
import { routeTree } from "@/routeTree.gen"

export const getRouter = () => {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  })
  // The server builds a router per request. Only a page in a browser has tools to offer.
  if (typeof document !== "undefined") {
    void registerSiteTools(router.history.push)
    onAuthChange(() => void refreshJobs(router))
    // The server renders Jobs without this browser's visitor key, so its allowed search reads here.
    const reread = () => void refreshJobs(router)
    if (storedVisitor())
      document.readyState === "complete"
        ? reread()
        : addEventListener("load", reread, { once: true })
  }
  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
