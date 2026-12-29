import { PlayerRound } from "types/player"
import { RoundState } from "./store"

export enum ROUND_STEP {
    INITIALISATION,
    DISTRIBUTION,
    VOTE,
    CONCLUSION,
}

interface InitRound {
    type: "INIT_ROUND"
    players: PlayerRound[]
    validWord: string
    undercoverWord: string
    wordPairIndex: number
    validWordIndex: 0 | 1
    continueAfterMrWhiteGuess: boolean
    starterName: string | null
}

interface SetPlayersRound {
    type: "SET_PLAYERS_ROUND"
    players: PlayerRound[]
}

interface NextStepAction {
    type: "NEXT_STEP"
}

interface SetWords {
    type: "SET_WORDS"
    validWord: string
    undercoverWord: string
    wordPairIndex: number
    validWordIndex: 0 | 1
}

interface SetRules {
    type: "SET_RULES"
    continueAfterMrWhiteGuess: boolean
}

interface SetStarter {
    type: "SET_STARTER"
    starterName: string | null
}

interface MarkWordSeen {
    type: "MARK_WORD_SEEN"
    playerName: string
}

interface CastVote {
    type: "CAST_VOTE"
    voterName: string
    /** Null clears the player's current vote */
    targetName: string | null
}

interface KillPlayer {
    type: "KILL_PLAYER"
    playerName: string
    /** Next speaker if the round continues */
    nextStarterName?: string | null
}

interface IncrementVoteNumber {
    type: "INCR_VOTE_NB"
}

interface Reset {
    type: "RESET"
}

interface SetScoreAdd {
    type: "SET_SCORE_ADDED"
}

interface MrWhiteGuessCorrect {
    type: "MW_GUESS_CORRECT"
    nextStarterName?: string | null
}

interface MrWhiteGuessWrong {
    type: "MW_GUESS_WRONG"
    nextStarterName?: string | null
}

interface SubmitMrWhiteGuess {
    type: "SUBMIT_MR_WHITE_GUESS"
    guess: string
}

interface HydrateRound {
    type: "HYDRATE_ROUND"
    state: Partial<RoundState>
}

export type ActionsRound =
    | InitRound
    | SetPlayersRound
    | NextStepAction
    | SetWords
    | SetRules
    | SetStarter
    | MarkWordSeen
    | CastVote
    | KillPlayer
    | IncrementVoteNumber
    | Reset
    | SetScoreAdd
    | MrWhiteGuessCorrect
    | MrWhiteGuessWrong
    | SubmitMrWhiteGuess
    | HydrateRound
