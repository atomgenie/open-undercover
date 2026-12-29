const CLIENT_TOKEN_KEY = "OPEN_UNDERCOVER_CLIENT_TOKEN"
const LAST_NAME_KEY = "OPEN_UNDERCOVER_LAST_NAME"

// randomUUID only exists on secure origins, not on http://192.168.x.x
export const createId = (): string =>
    "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`

/** Identifies this browser tab, so it can take its seat back after a reload or a cut */
export const getClientToken = (): string => {
    const existing = window.sessionStorage.getItem(CLIENT_TOKEN_KEY)
    if (existing) return existing
    const generated = createId()
    window.sessionStorage.setItem(CLIENT_TOKEN_KEY, generated)
    return generated
}

export const getLastUsedPlayerName = (): string =>
    typeof window === "undefined"
        ? ""
        : (window.localStorage.getItem(LAST_NAME_KEY) ?? "")

export const saveLastUsedPlayerName = (name: string) => {
    try {
        window.localStorage.setItem(LAST_NAME_KEY, name)
    } catch {
        // Storage full: the name just won't be prefilled next time
    }
}
