import { State } from "helpers/redux/store"
import { RoundState } from "helpers/redux/round/store"
import { ProtocolPreference } from "./types"

/** Everything the host needs to reopen its room after its page was reloaded */
export interface SavedRoom {
    roomCode: string
    hostId: string
    hostPlayerName: string
    protocolPreference: ProtocolPreference
    /** Lets every phone take its seat back, see `PlayerRoster` */
    tokens: Record<string, string>
    game: State
    round: { roundId: number; roundState: RoundState } | null
}

/** Session storage survives a reload, but isn't shared with the other tabs */
const SAVED_ROOM_KEY = "OPEN_UNDERCOVER_ROOM"

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value)

/** Null when there is nothing to restore, or nothing usable */
export const parseSavedRoom = (serialized: string | null): SavedRoom | null => {
    if (!serialized) return null
    try {
        const room: unknown = JSON.parse(serialized)
        const isUsable =
            isRecord(room) &&
            typeof room.roomCode === "string" &&
            typeof room.hostId === "string" &&
            typeof room.hostPlayerName === "string" &&
            isRecord(room.tokens) &&
            isRecord(room.game) &&
            Array.isArray(room.game.players)
        return isUsable ? (room as unknown as SavedRoom) : null
    } catch {
        return null
    }
}

export const loadRoom = (): SavedRoom | null => {
    try {
        return parseSavedRoom(window.sessionStorage.getItem(SAVED_ROOM_KEY))
    } catch {
        return null
    }
}

export const clearSavedRoom = () => {
    try {
        window.sessionStorage.removeItem(SAVED_ROOM_KEY)
    } catch {
        // Storage blocked: nothing was saved either
    }
}

export const saveRoom = (room: SavedRoom) => {
    try {
        window.sessionStorage.setItem(SAVED_ROOM_KEY, JSON.stringify(room))
    } catch {
        // Storage full: better no room at all than one from an earlier step
        clearSavedRoom()
    }
}
