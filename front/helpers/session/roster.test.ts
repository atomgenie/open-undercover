import { describe, expect, test } from "bun:test"
import { PlayerRoster } from "./roster"

describe("PlayerRoster", () => {
    test("refuses a player already held by another phone", () => {
        const roster = new PlayerRoster()
        expect(roster.claim("peer-1", "Alice", "token-a")).toBe(true)
        expect(roster.claim("peer-2", "Alice", "token-b")).toBe(false)
        expect(roster.playerOf("peer-1")).toBe("Alice")
        expect(roster.playerOf("peer-2")).toBeUndefined()
    })

    test("lets the same phone replace its own stale connection", () => {
        const roster = new PlayerRoster()
        roster.claim("peer-1", "Alice", "token-a")
        expect(roster.claim("peer-2", "Alice", "token-a")).toBe(true)
        expect(roster.playerNames()).toEqual(["Alice"])

        // The old connection timing out must not disconnect the new one
        expect(roster.release("peer-1")).toBe(false)
        expect(roster.playerOf("peer-2")).toBe("Alice")
    })

    test("lets any phone take over a disconnected player", () => {
        const roster = new PlayerRoster()
        roster.claim("peer-1", "Alice", "token-a")
        roster.release("peer-1")
        expect(roster.claim("peer-2", "Alice", "token-b")).toBe(true)
    })

    test("returns the phones of a removed player", () => {
        const roster = new PlayerRoster()
        roster.claim("peer-1", "Alice", "token-a")
        roster.claim("peer-2", "Bob", "token-b")
        expect(roster.removePlayer("Alice")).toEqual(["peer-1"])
        expect(roster.removePlayer("Alice")).toEqual([])
        expect(roster.playerNames()).toEqual(["Bob"])
    })

    test("gives the seats back after the host reloads", () => {
        const before = new PlayerRoster()
        before.claim("peer-1", "Alice", "token-a")

        const after = new PlayerRoster()
        after.restoreTokens(JSON.parse(JSON.stringify(before.getTokens())))
        expect(after.playerNames()).toEqual([])
        expect(after.claim("peer-2", "Alice", "token-a")).toBe(true)
        expect(after.claim("peer-3", "Alice", "token-b")).toBe(false)
    })
})
