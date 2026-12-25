import { describe, expect, test } from "bun:test"

import { Player, PlayerRound } from "types/player"
import { pickStarter, recordStarter } from "./starter"

const player = (name: string, turnsSinceStart?: number): Player => ({
    name,
    score: 0,
    turnsSinceStart,
})

const roundPlayer = (
    name: string,
    overrides: Partial<PlayerRound> = {},
): PlayerRound => ({
    name,
    isUndercover: false,
    isMrWhite: false,
    alive: true,
    eliminatedAtVote: null,
    ...overrides,
})

/** Counts the picks over evenly spread draws, so the result is deterministic */
const countPicks = (roundPlayers: PlayerRound[], players: Player[], draws: number) => {
    const counts: Record<string, number> = {}
    for (let i = 0; i < draws; i++) {
        const name = pickStarter(roundPlayers, players, () => (i + 0.5) / draws)!.name
        counts[name] = (counts[name] ?? 0) + 1
    }
    return counts
}

describe("pickStarter", () => {
    const table = [roundPlayer("A"), roundPlayer("B"), roundPlayer("C")]

    test("everyone has the same chances when nobody started yet", () => {
        const players = [player("A"), player("B"), player("C")]
        expect(countPicks(table, players, 30)).toEqual({ A: 10, B: 10, C: 10 })
    })

    test("chances grow with the turns spent without starting", () => {
        const players = [player("A", 0), player("B", 1), player("C", 2)]
        expect(countPicks(table, players, 60)).toEqual({ A: 10, B: 20, C: 30 })
    })

    test("a newcomer is more likely to start than the last starter", () => {
        const players = [player("A", 0), player("B")]
        const counts = countPicks(table.slice(0, 2), players, 30)
        expect(counts).toEqual({ A: 10, B: 20 })
    })

    test("dead players and Mr. White never start", () => {
        const roundPlayers = [
            roundPlayer("A", { alive: false }),
            roundPlayer("B", { isMrWhite: true }),
            roundPlayer("C"),
        ]
        const players = [player("A", 9), player("B", 9), player("C", 0)]
        expect(countPicks(roundPlayers, players, 20)).toEqual({ C: 20 })
    })

    test("returns nothing when nobody can start", () => {
        expect(pickStarter([], [])).toBeUndefined()

        const mrWhite = roundPlayer("A", { isMrWhite: true })
        expect(pickStarter([mrWhite], [player("A")])).toBeUndefined()
    })
})

describe("recordStarter", () => {
    test("resets the starter and increments the others", () => {
        const players = [player("A", 3), player("B", 0), player("C")]
        const turns = recordStarter(players, "A").map(p => p.turnsSinceStart)
        expect(turns).toEqual([0, 1, 2])
    })
})
