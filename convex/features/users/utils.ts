import { components } from "../../_generated/api"
import type { Id } from "../../_generated/dataModel"
import type { MutationCtx } from "../../_generated/server"
import { removeAgents } from "../agents/utils"
import { startDelete } from "../deletes/utils"
import { deleteEmail } from "../email/utils"
import { deleteNotifications } from "../notifications/utils"
import { deleteResumeFile } from "../preferences/utils"

/** Empties the account at once and starts deleting its rows in the background. The users row stays,
 * empty, so what still points at it doesn't break. */
export const removeAccount = async (ctx: MutationCtx, userId: Id<"users">) => {
  const user = await ctx.db.get("users", userId)
  if (user?.imageId) await ctx.storage.delete(user.imageId)
  await deleteResumeFile(ctx, userId)
  await deleteEmail(ctx, userId)
  await deleteNotifications(ctx, userId)
  await removeAgents(ctx, userId)
  await ctx.runMutation(components.authUsername.public.deleteUsername, { userId })
  await ctx.runMutation(components.authPasskey.registration.deleteUser, { userId })
  await ctx.db.replace("users", userId, {})
  await startDelete(ctx, { kind: "account", userId, before: Date.now() })
}
