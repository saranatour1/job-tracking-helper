import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { site } from "@/lib/seo"

const mocks = vi.hoisted(() => ({
  trackAgents: vi.fn(() => Promise.resolve()),
  app: vi.fn(() => Promise.resolve(new Response("app"))),
}))

vi.mock("@databuddy/sdk/agents", () => ({ trackAgents: mocks.trackAgents }))
vi.mock("@tanstack/react-start/server-entry", () => ({ default: { fetch: mocks.app } }))

const { default: server } = await import("./server")

const asset = vi.fn((request: Request) =>
  Promise.resolve(new Response(new URL(request.url).pathname))
)
const env = { ASSETS: { fetch: asset } }
const ctx = { waitUntil: vi.fn() }
const get = (path: string) => new Request(`https://ye.saranatour.dev${path}`)

describe("server entry", () => {
  beforeEach(() => vi.clearAllMocks())

  it("reports a page and renders it", async () => {
    const request = get("/privacy")
    const response = await server.fetch(request, env, ctx)
    expect(mocks.trackAgents).toHaveBeenCalledWith(request, { websiteId: site.databuddyId })
    expect(ctx.waitUntil).toHaveBeenCalledOnce()
    expect(await response.text()).toBe("app")
  })

  it("reports llms.txt and serves the file", async () => {
    const response = await server.fetch(get("/llms.txt"), env, ctx)
    expect(mocks.trackAgents).toHaveBeenCalledOnce()
    expect(await response.text()).toBe("/llms.txt")
  })

  it("answers a markdown request with the page's llms.txt, and other pages as before", async () => {
    const markdown = (path: string) =>
      new Request(`https://ye.saranatour.dev${path}`, { headers: { accept: "text/markdown" } })
    const response = await server.fetch(markdown("/"), env, ctx)
    expect(await response.text()).toBe("/llms.txt")
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8")
    expect(response.headers.get("Vary")).toBe("Accept")
    expect(mocks.trackAgents).toHaveBeenCalledOnce()
    expect(await (await server.fetch(markdown("/privacy"), env, ctx)).text()).toBe("app")
    expect(await (await server.fetch(get("/"), env, ctx)).text()).toBe("app")
  })

  it("does nothing extra in local dev, where only the request is passed", async () => {
    const response = await server.fetch(get("/llms.txt"))
    expect(mocks.trackAgents).not.toHaveBeenCalled()
    expect(await response.text()).toBe("app")
  })

  it("refuses a role page to crawlers, but not search engines, link previews or the rest of /jobs", async () => {
    const as = (agent: string) => (path: string) =>
      new Request(`https://ye.saranatour.dev${path}`, { headers: { "user-agent": agent } })
    const asBot = as("GPTBot/1.2")
    const role = "/jobs/engineer-acme-kn7"
    expect((await server.fetch(asBot(role), env, ctx)).status).toBe(403)
    expect((await server.fetch(as("SemrushBot/7~bl")(role), env, ctx)).status).toBe(403)
    expect(await (await server.fetch(as("Twitterbot/1.0")(role), env, ctx)).text()).toBe("app")
    const googlebot = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
    expect(await (await server.fetch(as(googlebot)(role), env, ctx)).text()).toBe("app")
    const bingbot = "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)"
    expect(await (await server.fetch(as(bingbot)(role), env, ctx)).text()).toBe("app")
    expect(await (await server.fetch(asBot("/jobs/trends"), env, ctx)).text()).toBe("app")
    expect(await (await server.fetch(asBot("/jobs"), env, ctx)).text()).toBe("app")
    expect(await (await server.fetch(get("/jobs/engineer-acme-kn7"), env, ctx)).text()).toBe("app")
  })
})
