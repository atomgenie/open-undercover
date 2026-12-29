import * as Y from "yjs"
import { State, initialState } from "helpers/redux/store"
import { RoundState, initalState as initialRoundState } from "helpers/redux/round/store"
import { ROUND_STEP } from "helpers/redux/round/actions"
import { HIDDEN_VOTE } from "helpers/undercover"
import { WORDS } from "helpers/words"
import { Player } from "types/player"
import { PlayerSecret } from "./types"

const GAME_MAP = "game"
const PHOTOS_MAP = "photos"
const ROUND_MAP = "round"
const META_MAP = "meta"

/**
 * Redacts secret words, living players' roles and votes that are not revealed yet before
 * writing RoundState to the shared Y.Doc. Once the round reaches CONCLUSION, everything is shown.
 */
export const projectRoundStateForPublic = (roundState: RoundState): RoundState => {
    if (roundState.roundStep === ROUND_STEP.CONCLUSION) {
        return roundState
    }

    return {
        ...roundState,
        validWord: "",
        undercoverWord: "",
        wordPairIndex: 0,
        validWordIndex: 0,
        votes: roundState.votesRevealed
            ? roundState.votes
            : Object.fromEntries(
                  Object.keys(roundState.votes).map(voter => [voter, HIDDEN_VOTE]),
              ),
        players: roundState.players.map(player =>
            player.alive
                ? {
                      ...player,
                      isUndercover: false,
                      isMrWhite: false,
                  }
                : player,
        ),
    }
}

/**
 * Extracts only a single player's secret assignment and vote for private peer delivery.
 * Undercovers receive their word in all languages without knowing they are undercover.
 */
export const getPlayerSecret = (
    roundState: RoundState,
    roundId: number,
    playerName: string,
): PlayerSecret | null => {
    if (roundState.roundStep === ROUND_STEP.INITIALISATION) {
        return null
    }

    const player = roundState.players.find(p => p.name === playerName)
    if (!player) {
        return null
    }

    const vote = roundState.votes[playerName] ?? null

    if (player.isMrWhite) {
        return {
            roundId,
            playerName,
            isMrWhite: true,
            words: null,
            vote,
        }
    }

    const pair = WORDS[roundState.wordPairIndex]
    if (!pair) {
        return null
    }

    const wordIdx = player.isUndercover
        ? 1 - roundState.validWordIndex
        : roundState.validWordIndex

    return {
        roundId,
        playerName,
        isMrWhite: false,
        words: {
            fr: pair.fr[wordIdx],
            en: pair.en[wordIdx],
            es: pair.es[wordIdx],
        },
        vote,
    }
}

/** State that stays on the host. `playedPairs` would give the current words away */
const PRIVATE_STATE_KEYS: (keyof State)[] = ["darkMode", "playedPairs"]

const setIfChanged = (map: Y.Map<unknown>, key: string, value: unknown) => {
    const prev = map.get(key)
    if (JSON.stringify(prev) !== JSON.stringify(value)) {
        map.set(key, value)
    }
}

/** Writes the shared slice of global State + photos + session metadata into the Y.Doc */
export const writeGameStateToYDoc = (
    doc: Y.Doc,
    state: State,
    hostPlayerName: string | null,
    connectedPlayers: string[],
) => {
    const gameMap = doc.getMap<unknown>(GAME_MAP)
    const photosMap = doc.getMap<string>(PHOTOS_MAP)
    const metaMap = doc.getMap<unknown>(META_MAP)

    doc.transact(() => {
        const playersWithoutPhotos = state.players.map(
            ({ photo: _photo, ...rest }) => rest,
        )

        for (const [key, value] of Object.entries(state)) {
            if (PRIVATE_STATE_KEYS.includes(key as keyof State)) continue
            if (key === "players") {
                setIfChanged(gameMap, "players", playersWithoutPhotos)
            } else {
                setIfChanged(gameMap, key, value)
            }
        }

        const activeNames = new Set(state.players.map(p => p.name))
        for (const player of state.players) {
            if (player.photo) {
                if (photosMap.get(player.name) !== player.photo) {
                    photosMap.set(player.name, player.photo)
                }
            } else if (photosMap.has(player.name)) {
                photosMap.delete(player.name)
            }
        }
        for (const existingName of Array.from(photosMap.keys())) {
            if (!activeNames.has(existingName)) {
                photosMap.delete(existingName)
            }
        }

        setIfChanged(metaMap, "hostPlayerName", hostPlayerName)
        setIfChanged(metaMap, "connectedPlayers", [...connectedPlayers].sort())
    })
}

export interface ReadGameStateResult {
    state: State
    hostPlayerName: string | null
    connectedPlayers: string[]
}

/** Reconstructs global State from the Y.Doc while keeping darkMode device-local */
export const readGameStateFromYDoc = (
    doc: Y.Doc,
    localDarkMode: boolean,
): ReadGameStateResult | null => {
    const gameMap = doc.getMap<unknown>(GAME_MAP)
    if (gameMap.size === 0) {
        return null
    }

    const photosMap = doc.getMap<string>(PHOTOS_MAP)
    const metaMap = doc.getMap<unknown>(META_MAP)

    const raw: Record<string, unknown> = {}
    gameMap.forEach((value, key) => {
        raw[key] = value
    })

    const rawPlayers = Array.isArray(raw.players) ? (raw.players as Player[]) : []
    const players: Player[] = rawPlayers.map(player => {
        const photo = photosMap.get(player.name)
        return photo ? { ...player, photo } : { ...player }
    })

    const state: State = {
        ...initialState,
        ...(raw as Partial<State>),
        players,
        darkMode: localDarkMode,
    }

    const hostPlayerName =
        typeof metaMap.get("hostPlayerName") === "string"
            ? (metaMap.get("hostPlayerName") as string)
            : null
    const rawConnected = metaMap.get("connectedPlayers")
    const connectedPlayers = Array.isArray(rawConnected) ? (rawConnected as string[]) : []

    return {
        state,
        hostPlayerName,
        connectedPlayers,
    }
}

/** Writes the redacted public RoundState into the Y.Doc */
export const writeRoundStateToYDoc = (
    doc: Y.Doc,
    roundState: RoundState,
    roundId: number,
) => {
    const roundMap = doc.getMap<unknown>(ROUND_MAP)
    const publicRound = projectRoundStateForPublic(roundState)

    doc.transact(() => {
        setIfChanged(roundMap, "_roundId", roundId)
        for (const [key, value] of Object.entries(publicRound)) {
            setIfChanged(roundMap, key, value)
        }
    })
}

export const readRoundStateFromYDoc = (
    doc: Y.Doc,
): { roundId: number; roundState: RoundState } | null => {
    const roundMap = doc.getMap<unknown>(ROUND_MAP)
    if (roundMap.size === 0) {
        return null
    }

    const raw: Record<string, unknown> = {}
    roundMap.forEach((value, key) => {
        raw[key] = value
    })

    const roundId = typeof raw._roundId === "number" ? raw._roundId : 0
    const { _roundId: _ignored, ...rest } = raw

    return {
        roundId,
        roundState: {
            ...initialRoundState,
            ...(rest as Partial<RoundState>),
        },
    }
}
