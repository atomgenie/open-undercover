import {
    createContext,
    Dispatch,
    PropsWithChildren,
    Reducer,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useReducer,
    useRef,
} from "react"

import { Player } from "types/player"
import { getMaxUndercovers, recordPlayedPair, recordStarter } from "helpers/undercover"
import { useSession } from "helpers/session"
import { Actions } from "./actions"

export enum GAME_STEPS {
    EMPTY,
    INIT,
    STARTED,
}

export interface State {
    players: Player[]
    gameRound: number
    gameStep: GAME_STEPS
    darkMode: boolean
    undercovers: number
    mrWhite: boolean
    /** When true, Mr. White guessing the word right scores but doesn't end the round */
    continueAfterMrWhiteGuess: boolean
    roundId: number
    /**
     * Word pairs already played, kept from one game to the next. Never shared with the
     * other phones: the last one is the current pair
     */
    playedPairs: number[]
}

export const initialState: State = {
    players: [],
    gameRound: 0,
    gameStep: GAME_STEPS.EMPTY,
    darkMode: false,
    undercovers: 1,
    mrWhite: false,
    continueAfterMrWhiteGuess: false,
    roundId: 0,
    playedPairs: [],
}

const StoreContext = createContext<{
    state: State
    dispatch: Dispatch<Actions>
}>({ state: initialState, dispatch: () => {} })

export const gameReducer: Reducer<State, Actions> = (state, action) => {
    switch (action.type) {
        case "HYDRATE":
            return { ...initialState, ...action.state }
        case "CLEAR":
            return {
                ...initialState,
                darkMode: state.darkMode,
                playedPairs: state.playedPairs,
            }
        case "INIT":
            return {
                ...state,
                gameStep: GAME_STEPS.INIT,
            }
        case "START_HOST_ROOM":
            return {
                ...initialState,
                darkMode: state.darkMode,
                playedPairs: state.playedPairs,
                gameStep: GAME_STEPS.INIT,
                players: [action.hostPlayer],
            }
        case "START":
            return {
                ...state,
                gameStep: GAME_STEPS.STARTED,
            }
        case "SET_PLAYERS":
            return {
                ...state,
                players: action.players,
            }
        case "DARK_MODE":
            return {
                ...state,
                darkMode: !state.darkMode,
            }
        case "ADD_PLAYER":
            // Players are identified by name, and joins come from several phones
            if (state.players.some(player => player.name === action.player.name)) {
                return state
            }
            return {
                ...state,
                players: [...state.players, action.player],
            }
        case "DELETE_PLAYER": {
            const players = state.players.filter(
                player => player.name !== action.playerName,
            )
            const max = getMaxUndercovers(players.length, state.mrWhite)
            return {
                ...state,
                players,
                undercovers: Math.min(state.undercovers, Math.max(1, max)),
            }
        }
        case "MOVE_PLAYER": {
            const from = state.players.findIndex(
                player => player.name === action.playerName,
            )
            const to = from + action.offset
            if (from === -1 || to < 0 || to >= state.players.length) {
                return state
            }

            const players = [...state.players]
            ;[players[from], players[to]] = [players[to], players[from]]
            return {
                ...state,
                players,
            }
        }
        case "RESTART_ROUND":
            return {
                ...state,
                roundId: state.roundId + 1,
            }
        case "SET_UNDERCOVERS": {
            const maxUndercovers = getMaxUndercovers(state.players.length, state.mrWhite)
            if (action.amount < 1 || action.amount > maxUndercovers) {
                return state
            }

            return {
                ...state,
                undercovers: action.amount,
            }
        }
        case "SET_MR_WHITE": {
            const max = getMaxUndercovers(state.players.length, action.enabled)
            const newUndercovers = Math.min(state.undercovers, Math.max(1, max))
            return {
                ...state,
                mrWhite: action.enabled,
                undercovers: newUndercovers,
            }
        }
        case "SET_CONTINUE_AFTER_MR_WHITE_GUESS":
            return {
                ...state,
                continueAfterMrWhiteGuess: action.enabled,
            }
        case "SET_PLAYER_LANGUAGE":
            return {
                ...state,
                players: state.players.map(player =>
                    player.name === action.playerName
                        ? { ...player, language: action.language }
                        : player,
                ),
            }
        case "SET_PLAYER_PHOTO":
            return {
                ...state,
                players: state.players.map(player =>
                    player.name === action.playerName
                        ? { ...player, photo: action.photo }
                        : player,
                ),
            }
        case "RECORD_STARTER":
            return {
                ...state,
                players: recordStarter(state.players, action.playerName),
            }
        case "RECORD_PAIR":
            return {
                ...state,
                playedPairs: recordPlayedPair(state.playedPairs, action.wordPairIndex),
            }
        case "ADD_SCORE":
            return {
                ...state,
                players: state.players.map(player => {
                    const score = action.score.find(
                        score => score.playerName === player.name,
                    )

                    if (!score) {
                        return player
                    }

                    return {
                        ...player,
                        score: player.score + score.amount,
                    }
                }),
            }
    }
}

export const StoreProvider: React.FC<PropsWithChildren> = ({ children }) => {
    const [localState, localDispatch] = useReducer(gameReducer, initialState)
    const session = useSession()
    const isFirstRender = useRef(true)
    const darkModeRef = useRef(localState.darkMode)
    darkModeRef.current = localState.darkMode

    useEffect(() => {
        return session.registerGameBridge(localDispatch, () => darkModeRef.current)
    }, [session.registerGameBridge])

    useEffect(() => {
        const saved = localStorage.getItem("OPEN_UNDERCOVER_STATE")
        if (saved) {
            try {
                const parsed = JSON.parse(saved)
                const now = new Date().getTime()
                if (now - parsed.timestamp < 24 * 60 * 60 * 1000) {
                    localDispatch({ type: "HYDRATE", state: parsed.state })
                } else {
                    // Too old to resume, but still avoid the pairs played back then
                    localDispatch({
                        type: "HYDRATE",
                        state: { playedPairs: parsed.state?.playedPairs ?? [] },
                    })
                }
            } catch (e) {
                console.error("Failed to load state", e)
            }
        }
    }, [])

    useEffect(() => {
        if (isFirstRender.current) {
            isFirstRender.current = false
            return
        }
        // Do not overwrite local saved state with a remote host's state
        if (session.mode === "client") {
            return
        }
        const saveData = {
            state: localState,
            timestamp: new Date().getTime(),
        }
        try {
            localStorage.setItem("OPEN_UNDERCOVER_STATE", JSON.stringify(saveData))
        } catch (e) {
            // Storage full (photos add up): the game goes on, only unsaved
            console.error("Failed to save state", e)
        }
    }, [localState, session.mode])

    useEffect(() => {
        if (session.mode === "host") {
            session.publishGameState(localState)
        }
    }, [localState, session.mode, session.publishGameState])

    const dispatch: Dispatch<Actions> = useCallback(
        action => {
            if (session.mode !== "client") {
                localDispatch(action)
                return
            }

            if (action.type === "DARK_MODE") {
                localDispatch(action)
                return
            }

            if (
                action.type === "SET_PLAYER_PHOTO" &&
                action.playerName === session.myPlayerName
            ) {
                session.sendIntent({ type: "SET_PLAYER_PHOTO", photo: action.photo })
                return
            }

            if (
                action.type === "SET_PLAYER_LANGUAGE" &&
                action.playerName === session.myPlayerName
            ) {
                session.sendIntent({
                    type: "SET_PLAYER_LANGUAGE",
                    language: action.language,
                })
            }
        },
        [session.mode, session.myPlayerName, session.sendIntent],
    )

    const effectiveState: State = useMemo(() => {
        if (session.mode === "client" && session.syncedGameState) {
            return {
                ...session.syncedGameState,
                darkMode: localState.darkMode,
            }
        }
        return localState
    }, [localState, session.mode, session.syncedGameState])

    return (
        <StoreContext.Provider value={{ state: effectiveState, dispatch }}>
            {children}
        </StoreContext.Provider>
    )
}

export const useStoreDispatch = () => {
    const { dispatch } = useContext(StoreContext)
    return dispatch
}

export const useStoreState = () => {
    const { state } = useContext(StoreContext)
    return state
}
