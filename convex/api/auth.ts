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
  createUser,
  onGithubSignIn,
  onPasswordSignIn,
} = authApi
