// Tests only: the second dot in this file's name keeps Convex from deploying it.
import { registerCore, sessionIdentity } from "@convex-dev/auth/test"
import type { TestConvex } from "convex-test"
import { vi } from "vite-plus/test"
import { components } from "../_generated/api"
import type { Id } from "../_generated/dataModel"
import type schema from "../schema"

const day = 24 * 60 * 60
// convex-test signs tokens for this deployment when none is set, and Convex Auth checks it.
const cloudUrl = "https://some-deployment.convex.cloud"
const registered = new WeakSet<object>()

/** `t` as `userId`. Convex Auth 2 puts the session, not the user, in a token, so this signs in
 * for real. The TTLs match setupConvexAuth's defaults, since the core keeps the first it sees. */
export const asUser = async (t: TestConvex<typeof schema>, userId: Id<"users">) => {
  vi.stubEnv("CONVEX_CLOUD_URL", cloudUrl)
  if (!registered.has(t)) {
    registerCore(t as unknown as Parameters<typeof registerCore>[0])
    registered.add(t)
  }
  const tokens = await t.run((ctx) =>
    ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
      claims: { method: "github", profile: {} },
      componentPath: "authGithub",
      userId,
      accessTokenTtlSeconds: 60,
      refreshInactivityTimeoutSeconds: 30 * day,
      sessionMaxLifetimeSeconds: 30 * day,
    })
  )
  return t.withIdentity(sessionIdentity(tokens))
}
