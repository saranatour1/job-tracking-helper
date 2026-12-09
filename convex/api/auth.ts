import { authApi } from "../features/auth"

export const {
  signOut,
  refreshSession,
  isAuthenticated,
  signUpWithUsernamePassword,
  signInWithUsernamePassword,
  startSignInWithGoogle,
  completeSignInWithGoogle,
  startSignInWithGithub,
  completeSignInWithGithub,
  startSignInWithPasskey,
  finishSignInWithPasskey,
  listPasskeys,
  startAddPasskey,
  finishAddPasskey,
  startRemovePasskey,
  finishRemovePasskey,
  createUser,
  onGithubSignIn,
  onPasswordSignIn,
} = authApi
