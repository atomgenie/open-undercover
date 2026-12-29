import { LANGUAGES } from "helpers/words"
import { ClientIntent } from "./types"

const MAX_NAME_LENGTH = 24
/** Photos are ~256px JPEGs, far below this. Guards the host's localStorage */
const MAX_PHOTO_LENGTH = 300_000

export const cleanPlayerName = (name: string): string =>
    name.trim().slice(0, MAX_NAME_LENGTH).trim()

const isPhoto = (value: unknown): value is string =>
    typeof value === "string" &&
    value.startsWith("data:image/") &&
    value.length <= MAX_PHOTO_LENGTH

/** Checks a message received from another phone. Null when it is malformed */
export const parseClientIntent = (raw: unknown): ClientIntent | null => {
    if (typeof raw !== "object" || raw === null) return null
    const data = raw as Record<string, unknown>

    switch (data.type) {
        case "HELLO":
        case "JOIN": {
            if (typeof data.token !== "string" || typeof data.playerName !== "string") {
                return null
            }
            const identity = {
                token: data.token,
                playerName: cleanPlayerName(data.playerName),
            }
            if (data.type === "HELLO") return { type: "HELLO", ...identity }
            return {
                type: "JOIN",
                ...identity,
                ...(isPhoto(data.photo) ? { photo: data.photo } : {}),
            }
        }
        case "SET_PLAYER_PHOTO":
            if (data.photo === undefined) return { type: "SET_PLAYER_PHOTO" }
            return isPhoto(data.photo)
                ? { type: "SET_PLAYER_PHOTO", photo: data.photo }
                : null
        case "SET_PLAYER_LANGUAGE": {
            const language = LANGUAGES.find(lang => lang === data.language)
            return language ? { type: "SET_PLAYER_LANGUAGE", language } : null
        }
        case "LEAVE":
            return { type: "LEAVE" }
        case "MARK_WORD_SEEN":
            return { type: "MARK_WORD_SEEN" }
        case "CAST_VOTE":
            if (typeof data.voteNumber !== "number") return null
            if (data.targetName !== null && typeof data.targetName !== "string") {
                return null
            }
            return {
                type: "CAST_VOTE",
                targetName: data.targetName,
                voteNumber: data.voteNumber,
            }
        case "SUBMIT_MR_WHITE_GUESS":
            return typeof data.guess === "string"
                ? { type: "SUBMIT_MR_WHITE_GUESS", guess: data.guess }
                : null
        default:
            return null
    }
}
