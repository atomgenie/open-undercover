import { describe, expect, test } from "bun:test"
import { initialState } from "helpers/redux/store"
import { parseSavedRoom, SavedRoom } from "./savedRoom"

const room: SavedRoom = {
    roomCode: "ABCD",
    hostId: "host-1",
    hostPlayerName: "Alice",
    protocolPreference: "auto",
    tokens: { Bob: "token-b" },
    game: { ...initialState, players: [{ name: "Alice", score: 0 }] },
    round: null,
}

describe("parseSavedRoom", () => {
    test("reads a saved room back", () => {
        expect(parseSavedRoom(JSON.stringify(room))).toEqual(room)
    })

    test("ignores missing or broken data", () => {
        expect(parseSavedRoom(null)).toBeNull()
        expect(parseSavedRoom("{")).toBeNull()
        expect(parseSavedRoom("null")).toBeNull()
        expect(parseSavedRoom(JSON.stringify({ ...room, roomCode: 3 }))).toBeNull()
        expect(parseSavedRoom(JSON.stringify({ ...room, game: {} }))).toBeNull()
    })
})
