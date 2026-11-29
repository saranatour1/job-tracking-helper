import type { useSignUpWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react"
import type { useSignInWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react"
import type { OauthFlowError } from "@convex-dev/auth/methods/oauth/react"
import { ConvexError } from "convex/values"

type Outcome = Awaited<
  | ReturnType<ReturnType<typeof useSignInWithUsernamePassword>["signIn"]>
  | ReturnType<ReturnType<typeof useSignUpWithUsernamePassword>["signUp"]>
>
export type SignInError = Extract<Outcome, { status: "error" }>["userError"] | OauthFlowError

const somethingWrong = "Something went wrong. Try again."

let lastLogged: unknown
// Rendering can ask for the same OAuth error many times, so each cause is logged once.
const logOnce = (cause: unknown) => {
  if (cause === lastLogged) return
  lastLogged = cause
  console.error("Sign-in failed:", cause)
}

/** What a failed sign-in says. A ConvexError from `createUser` or `onSignIn`, like "Sign-ups are
 * closed", arrives as OTHER_ERROR with the error on `cause`, so its words are shown. */
export const messageOf = (userError: SignInError): string => {
  switch (userError.error) {
    case "INVALID_CREDENTIALS":
    case "USER_NOT_FOUND":
      return "Wrong username or password."
    case "RATE_LIMITED":
      return `Too many attempts. Try again in ${Math.ceil(userError.retryAfterMs / 1000)} seconds.`
    case "PASSWORD_TOO_SHORT":
      return `Password needs at least ${userError.minimumLength} characters.`
    case "PASSWORD_TOO_LONG":
      return `Password can be at most ${userError.maximumLength} characters.`
    case "PASSWORD_TOO_COMMON":
      return "Password is too common."
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Password can't start or end with a space."
    case "USERNAME_TOO_SHORT":
      return `Username needs at least ${userError.minimumLength} characters.`
    case "USERNAME_TOO_LONG":
      return `Username can be at most ${userError.maximumLength} characters.`
    case "USERNAME_HAS_SURROUNDING_WHITESPACE":
      return "Username can't start or end with a space."
    case "USERNAME_HAS_INVALID_CHARACTERS":
      return "Username has invalid characters."
    case "USERNAME_TAKEN":
      return "That username is taken."
    case "ACCESS_DENIED":
      return "Sign-in was cancelled."
    case "EXPIRED":
      return "Sign-in took too long. Try again."
    case "INVALID_FLOW":
      return "Sign-in didn't finish. Try again."
    case "OTHER_ERROR": {
      logOnce(userError.cause)
      const { cause } = userError
      return cause instanceof ConvexError && typeof cause.data === "string"
        ? cause.data
        : somethingWrong
    }
    default:
      userError satisfies never
      return somethingWrong
  }
}
