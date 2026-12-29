import { describe, expect, test } from "bun:test"
import * as Y from "yjs"
import { GAME_STEPS, initialState, State } from "helpers/redux/store"
import { initalState as initialRoundState, RoundState } from "helpers/redux/round/store"
import { ROUND_STEP } from "helpers/redux/round/actions"
import { HIDDEN_VOTE } from "helpers/undercover"
import { WORDS } from "helpers/words"
import {
    getPlayerSecret,
    projectRoundStateForPublic,
    readGameStateFromYDoc,
    readRoundStateFromYDoc,
    writeGameStateToYDoc,
    writeRoundStateToYDoc,
} from "./sync"

const makeRoundState = (step: ROUND_STEP): RoundState => ({
    ...initialRoundState,
    roundStep: step,
    validWord: WORDS[0].fr[0],
    undercoverWord: WORDS[0].fr[1],
    wordPairIndex: 0,
    validWordIndex: 0,
    undercoversAliveCount: 1,
    players: [
        {
            name: "Alice",
            isUndercover: false,
            isMrWhite: false,
            alive: true,
            eliminatedAtVote: null,
        },
        {
            name: "Bob",
            isUndercover: true,
            isMrWhite: false,
            alive: true,
            eliminatedAtVote: null,
        },
        {
            name: "Carol",
            isUndercover: false,
            isMrWhite: true,
            alive: false,
            eliminatedAtVote: 1,
        },
    ],
})

describe("projectRoundStateForPublic", () => {
    test("redacts living players' roles and words during active round", () => {
        const projected = projectRoundStateForPublic(makeRoundState(ROUND_STEP.VOTE))

        expect(projected.validWord).toBe("")
        expect(projected.undercoverWord).toBe("")
        expect(projected.undercoversAliveCount).toBe(1)

        // Living undercover is redacted
        const bob = projected.players.find(p => p.name === "Bob")
        expect(bob?.isUndercover).toBe(false)
        expect(bob?.isMrWhite).toBe(false)

        // Eliminated Mr. White stays revealed
        const carol = projected.players.find(p => p.name === "Carol")
        expect(carol?.isMrWhite).toBe(true)
    })

    test("reveals everything once the round reaches CONCLUSION", () => {
        const full = makeRoundState(ROUND_STEP.CONCLUSION)
        const projected = projectRoundStateForPublic(full)

        expect(projected.validWord).toBe(full.validWord)
        expect(projected.undercoverWord).toBe(full.undercoverWord)
        expect(projected.players.find(p => p.name === "Bob")?.isUndercover).toBe(true)
    })
})

describe("hidden votes", () => {
    const voting = (votesRevealed: boolean): RoundState => ({
        ...makeRoundState(ROUND_STEP.VOTE),
        votes: { Alice: "Bob", Bob: "Alice" },
        votesRevealed,
    })

    test("other phones see who voted, and for whom only once revealed", () => {
        expect(projectRoundStateForPublic(voting(false)).votes).toEqual({
            Alice: HIDDEN_VOTE,
            Bob: HIDDEN_VOTE,
        })
        expect(projectRoundStateForPublic(voting(true)).votes).toEqual({
            Alice: "Bob",
            Bob: "Alice",
        })
    })

    test("each player still knows their own vote", () => {
        expect(getPlayerSecret(voting(false), 1, "Alice")?.vote).toBe("Bob")
        expect(getPlayerSecret(voting(false), 1, "Carol")?.vote).toBeNull()
    })
})

describe("getPlayerSecret", () => {
    test("gives civilians and undercovers their respective words in all 3 languages", () => {
        const state = makeRoundState(ROUND_STEP.DISTRIBUTION)
        const aliceSecret = getPlayerSecret(state, 2, "Alice")
        const bobSecret = getPlayerSecret(state, 2, "Bob")
        const carolSecret = getPlayerSecret(state, 2, "Carol")

        expect(aliceSecret).toEqual({
            roundId: 2,
            playerName: "Alice",
            isMrWhite: false,
            words: { fr: WORDS[0].fr[0], en: WORDS[0].en[0], es: WORDS[0].es[0] },
            vote: null,
        })
        expect(bobSecret).toEqual({
            roundId: 2,
            playerName: "Bob",
            isMrWhite: false,
            words: { fr: WORDS[0].fr[1], en: WORDS[0].en[1], es: WORDS[0].es[1] },
            vote: null,
        })
        expect(carolSecret).toEqual({
            roundId: 2,
            playerName: "Carol",
            isMrWhite: true,
            words: null,
            vote: null,
        })
    })
})

describe("Y.Doc game and round sync", () => {
    test("syncs game state and photos between two Y.Docs while keeping darkMode local", () => {
        const hostDoc = new Y.Doc()
        const clientDoc = new Y.Doc()

        const hostState: State = {
            ...initialState,
            gameStep: GAME_STEPS.INIT,
            darkMode: true,
            mrWhite: true,
            players: [
                { name: "Alice", score: 10, photo: "data:image/jpeg;base64,AAA" },
                { name: "Bob", score: 0 },
            ],
        }

        writeGameStateToYDoc(hostDoc, hostState, "Alice", ["Alice", "Bob"])
        Y.applyUpdate(clientDoc, Y.encodeStateAsUpdate(hostDoc))

        const result = readGameStateFromYDoc(clientDoc, false)
        expect(result).not.toBeNull()
        expect(result!.state.darkMode).toBe(false)
        expect(result!.state.mrWhite).toBe(true)
        expect(result!.state.players).toEqual(hostState.players)
        expect(result!.hostPlayerName).toBe("Alice")
        expect(result!.connectedPlayers).toEqual(["Alice", "Bob"])
    })

    test("never shares the played pairs, which include the current one", () => {
        const doc = new Y.Doc()
        writeGameStateToYDoc(doc, { ...initialState, playedPairs: [4, 2] }, "Alice", [])

        expect(doc.getMap("game").has("playedPairs")).toBe(false)
        expect(readGameStateFromYDoc(doc, false)?.state.playedPairs).toEqual([])
    })

    test("syncs redacted round state through Y.Doc", () => {
        const hostDoc = new Y.Doc()
        const clientDoc = new Y.Doc()

        writeRoundStateToYDoc(hostDoc, makeRoundState(ROUND_STEP.VOTE), 3)
        Y.applyUpdate(clientDoc, Y.encodeStateAsUpdate(hostDoc))

        const read = readRoundStateFromYDoc(clientDoc)
        expect(read?.roundId).toBe(3)
        expect(read?.roundState.validWord).toBe("")
        expect(read?.roundState.undercoversAliveCount).toBe(1)
        expect(read?.roundState.players.find(p => p.name === "Bob")?.isUndercover).toBe(
            false,
        )
    })
})
