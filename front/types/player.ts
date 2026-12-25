import { Language } from "helpers/words"

export interface Player {
    name: string
    score: number
    language?: Language
    /** Small square JPEG, as a data URL */
    photo?: string
    /** Discussions opened by others since this player last started one */
    turnsSinceStart?: number
}

export interface PlayerRound {
    name: string
    isUndercover: boolean
    isMrWhite: boolean
    alive: boolean
    eliminatedAtVote: number | null
}
