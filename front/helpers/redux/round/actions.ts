import { RoundSetup } from "helpers/undercover"

export enum ROUND_STEP {
    INITIALISATION,
    DISTRIBUTION,
    VOTE,
    CONCLUSION,
}

interface InitRound extends RoundSetup {
    type: "INIT_ROUND"
}

interface NextStepAction {
    type: "NEXT_STEP"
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

/** Shows who voted for whom, and closes the vote */
interface RevealVotes {
    type: "REVEAL_VOTES"
}

/** After a tie: everyone votes again, only between the tied players */
interface StartRevote {
    type: "START_REVOTE"
}

interface KillPlayer {
    type: "KILL_PLAYER"
    playerName: string
    /** Next speaker if the round continues */
    nextStarterName: string | null
}

interface IncrementVoteNumber {
    type: "INCR_VOTE_NB"
}

interface SetScoreAdd {
    type: "SET_SCORE_ADDED"
}

interface MrWhiteGuessCorrect {
    type: "MW_GUESS_CORRECT"
    nextStarterName: string | null
}

interface MrWhiteGuessWrong {
    type: "MW_GUESS_WRONG"
    nextStarterName: string | null
}

interface SubmitMrWhiteGuess {
    type: "SUBMIT_MR_WHITE_GUESS"
    guess: string
}

export type ActionsRound =
    | InitRound
    | NextStepAction
    | MarkWordSeen
    | CastVote
    | RevealVotes
    | StartRevote
    | KillPlayer
    | IncrementVoteNumber
    | SetScoreAdd
    | MrWhiteGuessCorrect
    | MrWhiteGuessWrong
    | SubmitMrWhiteGuess
