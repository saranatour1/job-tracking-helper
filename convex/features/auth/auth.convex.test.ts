// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test"
import type { Infer } from "convex/values"
import { describe, expect, it, vi } from "vite-plus/test"

import { api, internal } from "../../_generated/api"
import type { Doc, Id } from "../../_generated/dataModel"
import schema from "../../schema"
import { Profile } from "../users/validators"
import { vCreateUserArgs } from "./validators"
import { asUser } from "../../lib/auth.testing"

const modules = import.meta.glob(["../../**/*.ts", "!../../**/*.test.ts"])

type Method = Infer<typeof vCreateUserArgs.method>

const password: Method = { name: "usernamePassword", profile: {} }
const google: Method = {
  name: "google",
  profile: { id: "1", emailVerified: true, name: "Ada", email: "ada@example.com" },
}
const github: Method = { name: "github", profile: { id: "1", login: "a", emailVerified: true } }

const count = (t: ReturnType<typeof convexTest>) =>
  t.run(async (ctx) => (await ctx.db.query("users").take(5)).length)

describe("returning OAuth users", () => {
  it("get their old account back", async () => {
    vi.stubEnv("SITE_URL", "https://ye.saranatour.dev")
    const t = convexTest(schema, modules)
    const userId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { name: "Ada" })
      await ctx.db.insert("legacyAccounts", { provider: "github", providerAccountId: "1", userId })
      return userId
    })
    expect(await t.mutation(internal.api.auth.createUser, { method: github })).toBe(userId)
    expect(await count(t)).toBe(1)
    expect(await t.run((ctx) => ctx.db.query("legacyAccounts").take(1))).toEqual([])
  })

  it("get a new account when the old one is gone", async () => {
    vi.stubEnv("SITE_URL", "https://ye.saranatour.dev")
    const t = convexTest(schema, modules)
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {})
      await ctx.db.insert("legacyAccounts", { provider: "github", providerAccountId: "1", userId })
      await ctx.db.delete("users", userId)
    })
    const fresh = await t.mutation(internal.api.auth.createUser, { method: github })
    expect(await t.run((ctx) => ctx.db.get("users", fresh))).not.toBeNull()
    expect(await t.run((ctx) => ctx.db.query("legacyAccounts").take(1))).toEqual([])
  })
})

describe("password sign-in", () => {
  const signIn = async (siteUrl: string) => {
    vi.stubEnv("SITE_URL", siteUrl)
    const t = convexTest(schema, modules)
    const userId = await t.run((ctx) => ctx.db.insert("users", {}))
    return t.mutation(internal.api.auth.onPasswordSignIn, {
      method: { name: "usernamePassword", profile: {} },
      userId,
    })
  }

  it("is refused on production, for accounts that already exist too", async () => {
    await expect(signIn("https://ye.saranatour.dev")).rejects.toThrow(
      "Password sign-in is only for local development"
    )
  })

  it("works locally", async () => {
    expect(await signIn("http://localhost:3000")).toBeNull()
  })
})

describe("createUser", () => {
  it("refuses a password sign-up on production without making a user", async () => {
    vi.stubEnv("SITE_URL", "https://ye.saranatour.dev")
    const t = convexTest(schema, modules)
    await expect(t.mutation(internal.api.auth.createUser, { method: password })).rejects.toThrow(
      "Sign-ups are closed"
    )
    expect(await count(t)).toBe(0)
  })

  it.each([github, google])("takes $name on production", async (method) => {
    vi.stubEnv("SITE_URL", "https://ye.saranatour.dev")
    const t = convexTest(schema, modules)
    await t.mutation(internal.api.auth.createUser, { method })
    expect(await count(t)).toBe(1)
  })

  it("fills a Google account's name and email", async () => {
    vi.stubEnv("SITE_URL", "https://ye.saranatour.dev")
    const t = convexTest(schema, modules)
    const userId = await t.mutation(internal.api.auth.createUser, { method: google })
    expect(await t.run((ctx) => ctx.db.get("users", userId))).toMatchObject({
      name: "Ada",
      email: "ada@example.com",
    })
  })

  it("leaves out an email Google hasn't verified", async () => {
    vi.stubEnv("SITE_URL", "https://ye.saranatour.dev")
    const t = convexTest(schema, modules)
    const unverified = { ...google, profile: { ...google.profile, emailVerified: false } }
    const userId = await t.mutation(internal.api.auth.createUser, { method: unverified })
    const user = await t.run((ctx) => ctx.db.get("users", userId))
    expect(user).toMatchObject({ name: "Ada" })
    expect(user?.email).toBeUndefined()
  })

  it.each([password, google])("takes $name locally", async (method) => {
    vi.stubEnv("SITE_URL", "http://localhost:3000")
    const t = convexTest(schema, modules)
    await t.mutation(internal.api.auth.createUser, { method })
    expect(await count(t)).toBe(1)
  })
})

describe("Profile userName", () => {
  const check = (userName: string) => Profile({ name: "", email: "", userName })

  it.each(["", "sara-natour", "a".repeat(39)])("takes %j", (userName) => {
    expect(check(userName)).toMatchObject({ userName })
  })

  it.each(["ab", "a b", "a".repeat(40)])("refuses %j", (userName) => {
    expect(String(check(userName))).toContain("3 to 39 letters, numbers, hyphens or underscores")
  })
})

describe("onGithubSignIn", () => {
  const profile = {
    id: "1",
    login: "sara-natour",
    name: "Sara",
    email: "sara@example.com",
    emailVerified: true,
    avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
  }
  const signIn = (
    t: ReturnType<typeof convexTest>,
    userId: Id<"users">,
    overrides: Partial<typeof profile> = {}
  ) =>
    t.mutation(internal.api.auth.onGithubSignIn, {
      userId,
      method: { name: "github", profile: { ...profile, ...overrides } },
    })
  const setup = async (fields: Partial<Doc<"users">> = {}) => {
    const t = convexTest(schema, modules)
    const userId = await t.run((ctx) => ctx.db.insert("users", fields))
    const read = () => t.run((ctx) => ctx.db.get("users", userId))
    return { t, userId, read }
  }

  it("fills a blank account from GitHub", async () => {
    const { t, userId, read } = await setup()
    await signIn(t, userId)
    expect(await read()).toMatchObject({
      name: "Sara",
      email: "sara@example.com",
      userName: "sara-natour",
      github: "sara-natour",
      avatarUrl: profile.avatarUrl,
    })
  })

  it("leaves out an email GitHub hasn't verified", async () => {
    const { t, userId, read } = await setup()
    await signIn(t, userId, { emailVerified: false })
    expect((await read())?.email).toBeUndefined()
  })

  it("keeps what's already there", async () => {
    const { t, userId, read } = await setup({ name: "Sam", userName: "sam", github: "sam-gh" })
    await signIn(t, userId)
    expect(await read()).toMatchObject({ name: "Sam", userName: "sam", github: "sam-gh" })
  })

  it("imports only once, so cleared fields stay cleared", async () => {
    const { t, userId, read } = await setup()
    await signIn(t, userId)
    await t.run((ctx) => ctx.db.patch("users", userId, { name: undefined, avatarUrl: undefined }))
    await signIn(t, userId)
    const user = await read()
    expect(user?.name).toBeUndefined()
    expect(user?.avatarUrl).toBeUndefined()
  })

  it("skips a username someone else has", async () => {
    const { t, userId, read } = await setup()
    await t.run((ctx) => ctx.db.insert("users", { userName: profile.login }))
    await signIn(t, userId)
    const user = await read()
    expect(user?.userName).toBeUndefined()
    expect(user?.github).toBe(profile.login)
  })

  it("keeps the saved profile valid", async () => {
    const { t, userId, read } = await setup()
    await signIn(t, userId, { login: "ab", name: "x".repeat(200) })
    const user = await read()
    expect(user?.userName).toBeUndefined()
    expect(user?.name).toHaveLength(80)
  })

  it("shows the GitHub photo until it's removed", async () => {
    const { t, userId } = await setup()
    await signIn(t, userId)
    const as = await asUser(t, userId)
    expect((await as.query(api.api.users.me, {})).imageUrl).toBe(profile.avatarUrl)
    await as.mutation(api.api.users.setImage, {})
    expect((await as.query(api.api.users.me, {})).imageUrl).toBeNull()
  })
})
