import { ConvexError } from "convex/values"
import { describe, expect, it, vi } from "vite-plus/test"

import { messageOf } from "./errors"

describe("messageOf", () => {
  it("says the limit that was missed", () => {
    expect(messageOf({ error: "PASSWORD_TOO_SHORT", minimumLength: 10 })).toBe(
      "Password needs at least 10 characters."
    )
    expect(messageOf({ error: "RATE_LIMITED", retryAfterMs: 1500 })).toBe(
      "Too many attempts. Try again in 2 seconds."
    )
  })

  it("shows why the server refused, and logs the cause once", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    const cause = new ConvexError("Sign-ups are closed")
    expect(messageOf({ error: "OTHER_ERROR", cause })).toBe("Sign-ups are closed")
    expect(messageOf({ error: "OTHER_ERROR", cause })).toBe("Sign-ups are closed")
    expect(log).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it("keeps an unexpected error's words to itself", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(messageOf({ error: "OTHER_ERROR", cause: new Error("socket closed") })).toBe(
      "Something went wrong. Try again."
    )
    log.mockRestore()
  })
})
