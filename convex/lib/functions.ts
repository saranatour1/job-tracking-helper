import { getAuthUserId } from "@convex-dev/auth/server"
import {
  customCtx,
  customMutation,
  customQuery,
  type CustomCtx,
} from "convex-helpers/server/customFunctions"
import type { Type } from "arktype"
import type { Validator } from "convex/values"
import type { ReturnValueForOptionalValidator } from "convex/server"
import type { Id } from "../_generated/dataModel"
import { type ActionCtx, mutation, type QueryCtx, query } from "../_generated/server"
import { arkToConvex, checked } from "./ark"

/** The signed-in person, or null. */
export const memberId = (ctx: QueryCtx | ActionCtx): Promise<Id<"users"> | null> =>
  // shortcut: @convex-dev/auth 2.1 types ctx as a query's, though it documents actions too and
  // only calls ctx.auth and ctx.runQuery. Drop the cast once its types take an action's ctx.
  getAuthUserId(ctx as QueryCtx)

const signedIn = customCtx(async (ctx: QueryCtx) => {
  const userId = await memberId(ctx)
  if (!userId) throw new Error("Not signed in")
  return { userId }
})

export const authedQuery = customQuery(query, signedIn)
export const authedMutation = customMutation(mutation, signedIn)

export const arkMutation = <
  T extends Type<object>,
  R extends Validator<unknown, "required", string>,
>(def: {
  args: T
  returns: R
  handler: (
    ctx: CustomCtx<typeof authedMutation>,
    args: T["infer"]
  ) => ReturnValueForOptionalValidator<R>
}) =>
  authedMutation({
    args: arkToConvex(def.args),
    returns: def.returns,
    handler: (ctx, args) => def.handler(ctx, checked(def.args, args)),
  })
