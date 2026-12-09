import {
  useSignInWithUsernamePassword,
  useSignUpWithUsernamePassword,
} from "@convex-dev/auth/methods/username-password/react"
import { useSignInWithGithub } from "@convex-dev/auth/methods/github/react"
import { useOauth, useSignInWithGoogle } from "@convex-dev/auth/methods/google/react"
import { useAuthActions } from "@convex-dev/auth/react"
import { useMutation } from "convex/react"
import { api } from "@/lib/api"
import { messageOf, type SignInError } from "./errors"
import { getPasskey, PasskeyError, passkeyMessages } from "./passkey"
import { flush, track } from "@databuddy/sdk"
import { Link } from "@tanstack/react-router"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export const SignIn = ({ mode }: { mode: "signIn" | "signUp" }) => {
  const [formError, setFormError] = useState<string>()
  const { signIn, pending: signingIn } = useSignInWithUsernamePassword(api.auth)
  const { signUp, pending: signingUp } = useSignUpWithUsernamePassword(api.auth)
  const { signIn: signInWithGoogle } = useSignInWithGoogle(api.auth)
  const { signIn: signInWithGithub } = useSignInWithGithub(api.auth)
  const { flowError } = useOauth()
  const { setSession } = useAuthActions()
  const startPasskey = useMutation(api.auth.startSignInWithPasskey)
  const finishPasskey = useMutation(api.auth.finishSignInWithPasskey)

  const error = formError ?? (flowError ? messageOf(flowError) : undefined)
  const report = (outcome: { status: string; userError?: SignInError }) =>
    setFormError(outcome.userError ? messageOf(outcome.userError) : undefined)
  // flush() sends it now, before OAuth navigates away from the page.
  const started = (provider: string) => {
    track("auth_started", { provider, mode })
    flush()
  }
  // The passkey the person picks names the account, so there's nothing to type first.
  const signInWithPasskey = async () => {
    started("passkey")
    try {
      const { options } = await startPasskey({})
      const result = await finishPasskey({ response: await getPasskey(options) })
      if (result.status === "complete") return await setSession(result.tokens)
      const { error } = result.userError
      setFormError(
        error === "UNKNOWN_CREDENTIAL"
          ? "That passkey isn't on an account anymore. Continue with Google or GitHub."
          : error === "CHALLENGE_EXPIRED"
            ? "Sign-in took too long. Try again."
            : passkeyMessages.failed
      )
    } catch (cause) {
      if (!(cause instanceof PasskeyError)) throw cause
      // Closing the browser's dialog is a choice, not an error to show.
      setFormError(cause.reason === "cancelled" ? undefined : passkeyMessages[cause.reason])
    }
  }
  const oauth = [
    { label: "Continue with Google", provider: "google", signIn: signInWithGoogle },
    { label: "Continue with GitHub", provider: "github", signIn: signInWithGithub },
  ]

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <form
        className="grid w-full max-w-xs gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const credentials = {
            username: data.get("username") as string,
            password: data.get("password") as string,
          }
          started("password")
          report(await (mode === "signIn" ? signIn : signUp)(credentials))
        }}
      >
        <h1 className="font-heading text-lg font-medium">
          {mode === "signIn" ? "Sign in" : "Create an account"}
        </h1>
        {import.meta.env.DEV && (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="username">Username</Label>
              <Input id="username" name="username" autoComplete="username" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={mode === "signIn" ? "current-password" : "new-password"}
                required
              />
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        {import.meta.env.DEV && (
          <Button type="submit" disabled={signingIn || signingUp}>
            {mode === "signIn" ? "Sign in" : "Sign up"}
          </Button>
        )}
        {oauth.map(({ label, provider, signIn }) => (
          <Button
            key={label}
            type="button"
            variant="outline"
            onClick={async () => {
              started(provider)
              report(await signIn())
            }}
          >
            {label}
          </Button>
        ))}
        {mode === "signIn" && (
          <Button type="button" variant="outline" onClick={() => void signInWithPasskey()}>
            Sign in with a passkey
          </Button>
        )}
        {import.meta.env.DEV && (
          <Button
            variant="link"
            render={
              <Link
                to={mode === "signIn" ? "/sign-up" : "/sign-in"}
                search={(prev) => ({ redirect: (prev as { redirect?: string }).redirect })}
              />
            }
          >
            {mode === "signIn" ? "Need an account? Sign up" : "Have an account? Sign in"}
          </Button>
        )}
        <p className="text-muted-foreground text-center text-xs text-pretty">
          By continuing, you agree to the{" "}
          <Link to="/terms" className="underline underline-offset-4">
            Terms
          </Link>{" "}
          and{" "}
          <Link to="/privacy" className="underline underline-offset-4">
            Privacy Policy
          </Link>
          .
        </p>
      </form>
    </main>
  )
}
