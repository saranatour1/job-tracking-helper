// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import passkey from "@convex-dev/auth/components/passkey/test"
import username from "@convex-dev/auth/components/username/test"
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { api, internal } from "../../_generated/api"
import schema from "../../schema"
import { asUser } from "../../lib/auth.testing"
import { fakeAuthenticator } from "../../lib/passkey.testing"

const modules = import.meta.glob(["../../**/*.ts", "!../../**/*.test.ts"])
const siteUrl = "https://ye.saranatour.dev"

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv("SITE_URL", siteUrl)
})

afterEach(() => {
  vi.useRealTimers()
})

const setup = async () => {
  const t = convexTest(schema, modules)
  passkey.registerPasskey(t)
  username.registerUsername(t)
  const userId = await t.run((ctx) =>
    ctx.db.insert("users", { name: "Ada", email: "ada@example.com" })
  )
  const asAda = await asUser(t, userId)
  const device = await fakeAuthenticator(siteUrl)
  const addPasskey = async (on = device) => {
    const start = await asAda.mutation(api.api.auth.startAddPasskey, {})
    if (!start.success) return start
    return asAda.mutation(api.api.auth.finishAddPasskey, {
      response: await on.create(start.options),
    })
  }
  const passkeys = async () => {
    const list = await asAda.query(api.api.auth.listPasskeys, {})
    return list.success ? list.passkeys : []
  }
  return { t, userId, asAda, device, addPasskey, passkeys }
}

describe("adding a passkey", () => {
  it("works right after a Google or GitHub sign-in, for this site's domain", async () => {
    const { asAda, addPasskey, passkeys } = await setup()
    const start = await asAda.mutation(api.api.auth.startAddPasskey, {})
    expect(start).toMatchObject({
      success: true,
      options: { rp: { id: "ye.saranatour.dev" }, user: { name: "ada@example.com" } },
    })
    expect(await addPasskey()).toEqual({ success: true })
    expect(await passkeys()).toHaveLength(1)
  })

  it("asks for a new sign-in once the session is over 10 minutes old", async () => {
    const { addPasskey, passkeys } = await setup()
    vi.advanceTimersByTime(11 * 60 * 1000)
    expect(await addPasskey()).toEqual({ success: false, error: "SIGN_IN_AGAIN" })
    expect(await passkeys()).toEqual([])
  })

  it("refuses a response the device didn't sign for this challenge", async () => {
    const { asAda, device, passkeys } = await setup()
    await asAda.mutation(api.api.auth.startAddPasskey, {})
    const forged = await device.create({ challenge: "not-the-challenge", user: { id: "AAAA" } })
    const result = await asAda.mutation(api.api.auth.finishAddPasskey, { response: forged })
    expect(result.success).toBe(false)
    expect(await passkeys()).toEqual([])
  })

  it("needs a signed-in person", async () => {
    const { t } = await setup()
    await expect(t.mutation(api.api.auth.startAddPasskey, {})).rejects.toThrow("Not signed in")
  })
})

describe("signing in with a passkey", () => {
  it("signs in to the account that added it", async () => {
    const { t, userId, device, addPasskey } = await setup()
    await addPasskey()
    const { options } = await t.mutation(api.api.auth.startSignInWithPasskey, {})
    expect(options).toMatchObject({ rpId: "ye.saranatour.dev", allowCredentials: [] })
    const result = await t.mutation(api.api.auth.finishSignInWithPasskey, {
      response: await device.get(options),
    })
    expect(result.status).toBe("complete")
    if (result.status === "complete") expect(result.tokens.userId).toBe(userId)
  })

  it("refuses a passkey that was removed", async () => {
    const { t, asAda, device, addPasskey, passkeys } = await setup()
    const phone = await fakeAuthenticator(siteUrl)
    await addPasskey()
    await addPasskey(phone)
    const [added] = await passkeys()
    // Convex Auth asks another of the person's passkeys to approve the removal.
    const start = await asAda.mutation(api.api.auth.startRemovePasskey, {
      passkeyId: added!.passkeyId,
    })
    if (!start.success) throw new Error(start.userError.error)
    expect(
      await asAda.mutation(api.api.auth.finishRemovePasskey, {
        passkeyId: added!.passkeyId,
        response: await phone.get(start.options),
      })
    ).toEqual({ success: true })
    expect(await passkeys()).toHaveLength(1)
    const { options } = await t.mutation(api.api.auth.startSignInWithPasskey, {})
    const result = await t.mutation(api.api.auth.finishSignInWithPasskey, {
      response: await device.get(options),
    })
    expect(result).toMatchObject({ status: "error", userError: { error: "UNKNOWN_CREDENTIAL" } })
  })
})

describe("removing a passkey", () => {
  it("keeps the last one", async () => {
    const { asAda, addPasskey, passkeys } = await setup()
    await addPasskey()
    const [added] = await passkeys()
    expect(
      await asAda.mutation(api.api.auth.startRemovePasskey, { passkeyId: added!.passkeyId })
    ).toEqual({ success: false, userError: { error: "LAST_PASSKEY" } })
  })

  it("leaves someone else's alone", async () => {
    const { t, addPasskey, passkeys } = await setup()
    await addPasskey()
    const [added] = await passkeys()
    const otherId = await t.run((ctx) => ctx.db.insert("users", {}))
    const asOther = await asUser(t, otherId)
    expect(
      await asOther.mutation(api.api.auth.startRemovePasskey, { passkeyId: added!.passkeyId })
    ).toEqual({ success: false, userError: { error: "PASSKEY_NOT_FOUND" } })
    expect(await passkeys()).toHaveLength(1)
  })
})

it("never makes an account from a passkey", async () => {
  const t = convexTest(schema, modules)
  await expect(
    t.mutation(internal.api.auth.createUser, { method: { name: "usernamePasskey", profile: {} } })
  ).rejects.toThrow("Sign in with Google or GitHub first, then add a passkey")
})
