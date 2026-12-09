import { api } from "@/lib/api"
import { createPasskey, PasskeyError, passkeyMessages } from "@/features/auth/passkey"
import {
  useRemovePasskey,
  type RemovePasskeyResult,
} from "@convex-dev/auth/methods/username-passkey/react"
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

type RemoveError = Extract<RemovePasskeyResult, { success: false }>["userError"]["error"]
// Convex Auth's docs' wording for a removal. A closed dialog says nothing; anything else is generic.
const removeErrors: Partial<Record<RemoveError, string>> = {
  CEREMONY_ABORTED: "",
  ALREADY_PENDING: "",
  LAST_PASSKEY: "You can't remove your only passkey. Add another one first.",
  CHALLENGE_EXPIRED: "The passkey dialog stayed open for too long. Please try again.",
  NOT_LOGGED_IN: "Your session has ended. Please sign in again.",
  WEBAUTHN_UNSUPPORTED: passkeyMessages.unsupported,
}

// Passkeys sign in with the device's lock (Face ID, Touch ID, Windows Hello or a security key).
// Google or GitHub keep working alongside them.
export const PasskeysSection = () => {
  const list = useQuery(api.auth.listPasskeys)
  const startAdd = useMutation(api.auth.startAddPasskey)
  const finishAdd = useMutation(api.auth.finishAddPasskey)
  const { removePasskey } = useRemovePasskey(api.auth)
  // Each press's result is the message under "Add a passkey", if there is one. Removing is Convex
  // Auth's own: another of the person's passkeys approves it, so the last one stays.
  const [message, act] = useActionState(
    async (_: string | undefined, passkeyId: string | undefined) => {
      if (passkeyId) {
        const result = await removePasskey(passkeyId)
        if (result.success) return undefined
        return (removeErrors[result.userError.error] ?? passkeyMessages.failed) || undefined
      }
      try {
        const start = await startAdd({})
        if (!start.success) return addErrors[start.error]
        const done = await finishAdd({ response: await createPasskey(start.options) })
        return done.success ? undefined : addErrors[done.error]
      } catch (cause) {
        if (!(cause instanceof PasskeyError)) throw cause
        return cause.reason === "cancelled" ? undefined : passkeyMessages[cause.reason]
      }
    },
    undefined
  )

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
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => startTransition(() => act(undefined))}
        >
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
              if (window.confirm("Remove this passkey?")) startTransition(() => act(passkeyId))
            }}
          >
            Remove
          </Button>
        </Row>
      ))}
    </Section>
  )
}
