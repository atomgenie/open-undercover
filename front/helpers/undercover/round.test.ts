import { describe, expect, test } from "bun:test"
import { Player, PlayerRound } from "types/player"
import { LANGUAGES, WORDS } from "helpers/words"
import {
    canRevealVotes,
    checkMrWhiteGuess,
    createRoundSetup,
    getEjectable,
    getVoteTally,
    HIDDEN_VOTE,
    normalizeGuess,
    pickWordPairIndex,
    recordPlayedPair,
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
        const setup = createRoundSetup(players, 1, true, true, [], () => 0)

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
        const setup = createRoundSetup(players, 1, false, false, [], () => 0.4)

        expect(setup.players.filter(p => p.isMrWhite)).toHaveLength(0)
        expect(setup.players.filter(p => p.isUndercover)).toHaveLength(1)
    })
})

describe("played word pairs", () => {
    const allPairs = WORDS.map((_, index) => index)

    test("are not drawn again until every pair has been played", () => {
        const allButOne = allPairs.filter(index => index !== 7)
        expect(pickWordPairIndex(allButOne, () => 0)).toBe(7)
        expect(pickWordPairIndex(allButOne, () => 0.99)).toBe(7)
        expect(pickWordPairIndex([0, 1], () => 0)).toBe(2)
        expect(pickWordPairIndex(allPairs, () => 0)).toBe(0)
    })

    test("a whole cycle never repeats a pair", () => {
        let played: number[] = []
        for (let i = 0; i < WORDS.length; i++) {
            const pair = pickWordPairIndex(played)
            expect(played).not.toContain(pair)
            played = recordPlayedPair(played, pair)
        }
        expect(played).toHaveLength(WORDS.length)
        expect(recordPlayedPair(played, 3)).toEqual([3])
    })

    test("are remembered once", () => {
        expect(recordPlayedPair([1], 2)).toEqual([1, 2])
        expect(recordPlayedPair([1, 2], 1)).toEqual([1, 2])
    })
})

describe("normalizeGuess", () => {
    test("ignores accents, ligatures, case, spaces and punctuation", () => {
        expect(normalizeGuess("  Pâte à-tartiner ")).toBe("pateatartiner")
        expect(normalizeGuess("Cœur")).toBe(normalizeGuess("coeur"))
        expect(normalizeGuess("L’Été")).toBe(normalizeGuess("l'ete"))
        expect(normalizeGuess("Niño 2")).toBe("nino2")
        expect(normalizeGuess(" -!' ")).toBe("")
    })

    test("still tells the two words of every pair apart", () => {
        for (const pair of WORDS) {
            for (const lang of LANGUAGES) {
                const [first, second] = pair[lang].map(normalizeGuess)
                expect(first).not.toBe("")
                expect(first).not.toBe(second)
            }
        }
    })
})

describe("checkMrWhiteGuess", () => {
    test("accepts words typed without their accents, but not blank guesses", () => {
        const index = WORDS.findIndex(({ fr }) => /[éèêâîôûç]/.test(fr[0]))
        const unaccented = WORDS[index].fr[0].normalize("NFD").replace(/\p{M}/gu, "")
        expect(unaccented).not.toBe(WORDS[index].fr[0])
        expect(checkMrWhiteGuess(unaccented, index, 0)).toBe(true)
        expect(checkMrWhiteGuess(" - ", index, 0)).toBe(false)
    })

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

test("getVoteTally counts hidden votes as cast, without a target", () => {
    const players = makeRoundPlayers([{ name: "Alice" }, { name: "Bob" }])
    const tally = getVoteTally({ Alice: HIDDEN_VOTE }, players)
    expect(tally.votedPlayers).toEqual(["Alice"])
    expect(tally.missingVoters).toEqual(["Bob"])
    expect(tally.byTarget).toEqual({})
    expect(tally.leaders).toEqual([])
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
    const getRound = (
        votesRevealed: boolean,
        voteCandidates: string[] | null = null,
    ) => ({
        players,
        votesRevealed,
        voteCandidates,
    })
    const canReveal = (votes: Record<string, string>, connected = everyone) =>
        canRevealVotes(getVoteTally(votes, players), connected)

    test("votes can be revealed once every connected player has voted", () => {
        expect(canReveal({})).toBe(false)
        expect(canReveal({ Alice: "Bob", Carol: "Bob" })).toBe(false)
        expect(canReveal({ Alice: "Bob", Carol: "Bob", Bob: "Alice" })).toBe(true)
        // Offline players don't block the vote, but there must be something to reveal
        expect(canReveal({ Alice: "Bob", Carol: "Bob" }, ["Alice", "Carol"])).toBe(true)
        expect(canReveal({}, ["Dave"])).toBe(false)
    })

    test("nobody until the votes are revealed", () => {
        const tally = getVoteTally({ Alice: "Bob", Carol: "Bob", Bob: "Alice" }, players)
        expect(getEjectable(tally, getRound(false), everyone)).toEqual([])
        expect(getEjectable(tally, getRound(true), everyone)).toEqual(["Bob"])
    })

    test("only the tied players on a tie", () => {
        const tally = getVoteTally({ Alice: "Bob", Bob: "Alice" }, players)
        expect(getEjectable(tally, getRound(true), everyone).sort()).toEqual([
            "Alice",
            "Bob",
        ])
    })

    test("anyone the vote is about when nobody can vote", () => {
        const tally = getVoteTally({}, players)
        expect(getEjectable(tally, getRound(false), ["Dave"])).toEqual([
            "Alice",
            "Bob",
            "Carol",
        ])
        expect(getEjectable(tally, getRound(false, ["Bob", "Carol"]), [])).toEqual([
            "Bob",
            "Carol",
        ])
        expect(getEjectable(tally, getRound(false), ["Alice"])).toEqual([])
    })
})
