import { describe, expect, test } from "bun:test"
import { Player, PlayerRound } from "types/player"
import { WORDS } from "helpers/words"
import {
    checkMrWhiteGuess,
    createRoundSetup,
    getEjectable,
    getVoteTally,
    resolveMrWhiteGuess,
    splitMissing,
} from "./round"

const makePlayers = (names: string[]): Player[] => names.map(name => ({ name, score: 0 }))

const makeRoundPlayers = (
    specs: { name: string; alive?: boolean; isUndercover?: boolean }[],
): PlayerRound[] =>
    specs.map(s => ({
        name: s.name,
        alive: s.alive ?? true,
        isUndercover: s.isUndercover ?? false,
        isMrWhite: false,
        eliminatedAtVote: s.alive === false ? 1 : null,
    }))

describe("createRoundSetup", () => {
    test("assigns the requested number of undercovers and optional Mr. White", () => {
        const players = makePlayers(["Alice", "Bob", "Carol", "Dave", "Eve"])
        const setup = createRoundSetup(players, 1, true, true, () => 0)

        expect(setup.players.map(p => p.name)).toEqual([
            "Alice",
            "Bob",
            "Carol",
            "Dave",
            "Eve",
        ])
        expect(setup.players.filter(p => p.isMrWhite)).toHaveLength(1)
        expect(setup.players.filter(p => p.isUndercover)).toHaveLength(1)
        expect(setup.players.filter(p => p.isMrWhite && p.isUndercover)).toHaveLength(0)
        expect(setup.continueAfterMrWhiteGuess).toBe(true)
        expect(setup.validWord).not.toBe(setup.undercoverWord)
        expect(setup.starterName).not.toBeNull()
        const starter = setup.players.find(p => p.name === setup.starterName)
        expect(starter?.isMrWhite).toBe(false)
    })

    test("assigns no Mr. White when disabled", () => {
        const players = makePlayers(["Alice", "Bob", "Carol", "Dave"])
        const setup = createRoundSetup(players, 1, false, false, () => 0.4)

        expect(setup.players.filter(p => p.isMrWhite)).toHaveLength(0)
        expect(setup.players.filter(p => p.isUndercover)).toHaveLength(1)
    })
})

describe("checkMrWhiteGuess", () => {
    test("matches the civilians' word case-insensitively in fr, en, and es", () => {
        const pair = WORDS[0]
        expect(checkMrWhiteGuess(`  ${pair.fr[0].toUpperCase()}  `, 0, 0)).toBe(true)
        expect(checkMrWhiteGuess(pair.en[0], 0, 0)).toBe(true)
        expect(checkMrWhiteGuess(pair.es[0], 0, 0)).toBe(true)
        expect(checkMrWhiteGuess(pair.fr[1], 0, 0)).toBe(false)
        expect(checkMrWhiteGuess("   ", 0, 0)).toBe(false)
    })
})

describe("resolveMrWhiteGuess", () => {
    test("announces the result and picks the next starter among living players", () => {
        const round = {
            players: makeRoundPlayers([{ name: "Alice", alive: false }, { name: "Bob" }]),
            wordPairIndex: 0,
            validWordIndex: 0 as const,
        }
        const players = makePlayers(["Alice", "Bob"])

        expect(resolveMrWhiteGuess(WORDS[0].en[0], round, players)).toEqual({
            type: "MW_GUESS_CORRECT",
            nextStarterName: "Bob",
        })
        expect(resolveMrWhiteGuess("nope", round, players)).toEqual({
            type: "MW_GUESS_WRONG",
            nextStarterName: "Bob",
        })
    })
})

describe("getVoteTally", () => {
    test("counts only living voters and targets and identifies leaders and missing voters", () => {
        const players = makeRoundPlayers([
            { name: "Alice" },
            { name: "Bob" },
            { name: "Carol" },
            { name: "Dave", alive: false },
        ])

        const tally = getVoteTally(
            {
                Alice: "Bob",
                Carol: "Bob",
                Dave: "Alice", // eliminated voter: ignored
                Bob: "Dave", // eliminated target: ignored
            },
            players,
        )

        expect(tally.aliveCount).toBe(3)
        expect(tally.votedPlayers).toEqual(["Alice", "Carol"])
        expect(tally.missingVoters).toEqual(["Bob"])
        expect(tally.byTarget).toEqual({ Bob: ["Alice", "Carol"] })
        expect(tally.leaders).toEqual(["Bob"])
        expect(tally.topVotes).toBe(2)
    })

    test("reports all tied leaders when votes are split", () => {
        const players = makeRoundPlayers([
            { name: "Alice" },
            { name: "Bob" },
            { name: "Carol" },
            { name: "Dave" },
        ])

        const tally = getVoteTally(
            { Alice: "Bob", Bob: "Alice", Carol: "Bob", Dave: "Alice" },
            players,
        )

        expect(tally.leaders.sort()).toEqual(["Alice", "Bob"])
        expect(tally.topVotes).toBe(2)
        expect(tally.missingVoters).toEqual([])
    })
})

test("splitMissing only waits for connected players", () => {
    expect(splitMissing(["Alice", "Bob"], ["Alice", "Carol"])).toEqual({
        waitingFor: ["Alice"],
        offline: ["Bob"],
    })
})

describe("getEjectable", () => {
    const players = makeRoundPlayers([
        { name: "Alice" },
        { name: "Bob" },
        { name: "Carol" },
        { name: "Dave", alive: false },
    ])
    const everyone = ["Alice", "Bob", "Carol", "Dave"]
    const eject = (votes: Record<string, string>, connected = everyone) =>
        getEjectable(getVoteTally(votes, players), players, connected)

    test("nobody until every connected player has voted", () => {
        expect(eject({ Alice: "Bob", Carol: "Bob" })).toEqual([])
        expect(eject({ Alice: "Bob", Carol: "Bob", Bob: "Alice" })).toEqual(["Bob"])
    })

    test("offline players don't block the vote", () => {
        expect(eject({ Alice: "Bob", Carol: "Bob" }, ["Alice", "Carol"])).toEqual(["Bob"])
    })

    test("only the tied players on a tie", () => {
        expect(eject({ Alice: "Bob", Bob: "Alice" }, ["Alice", "Bob"]).sort()).toEqual([
            "Alice",
            "Bob",
        ])
    })

    test("anyone alive when nobody can vote", () => {
        expect(eject({}, ["Dave"])).toEqual(["Alice", "Bob", "Carol"])
    })
})
