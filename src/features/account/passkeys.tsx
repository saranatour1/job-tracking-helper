import { api } from "@/lib/api"
import { createPasskey, PasskeyError, passkeyMessages } from "@/features/auth/passkey"
import { useMutation } from "convex/react"
import { useQuery } from "@/hooks/use-queries"
import { startTransition, useActionState } from "react"

import { Button } from "@/components/ui/button"
import { Row, Section } from "@/features/account/settings"

const addedOn = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })

const addErrors = {
  SIGN_IN_AGAIN: "For your safety, sign out and back in, then add it within 10 minutes.",
  TOO_MANY_PASSKEYS: "You have 20 passkeys, the most an account can have. Remove one first.",
  CHALLENGE_EXPIRED: "That took too long. Try again.",
  PROTOCOL_ERROR: passkeyMessages.failed,
}

// Passkeys sign in with the device's lock (Face ID, Touch ID, Windows Hello or a security key).
// Google or GitHub keep working, so removing one never locks anyone out.
export const PasskeysSection = () => {
  const list = useQuery(api.auth.listPasskeys)
  const startAdd = useMutation(api.auth.startAddPasskey)
  const finishAdd = useMutation(api.auth.finishAddPasskey)
  const remove = useMutation(api.auth.removePasskey)

  // The add's result is the message under the button, if there is one.
  const [message, add] = useActionState(async () => {
    try {
      const start = await startAdd({})
      if (!start.success) return addErrors[start.error]
      const done = await finishAdd({ response: await createPasskey(start.options) })
      return done.success ? undefined : addErrors[done.error]
    } catch (cause) {
      if (!(cause instanceof PasskeyError)) throw cause
      return cause.reason === "cancelled" ? undefined : passkeyMessages[cause.reason]
    }
  }, undefined)

  const passkeys = list?.success ? list.passkeys : []
  return (
    <Section title="Passkeys">
      <Row
        label="Add a passkey"
        description={
          message ? (
            <span role="alert" className="text-destructive">
              {message}
            </span>
          ) : (
            "Sign in with your device's Face ID, fingerprint, PIN or a security key, instead of Google or GitHub."
          )
        }
      >
        <Button type="button" size="sm" variant="outline" onClick={() => startTransition(add)}>
          Add a passkey
        </Button>
      </Row>
      {passkeys.map(({ passkeyId, name, createdAt }) => (
        <Row
          key={passkeyId}
          label={name ?? "Passkey"}
          description={`Added ${addedOn.format(createdAt)}`}
        >
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              if (
                !window.confirm("Remove this passkey? You can still sign in with Google or GitHub.")
              )
                return
              void remove({ passkeyId })
            }}
          >
            Remove
          </Button>
        </Row>
      ))}
    </Section>
  )
}
