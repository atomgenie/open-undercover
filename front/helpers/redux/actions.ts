import { Language } from "helpers/words"
import { Player } from "types/player"

interface CleanAction {
    type: "CLEAR"
}

interface InitAction {
    type: "INIT"
}

interface StartAction {
    type: "START"
}

interface SetPlayersAction {
    type: "SET_PLAYERS"
    players: Player[]
}

interface TriggerDarkMode {
    type: "DARK_MODE"
}

interface AddPlayer {
    type: "ADD_PLAYER"
    player: Player
}

interface DeletePlayer {
    type: "DELETE_PLAYER"
    playerName: string
}

interface MovePlayer {
    type: "MOVE_PLAYER"
    playerName: string
    offset: -1 | 1
}

interface SetUndercovers {
    type: "SET_UNDERCOVERS"
    amount: number
}

interface SetMrWhite {
    type: "SET_MR_WHITE"
    enabled: boolean
}

interface SetContinueAfterMrWhiteGuess {
    type: "SET_CONTINUE_AFTER_MR_WHITE_GUESS"
    enabled: boolean
}

interface AddScore {
    type: "ADD_SCORE"
    score: { playerName: string; amount: number }[]
}

interface RecordStarter {
    type: "RECORD_STARTER"
    playerName: string
}

/** Remembers a word pair, so it isn't drawn again */
interface RecordPair {
    type: "RECORD_PAIR"
    wordPairIndex: number
}

interface HydrateAction {
    type: "HYDRATE"
    state: any
}

interface RestartRound {
    type: "RESTART_ROUND"
}

interface StartHostRoom {
    type: "START_HOST_ROOM"
    hostPlayer: Player
}

interface SetPlayerLanguage {
    type: "SET_PLAYER_LANGUAGE"
    playerName: string
    language: Language
}

interface SetPlayerPhoto {
    type: "SET_PLAYER_PHOTO"
    playerName: string
    /** Leave out to remove the photo */
    photo?: string
}

export type Actions =
    | CleanAction
    | InitAction
    | StartAction
    | StartHostRoom
    | SetPlayersAction
    | TriggerDarkMode
    | AddPlayer
    | DeletePlayer
    | MovePlayer
    | SetUndercovers
    | SetMrWhite
    | SetContinueAfterMrWhiteGuess
    | AddScore
    | RecordStarter
    | RecordPair
    | HydrateAction
    | SetPlayerLanguage
    | SetPlayerPhoto
    | RestartRound
