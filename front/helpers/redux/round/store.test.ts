import { describe, expect, test } from "bun:test"
import { PlayerRound } from "types/player"
import { ActionsRound, ROUND_STEP } from "./actions"
import { initalState, roundReducer, RoundState } from "./store"

const makePlayer = (name: string, role: Partial<PlayerRound> = {}): PlayerRound => ({
    name,
    isUndercover: false,
    isMrWhite: false,
    alive: true,
    eliminatedAtVote: null,
    ...role,
})

const start = (...actions: ActionsRound[]): RoundState =>
    actions.reduce(roundReducer, {
        ...initalState,
        roundStep: ROUND_STEP.VOTE,
        players: [
            makePlayer("Alice"),
            makePlayer("Bob"),
            makePlayer("Carol"),
            makePlayer("Dave", { isUndercover: true }),
            makePlayer("Eve", { isMrWhite: true }),
        ],
    })

const vote = (voterName: string, targetName: string | null): ActionsRound => ({
    type: "CAST_VOTE",
    voterName,
    targetName,
})

describe("CAST_VOTE", () => {
    test("records, changes and clears a vote", () => {
        expect(start(vote("Alice", "Bob"), vote("Alice", "Dave")).votes).toEqual({
            Alice: "Dave",
        })
        expect(start(vote("Alice", "Bob"), vote("Alice", null)).votes).toEqual({})
    })

    test("ignores votes for oneself, by strangers, and outside of the vote", () => {
        expect(start(vote("Alice", "Alice"), vote("Zoe", "Bob")).votes).toEqual({})

        const distribution = { ...start(), roundStep: ROUND_STEP.DISTRIBUTION }
        expect(roundReducer(distribution, vote("Alice", "Bob"))).toBe(distribution)
    })

    test("votes are cleared by an ejection", () => {
        const state = start(vote("Alice", "Bob"), {
            type: "KILL_PLAYER",
            playerName: "Bob",
            nextStarterName: "Alice",
        })
        expect(state.votes).toEqual({})
        expect(state.starterName).toBe("Alice")
        expect(state.lastReveal).toEqual({ id: 1, type: "eject", playerName: "Bob" })
    })
})

describe("revealing the votes", () => {
    const reveal: ActionsRound = { type: "REVEAL_VOTES" }
    const revote: ActionsRound = { type: "START_REVOTE" }
    const tie = [vote("Alice", "Bob"), vote("Bob", "Alice")]

    test("needs a vote, then closes the vote", () => {
        expect(start(reveal).votesRevealed).toBe(false)

        const revealed = start(vote("Alice", "Bob"), reveal, vote("Alice", "Carol"))
        expect(revealed.votesRevealed).toBe(true)
        expect(revealed.votes).toEqual({ Alice: "Bob" })
    })

    test("a tie can be voted again, only between the tied players", () => {
        const state = start(...tie, reveal, revote)
        expect(state.votesRevealed).toBe(false)
        expect(state.votes).toEqual({})
        expect(state.voteCandidates?.slice().sort()).toEqual(["Alice", "Bob"])

        const next = [vote("Carol", "Dave"), vote("Carol", "Bob")].map(
            action => roundReducer(state, action).votes,
        )
        expect(next).toEqual([{}, { Carol: "Bob" }])
    })

    test("there is no second vote before the reveal, or without a tie", () => {
        expect(start(...tie, revote).voteCandidates).toBeNull()
        expect(start(vote("Alice", "Bob"), reveal, revote).voteCandidates).toBeNull()
    })

    test("an ejection opens a new vote on everyone", () => {
        const state = start(...tie, reveal, revote, vote("Carol", "Bob"), reveal, {
            type: "KILL_PLAYER",
            playerName: "Bob",
            nextStarterName: "Alice",
        })
        expect(state.votesRevealed).toBe(false)
        expect(state.voteCandidates).toBeNull()
        expect(state.votes).toEqual({})
    })
})

describe("Mr. White", () => {
    const ejectEve: ActionsRound = {
        type: "KILL_PLAYER",
        playerName: "Eve",
        nextStarterName: "Alice",
    }

    test("a correct guess ends the round for good", () => {
        const guessed = start(ejectEve, {
            type: "MW_GUESS_CORRECT",
            nextStarterName: "Alice",
        })
        expect(guessed.isEnd).toBe(true)
        expect(guessed.winner).toBe("mr_white")

        const conclusion = roundReducer(guessed, { type: "NEXT_STEP" })
        expect(conclusion.isEnd).toBe(true)
        expect(conclusion.winner).toBe("mr_white")
    })

    test("a wrong guess lets the round continue", () => {
        const state = start(ejectEve, {
            type: "MW_GUESS_WRONG",
            nextStarterName: "Bob",
        })
        expect(state.isEnd).toBe(false)
        expect(state.mrWhiteGuessing).toBeNull()
        expect(state.starterName).toBe("Bob")
    })
})
