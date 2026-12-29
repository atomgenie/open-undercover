import {
    createContext,
    Dispatch,
    PropsWithChildren,
    Reducer,
    useCallback,
    useContext,
    useEffect,
    useReducer,
} from "react"
import { PlayerRound } from "types/player"
import { ActionsRound, ROUND_STEP } from "./actions"
import {
    getCivilsAlive,
    getUndercoverAlive,
    isCivilsWin,
    isEnd,
    isUndercoversWin,
} from "helpers/undercover"
import { useStoreState } from "helpers/redux"
import { useSession } from "helpers/session"

export type RoundReveal =
    | { id: number; type: "eject"; playerName: string }
    | { id: number; type: "mr_white_guess"; playerName: string; isCorrect: boolean }

export type RoundWinner = "civilians" | "undercovers" | "mr_white" | null

export interface RoundState {
    roundStep: ROUND_STEP
    players: PlayerRound[]
    validWord: string
    undercoverWord: string
    wordPairIndex: number
    validWordIndex: 0 | 1
    voteNuber: number
    isEnd: boolean
    scoreAdded: boolean
    mrWhiteGuessing: string | null
    /** Mr. White found the civilians' word (earns the guess bonus) */
    mrWhiteGuessedCorrectly: boolean
    /** Mr. White's correct guess ended the round with a Mr. White win */
    mrWhiteWin: boolean
    /** Snapshot of the game setting, taken when the round starts */
    continueAfterMrWhiteGuess: boolean
    /** Player picked to open the current discussion */
    starterName: string | null
    /** Players who have confirmed viewing their word (multi-phone mode) */
    wordSeenBy: string[]
    /** Active votes for the current elimination: voterName -> targetName */
    votes: Record<string, string>
    /** Latest ejection or Mr. White guess announcement, synced across devices */
    lastReveal: RoundReveal | null
    /** Public count of living undercovers + Mr. White (safe when roles are redacted) */
    undercoversAliveCount: number
    /** Public outcome flag (safe when roles are redacted) */
    winner: RoundWinner
}

export const initalState: RoundState = {
    roundStep: ROUND_STEP.INITIALISATION,
    players: [],
    validWord: "",
    undercoverWord: "",
    wordPairIndex: 0,
    validWordIndex: 0,
    voteNuber: 0,
    isEnd: false,
    scoreAdded: false,
    mrWhiteGuessing: null,
    mrWhiteGuessedCorrectly: false,
    mrWhiteWin: false,
    continueAfterMrWhiteGuess: false,
    starterName: null,
    wordSeenBy: [],
    votes: {},
    lastReveal: null,
    undercoversAliveCount: 0,
    winner: null,
}

export const StoreRoundContext = createContext<{
    state: RoundState
    dispatcher: Dispatch<ActionsRound>
}>({
    state: initalState,
    dispatcher: () => {},
})

const getNextRoundStep = (step: ROUND_STEP): ROUND_STEP => {
    switch (step) {
        case ROUND_STEP.INITIALISATION:
            return ROUND_STEP.DISTRIBUTION
        case ROUND_STEP.DISTRIBUTION:
            return ROUND_STEP.VOTE
        case ROUND_STEP.VOTE:
            return ROUND_STEP.CONCLUSION
        case ROUND_STEP.CONCLUSION:
            return ROUND_STEP.INITIALISATION
    }
}

export const roundReducer: Reducer<RoundState, ActionsRound> = (state, action) => {
    if (action.type === "HYDRATE_ROUND") {
        // Keep the host's authoritative public counters/winner intact even when
        // living players' secret roles are redacted on child devices.
        return { ...initalState, ...action.state }
    }

    let newState: RoundState = state

    switch (action.type) {
        case "INIT_ROUND":
            newState = {
                ...initalState,
                roundStep: ROUND_STEP.DISTRIBUTION,
                players: action.players.map(p => ({ ...p, eliminatedAtVote: null })),
                validWord: action.validWord,
                undercoverWord: action.undercoverWord,
                wordPairIndex: action.wordPairIndex,
                validWordIndex: action.validWordIndex,
                continueAfterMrWhiteGuess: action.continueAfterMrWhiteGuess,
                starterName: action.starterName,
            }
            break
        case "SET_PLAYERS_ROUND":
            newState = {
                ...state,
                players: action.players.map(p => ({ ...p, eliminatedAtVote: null })),
            }
            break
        case "NEXT_STEP":
            newState = {
                ...state,
                roundStep: getNextRoundStep(state.roundStep),
            }
            break
        case "SET_WORDS":
            newState = {
                ...state,
                undercoverWord: action.undercoverWord,
                validWord: action.validWord,
                wordPairIndex: action.wordPairIndex,
                validWordIndex: action.validWordIndex,
            }
            break
        case "SET_RULES":
            newState = {
                ...state,
                continueAfterMrWhiteGuess: action.continueAfterMrWhiteGuess,
            }
            break
        case "SET_STARTER":
            newState = {
                ...state,
                starterName: action.starterName,
            }
            break
        case "MARK_WORD_SEEN":
            if (state.wordSeenBy.includes(action.playerName)) {
                return state
            }
            newState = {
                ...state,
                wordSeenBy: [...state.wordSeenBy, action.playerName],
            }
            return newState
        case "CAST_VOTE": {
            if (state.isEnd || state.mrWhiteGuessing) {
                return state
            }
            const voter = state.players.find(p => p.name === action.voterName && p.alive)
            if (!voter) {
                return state
            }
            const nextVotes = { ...state.votes }
            if (action.targetName === null) {
                delete nextVotes[action.voterName]
            } else {
                const target = state.players.find(
                    p => p.name === action.targetName && p.alive,
                )
                if (!target || target.name === voter.name) {
                    return state
                }
                nextVotes[action.voterName] = action.targetName
            }
            return {
                ...state,
                votes: nextVotes,
            }
        }
        case "KILL_PLAYER":
            if (!state.isEnd) {
                const killedPlayer = state.players.find(p => p.name === action.playerName)
                if (!killedPlayer || !killedPlayer.alive) {
                    return state
                }
                const newPlayers = state.players.map(player => {
                    if (player.name !== action.playerName) {
                        return player
                    }

                    return {
                        ...player,
                        alive: false,
                        eliminatedAtVote: state.voteNuber,
                    }
                })
                const nextRevealId = (state.lastReveal?.id ?? 0) + 1
                newState = {
                    ...state,
                    players: newPlayers,
                    votes: {},
                    mrWhiteGuessing: killedPlayer.isMrWhite ? killedPlayer.name : null,
                    lastReveal: killedPlayer.isMrWhite
                        ? state.lastReveal
                        : {
                              id: nextRevealId,
                              type: "eject",
                              playerName: killedPlayer.name,
                          },
                    starterName:
                        action.nextStarterName !== undefined
                            ? action.nextStarterName
                            : state.starterName,
                }
            } else {
                newState = state
            }
            break
        case "INCR_VOTE_NB":
            newState = {
                ...state,
                voteNuber: state.voteNuber + 1,
            }
            break
        case "RESET":
            return initalState
        case "SET_SCORE_ADDED":
            newState = {
                ...state,
                scoreAdded: true,
            }
            break
        case "MW_GUESS_CORRECT": {
            const nextRevealId = (state.lastReveal?.id ?? 0) + 1
            const guesser = state.mrWhiteGuessing ?? ""
            if (state.continueAfterMrWhiteGuess) {
                // Mr. White keeps the bonus, but the round goes on as usual
                newState = {
                    ...state,
                    mrWhiteGuessing: null,
                    mrWhiteGuessedCorrectly: true,
                    lastReveal: {
                        id: nextRevealId,
                        type: "mr_white_guess",
                        playerName: guesser,
                        isCorrect: true,
                    },
                    starterName:
                        action.nextStarterName !== undefined
                            ? action.nextStarterName
                            : state.starterName,
                }
                break
            }

            newState = {
                ...state,
                mrWhiteGuessing: null,
                mrWhiteGuessedCorrectly: true,
                mrWhiteWin: true,
                isEnd: true,
                winner: "mr_white",
                undercoversAliveCount: getUndercoverAlive(state.players),
                lastReveal: {
                    id: nextRevealId,
                    type: "mr_white_guess",
                    playerName: guesser,
                    isCorrect: true,
                },
            }
            return newState
        }
        case "MW_GUESS_WRONG": {
            const nextRevealId = (state.lastReveal?.id ?? 0) + 1
            const guesser = state.mrWhiteGuessing ?? ""
            newState = {
                ...state,
                mrWhiteGuessing: null,
                lastReveal: {
                    id: nextRevealId,
                    type: "mr_white_guess",
                    playerName: guesser,
                    isCorrect: false,
                },
                starterName:
                    action.nextStarterName !== undefined
                        ? action.nextStarterName
                        : state.starterName,
            }
            break
        }
        case "SUBMIT_MR_WHITE_GUESS":
            // Handled by controller/session layer before reducing to MW_GUESS_CORRECT/WRONG
            return state
    }

    if (newState.players.length > 0) {
        const civilsAlives = getCivilsAlive(newState.players)
        const undercoversAlives = getUndercoverAlive(newState.players)
        const ended = newState.mrWhiteGuessing
            ? false
            : isEnd(undercoversAlives, civilsAlives)
        const winner: RoundWinner = newState.mrWhiteWin
            ? "mr_white"
            : ended
              ? isCivilsWin(undercoversAlives)
                  ? "civilians"
                  : isUndercoversWin(undercoversAlives, civilsAlives)
                    ? "undercovers"
                    : null
              : null

        newState = {
            ...newState,
            undercoversAliveCount: undercoversAlives,
            isEnd: ended,
            winner,
        }
    }

    return newState
}

export const StoreRoundProvider: React.FC<PropsWithChildren> = ({ children }) => {
    const [localState, localDispatch] = useReducer(roundReducer, initalState)
    const { roundId } = useStoreState()
    const session = useSession()

    useEffect(() => {
        return session.registerRoundBridge(localDispatch)
    }, [session.registerRoundBridge])

    useEffect(() => {
        if (session.mode === "host") {
            session.publishRoundState(localState, roundId)
        }
    }, [localState, roundId, session.mode, session.publishRoundState])

    const dispatcher: Dispatch<ActionsRound> = useCallback(
        action => {
            if (session.mode !== "client") {
                localDispatch(action)
                return
            }

            switch (action.type) {
                case "MARK_WORD_SEEN":
                    session.sendIntent({ type: "MARK_WORD_SEEN" })
                    return
                case "CAST_VOTE":
                    session.sendIntent({
                        type: "CAST_VOTE",
                        targetName: action.targetName,
                    })
                    return
                case "SUBMIT_MR_WHITE_GUESS":
                    session.sendIntent({
                        type: "SUBMIT_MR_WHITE_GUESS",
                        guess: action.guess,
                    })
                    return
            }
        },
        [session.mode, session.sendIntent],
    )

    const effectiveState =
        session.mode === "client" &&
        session.syncedRound &&
        session.syncedRound.roundId === roundId
            ? session.syncedRound.roundState
            : localState

    return (
        <StoreRoundContext.Provider value={{ state: effectiveState, dispatcher }}>
            {children}
        </StoreRoundContext.Provider>
    )
}

export const useRoundDispatcher = () => {
    const { dispatcher } = useContext(StoreRoundContext)
    return dispatcher
}

export const useRoundState = () => {
    const { state } = useContext(StoreRoundContext)
    return state
}
