import { describe, expect, test } from "bun:test"
import { gameReducer, initialState } from "./store"

describe("played word pairs", () => {
    const played = gameReducer(initialState, { type: "RECORD_PAIR", wordPairIndex: 5 })

    test("are kept from one game to the next", () => {
        expect(played.playedPairs).toEqual([5])
        expect(gameReducer(played, { type: "CLEAR" }).playedPairs).toEqual([5])
        const hostPlayer = { name: "Alice", score: 0 }
        expect(
            gameReducer(played, { type: "START_HOST_ROOM", hostPlayer }).playedPairs,
        ).toEqual([5])
    })

    test("default to none with data saved before they existed", () => {
        const { playedPairs: _ignored, ...oldState } = initialState
        const state = gameReducer(initialState, { type: "HYDRATE", state: oldState })
        expect(state.playedPairs).toEqual([])
    })
})
