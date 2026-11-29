// This browser's random key for searching Jobs without an account. Made on the first search, not
// on page load, so crawlers never get one.
const storageKey = "jobsVisitor"

/** The key, if this browser has searched before. Null on the server. */
export const storedVisitor = () => {
  try {
    return localStorage.getItem(storageKey)
  } catch {
    return null
  }
}

/** The key, made and kept now if there isn't one. */
export const visitorKey = () => {
  const known = storedVisitor()
  if (known) return known
  const made = crypto.randomUUID()
  try {
    localStorage.setItem(storageKey, made)
  } catch {
    // Storage is blocked: this search still counts, and the next one makes another key.
  }
  return made
}
