import { setupConvexAuth } from "@convex-dev/auth/server"
import { setupGithub } from "@convex-dev/auth/methods/github/server"
import { setupGoogle } from "@convex-dev/auth/methods/google/server"
import { setupUsernamePasskey } from "@convex-dev/auth/methods/username-passkey/server"
import { setupUsernamePassword } from "@convex-dev/auth/methods/username-password/server"
import { components, internal } from "../../_generated/api"
import { env } from "../../_generated/server"
import { passkeySite, passkeysApi } from "./passkeys"

const siteUrl = env.SITE_URL
const userCallbacks = { createUser: internal.api.auth.createUser }

const auth = setupConvexAuth({ component: components.auth })

const password = setupUsernamePassword(auth, {
  component: components.authPassword,
  usernameComponent: components.authUsername,
}).attachUserCallbacks({ ...userCallbacks, onSignIn: internal.api.auth.onPasswordSignIn })

const google = setupGoogle(auth, {
  component: components.authGoogle,
  allowedRedirectOrigins: [siteUrl],
}).attachUserCallbacks(userCallbacks)

const github = setupGithub(auth, {
  component: components.authGithub,
  allowedRedirectOrigins: [siteUrl],
}).attachUserCallbacks({ ...userCallbacks, onSignIn: internal.api.auth.onGithubSignIn })

// Sign-in, list and remove as Convex Auth's docs set them up. Sign-up isn't exported, since
// accounts come only from Google and GitHub. Its add needs a username and an earlier passkey,
// which those accounts don't have, so passkeys.ts adds a first one.
const passkey = setupUsernamePasskey(auth, {
  component: components.authPasskey,
  usernameComponent: components.authUsername,
  ...passkeySite,
}).attachUserCallbacks(userCallbacks)

export const publicApi = {
  signOut: auth.signOut,
  refreshSession: auth.refreshSession,
  isAuthenticated: auth.isAuthenticated,
  signUpWithUsernamePassword: password.signUpWithUsernamePassword,
  signInWithUsernamePassword: password.signInWithUsernamePassword,
  startSignInWithGoogle: google.startSignInWithGoogle,
  completeSignInWithGoogle: google.completeSignInWithGoogle,
  startSignInWithGithub: github.startSignInWithGithub,
  completeSignInWithGithub: github.completeSignInWithGithub,
  startSignInWithPasskey: passkey.startAutofillSignInWithUsernamePasskey,
  finishSignInWithPasskey: passkey.finishSignInWithUsernamePasskey,
  listPasskeys: passkey.listPasskeys,
  startRemovePasskey: passkey.startRemovePasskey,
  finishRemovePasskey: passkey.finishRemovePasskey,
  ...passkeysApi,
}
