import {
    createContext,
    Dispatch,
    PropsWithChildren,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react"
import * as Y from "yjs"
import { State } from "helpers/redux/store"
import { Actions } from "helpers/redux/actions"
import { RoundState } from "helpers/redux/round/store"
import { ActionsRound } from "helpers/redux/round/actions"
import { checkMrWhiteGuess, pickStarter } from "helpers/undercover"
import { isPlayerNameValid } from "helpers/player"
import {
    ActiveProtocol,
    ClientIntent,
    ConnectionStatus,
    HostMessage,
    PlayerSecret,
    ProtocolPreference,
    SessionMode,
    SessionTransport,
} from "./types"
import { decodeJson, encodeJson, generateRoomCode, normalizeRoomCode } from "./codec"
import {
    getPlayerSecret,
    readGameStateFromYDoc,
    readRoundStateFromYDoc,
    writeGameStateToYDoc,
    writeRoundStateToYDoc,
} from "./sync"
import { createTrysteroTransport, TrysteroUnavailableError } from "./trysteroTransport"
import { createQrWebRtcTransport, QrWebRtcTransport } from "./qrWebRtcTransport"

const CLIENT_TOKEN_KEY = "OPEN_UNDERCOVER_CLIENT_TOKEN"
const LAST_NAME_KEY = "OPEN_UNDERCOVER_LAST_NAME"

const getClientToken = (): string => {
    if (typeof window === "undefined") return "ssr"
    const existing = window.sessionStorage.getItem(CLIENT_TOKEN_KEY)
    if (existing) return existing
    const generated =
        typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    window.sessionStorage.setItem(CLIENT_TOKEN_KEY, generated)
    return generated
}

export const getLastUsedPlayerName = (): string => {
    if (typeof window === "undefined") return ""
    return window.localStorage.getItem(LAST_NAME_KEY) ?? ""
}

export const saveLastUsedPlayerName = (name: string) => {
    if (typeof window === "undefined") return
    const trimmed = name.trim()
    if (trimmed) {
        window.localStorage.setItem(LAST_NAME_KEY, trimmed)
    }
}

export interface SessionContextValue {
    mode: SessionMode
    /** True in single-phone (`local`) or `host` mode; false on child phones */
    isController: boolean
    /** True in multi-phone (`host` or `client`) mode */
    isOnline: boolean
    roomCode: string | null
    protocolPreference: ProtocolPreference
    activeProtocol: ActiveProtocol
    connectionStatus: ConnectionStatus
    statusNotice: string | null
    error: string | null
    /** Player name bound to THIS phone (always set for host & joined clients) */
    myPlayerName: string | null
    /** Player name of the room host */
    hostPlayerName: string | null
    /** Player names currently connected (always includes host in host mode) */
    connectedPlayers: string[]
    /** Private word/role info for this phone in multi-phone mode */
    mySecret: PlayerSecret | null
    /** Latest synced game state (populated on child phones) */
    syncedGameState: State | null
    /** Latest synced round state (populated on child phones) */
    syncedRound: { roundId: number; roundState: RoundState } | null

    setProtocolPreference: (pref: ProtocolPreference) => void
    clearNotice: () => void
    clearError: () => void

    /** Host: start a new multi-phone room (host is always a player) */
    hostRoom: (
        hostName: string,
        options?: { protocol?: ProtocolPreference; photo?: string },
    ) => Promise<{ ok: boolean; protocol: ActiveProtocol }>
    /** Host: switch transport protocol without resetting the game */
    switchHostProtocol: (pref: ProtocolPreference) => Promise<void>
    /** Host (QR mode): create a pairing offer QR string for one child phone */
    createQrOffer: () => Promise<{ pairingId: string; offerCode: string }>
    /** Host (QR mode): finish pairing by scanning a child's answer QR string */
    acceptQrAnswer: (pairingId: string, answerCode: string) => Promise<void>
    /** Host (QR mode): cancel a pending offer */
    cancelQrPairing: (pairingId: string) => void

    /** Client (Trystero): connect to a room code and join as a player */
    joinOnlineRoom: (
        roomCode: string,
        playerName: string,
        options?: { photo?: string },
    ) => Promise<boolean>
    /** Client (QR mode): accept a scanned offer QR and return the answer QR */
    acceptQrOffer: (
        offerCode: string,
        playerName: string,
        options?: { photo?: string },
    ) => Promise<{ roomCode: string; answerCode: string }>
    /** Leave the current room (or end it as host) and return to local mode */
    leaveRoom: (options?: { silent?: boolean }) => void

    /** Client: send a player-scoped intent to the host */
    sendIntent: (intent: ClientIntent) => void

    /** Internal hooks called by StoreProvider / StoreRoundProvider */
    registerGameBridge: (
        dispatch: Dispatch<Actions>,
        getDarkMode: () => boolean,
    ) => () => void
    registerRoundBridge: (dispatch: Dispatch<ActionsRound>) => () => void
    publishGameState: (state: State) => void
    publishRoundState: (roundState: RoundState, roundId: number) => void
}

const noop = () => {}
const noopUnsub = () => noop

const SessionContext = createContext<SessionContextValue>({
    mode: "local",
    isController: true,
    isOnline: false,
    roomCode: null,
    protocolPreference: "auto",
    activeProtocol: null,
    connectionStatus: "idle",
    statusNotice: null,
    error: null,
    myPlayerName: null,
    hostPlayerName: null,
    connectedPlayers: [],
    mySecret: null,
    syncedGameState: null,
    syncedRound: null,
    setProtocolPreference: noop,
    clearNotice: noop,
    clearError: noop,
    hostRoom: async () => ({ ok: false, protocol: null }),
    switchHostProtocol: async () => {},
    createQrOffer: async () => ({ pairingId: "", offerCode: "" }),
    acceptQrAnswer: async () => {},
    cancelQrPairing: noop,
    joinOnlineRoom: async () => false,
    acceptQrOffer: async () => ({ roomCode: "", answerCode: "" }),
    leaveRoom: noop,
    sendIntent: noop,
    registerGameBridge: () => noopUnsub,
    registerRoundBridge: () => noopUnsub,
    publishGameState: noop,
    publishRoundState: noop,
})

export const SessionProvider: React.FC<PropsWithChildren> = ({ children }) => {
    const [mode, setMode] = useState<SessionMode>("local")
    const [roomCode, setRoomCode] = useState<string | null>(null)
    const [protocolPreference, setProtocolPreference] =
        useState<ProtocolPreference>("auto")
    const [activeProtocol, setActiveProtocol] = useState<ActiveProtocol>(null)
    const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("idle")
    const [statusNotice, setStatusNotice] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [myPlayerName, setMyPlayerName] = useState<string | null>(null)
    const [hostPlayerName, setHostPlayerName] = useState<string | null>(null)
    const [connectedPlayers, setConnectedPlayers] = useState<string[]>([])
    const [mySecret, setMySecret] = useState<PlayerSecret | null>(null)
    const [syncedGameState, setSyncedGameState] = useState<State | null>(null)
    const [syncedRound, setSyncedRound] = useState<{
        roundId: number
        roundState: RoundState
    } | null>(null)

    const modeRef = useRef<SessionMode>("local")
    const roomCodeRef = useRef<string | null>(null)
    const myPlayerNameRef = useRef<string | null>(null)
    const hostPlayerNameRef = useRef<string | null>(null)

    const ydocRef = useRef<Y.Doc | null>(null)
    const transportRef = useRef<SessionTransport | null>(null)
    const qrTransportRef = useRef<QrWebRtcTransport | null>(null)
    const transportUnsubsRef = useRef<(() => void)[]>([])

    // Host-side state refs
    const hostGameDispatchRef = useRef<Dispatch<Actions> | null>(null)
    const hostRoundDispatchRef = useRef<Dispatch<ActionsRound> | null>(null)
    const getLocalDarkModeRef = useRef<() => boolean>(() => false)
    const latestHostGameStateRef = useRef<State | null>(null)
    const latestHostRoundRef = useRef<{ roundId: number; roundState: RoundState } | null>(
        null,
    )
    const peerToPlayerRef = useRef<Map<string, string>>(new Map())
    const tokenToPlayerRef = useRef<Map<string, string>>(new Map())
    const lastSentSecretRef = useRef<Map<string, string>>(new Map())

    // Client-side state refs
    const hostPeerIdRef = useRef<string | null>(null)
    const pendingJoinRef = useRef<{
        playerName: string
        photo?: string
        resolve?: (ok: boolean) => void
    } | null>(null)

    useEffect(() => {
        modeRef.current = mode
    }, [mode])

    const clearNotice = useCallback(() => setStatusNotice(null), [])
    const clearError = useCallback(() => setError(null), [])

    const teardownTransport = useCallback(() => {
        for (const unsub of transportUnsubsRef.current) {
            try {
                unsub()
            } catch {}
        }
        transportUnsubsRef.current = []
        transportRef.current?.destroy()
        transportRef.current = null
        qrTransportRef.current = null
        hostPeerIdRef.current = null
    }, [])

    const teardownDoc = useCallback(() => {
        ydocRef.current?.destroy()
        ydocRef.current = null
    }, [])

    const computeHostConnectedPlayers = useCallback((): string[] => {
        const set = new Set<string>()
        if (hostPlayerNameRef.current) {
            set.add(hostPlayerNameRef.current)
        }
        for (const playerName of peerToPlayerRef.current.values()) {
            set.add(playerName)
        }
        return Array.from(set).sort()
    }, [])

    const syncConnectedPlayersToDoc = useCallback(() => {
        const list = computeHostConnectedPlayers()
        setConnectedPlayers(list)
        if (ydocRef.current && latestHostGameStateRef.current) {
            writeGameStateToYDoc(
                ydocRef.current,
                latestHostGameStateRef.current,
                hostPlayerNameRef.current,
                list,
            )
        }
    }, [computeHostConnectedPlayers])

    const sendSecretToPeer = useCallback((peerId: string, playerName: string) => {
        const transport = transportRef.current
        const roundInfo = latestHostRoundRef.current
        if (!transport || !roundInfo) return

        const secret = getPlayerSecret(
            roundInfo.roundState,
            roundInfo.roundId,
            playerName,
        )
        const serialized = JSON.stringify(secret)
        if (lastSentSecretRef.current.get(peerId) === serialized) {
            return
        }
        lastSentSecretRef.current.set(peerId, serialized)
        const msg: HostMessage = { type: "SECRET", secret }
        transport.send("host", encodeJson(msg), peerId)
    }, [])

    const broadcastAllSecrets = useCallback(() => {
        const roundInfo = latestHostRoundRef.current
        if (roundInfo && hostPlayerNameRef.current) {
            setMySecret(
                getPlayerSecret(
                    roundInfo.roundState,
                    roundInfo.roundId,
                    hostPlayerNameRef.current,
                ),
            )
        } else {
            setMySecret(null)
        }

        for (const [peerId, playerName] of peerToPlayerRef.current.entries()) {
            sendSecretToPeer(peerId, playerName)
        }
    }, [sendSecretToPeer])

    const sendHostMsg = useCallback((msg: HostMessage, peerId?: string) => {
        transportRef.current?.send("host", encodeJson(msg), peerId)
    }, [])

    const handleHostIntent = useCallback(
        (intent: ClientIntent, peerId: string) => {
            const gameState = latestHostGameStateRef.current
            const roundInfo = latestHostRoundRef.current
            const gameDispatch = hostGameDispatchRef.current
            const roundDispatch = hostRoundDispatchRef.current

            if (!gameState || !gameDispatch) return

            switch (intent.type) {
                case "HELLO": {
                    const knownName =
                        tokenToPlayerRef.current.get(intent.token) ?? intent.playerName
                    if (!knownName) return
                    const exists = gameState.players.some(p => p.name === knownName)
                    if (!exists || knownName === hostPlayerNameRef.current) return

                    const occupiedByOther = Array.from(
                        peerToPlayerRef.current.entries(),
                    ).some(([pid, name]) => name === knownName && pid !== peerId)
                    if (occupiedByOther) return

                    peerToPlayerRef.current.set(peerId, knownName)
                    tokenToPlayerRef.current.set(intent.token, knownName)
                    lastSentSecretRef.current.delete(peerId)
                    sendHostMsg(
                        { type: "JOIN_ACK", ok: true, playerName: knownName },
                        peerId,
                    )
                    syncConnectedPlayersToDoc()
                    sendSecretToPeer(peerId, knownName)
                    return
                }

                case "JOIN": {
                    const trimmed = intent.playerName.trim().slice(0, 24)
                    if (!trimmed) {
                        sendHostMsg(
                            {
                                type: "JOIN_ACK",
                                ok: false,
                                reason: "Please enter a name.",
                            },
                            peerId,
                        )
                        return
                    }

                    const existing = gameState.players.find(p => p.name === trimmed)
                    if (existing) {
                        const isHost = trimmed === hostPlayerNameRef.current
                        const occupiedByOther = Array.from(
                            peerToPlayerRef.current.entries(),
                        ).some(([pid, name]) => name === trimmed && pid !== peerId)

                        if (isHost || occupiedByOther) {
                            sendHostMsg(
                                {
                                    type: "JOIN_ACK",
                                    ok: false,
                                    reason: `${trimmed} is already playing.`,
                                },
                                peerId,
                            )
                            return
                        }

                        // Reclaim an offline or host-added player slot
                        peerToPlayerRef.current.set(peerId, trimmed)
                        tokenToPlayerRef.current.set(intent.token, trimmed)
                        lastSentSecretRef.current.delete(peerId)
                        if (intent.photo && !existing.photo) {
                            gameDispatch({
                                type: "SET_PLAYER_PHOTO",
                                playerName: trimmed,
                                photo: intent.photo,
                            })
                        }
                        sendHostMsg(
                            { type: "JOIN_ACK", ok: true, playerName: trimmed },
                            peerId,
                        )
                        syncConnectedPlayersToDoc()
                        sendSecretToPeer(peerId, trimmed)
                        return
                    }

                    if (!isPlayerNameValid(trimmed, gameState.players)) {
                        sendHostMsg(
                            {
                                type: "JOIN_ACK",
                                ok: false,
                                reason: `${trimmed} is not valid.`,
                            },
                            peerId,
                        )
                        return
                    }

                    peerToPlayerRef.current.set(peerId, trimmed)
                    tokenToPlayerRef.current.set(intent.token, trimmed)
                    lastSentSecretRef.current.delete(peerId)
                    gameDispatch({
                        type: "ADD_PLAYER",
                        player: {
                            name: trimmed,
                            score: 0,
                            ...(intent.photo ? { photo: intent.photo } : {}),
                        },
                    })
                    sendHostMsg(
                        { type: "JOIN_ACK", ok: true, playerName: trimmed },
                        peerId,
                    )
                    syncConnectedPlayersToDoc()
                    return
                }

                case "SET_PLAYER_PHOTO": {
                    const playerName = peerToPlayerRef.current.get(peerId)
                    if (!playerName) return
                    gameDispatch({
                        type: "SET_PLAYER_PHOTO",
                        playerName,
                        photo: intent.photo,
                    })
                    return
                }

                case "SET_PLAYER_LANGUAGE": {
                    const playerName = peerToPlayerRef.current.get(peerId)
                    if (!playerName) return
                    gameDispatch({
                        type: "SET_PLAYER_LANGUAGE",
                        playerName,
                        language: intent.language,
                    })
                    return
                }

                case "MARK_WORD_SEEN": {
                    const playerName = peerToPlayerRef.current.get(peerId)
                    if (!playerName || !roundDispatch) return
                    roundDispatch({ type: "MARK_WORD_SEEN", playerName })
                    return
                }

                case "CAST_VOTE": {
                    const playerName = peerToPlayerRef.current.get(peerId)
                    if (!playerName || !roundDispatch) return
                    roundDispatch({
                        type: "CAST_VOTE",
                        voterName: playerName,
                        targetName: intent.targetName,
                    })
                    return
                }

                case "SUBMIT_MR_WHITE_GUESS": {
                    const playerName = peerToPlayerRef.current.get(peerId)
                    if (!playerName || !roundDispatch || !roundInfo) return
                    const rs = roundInfo.roundState
                    if (rs.mrWhiteGuessing !== playerName) return

                    const isCorrect = checkMrWhiteGuess(
                        intent.guess,
                        rs.wordPairIndex,
                        rs.validWordIndex,
                    )
                    const nextStarterName =
                        pickStarter(rs.players, gameState.players)?.name ?? null

                    if (isCorrect) {
                        roundDispatch({ type: "MW_GUESS_CORRECT", nextStarterName })
                    } else {
                        roundDispatch({ type: "MW_GUESS_WRONG", nextStarterName })
                    }
                    return
                }
            }
        },
        [sendHostMsg, sendSecretToPeer, syncConnectedPlayersToDoc],
    )

    const attachHostTransport = useCallback(
        (transport: SessionTransport, code: string) => {
            teardownTransport()
            transportRef.current = transport
            qrTransportRef.current =
                transport.protocol === "qr" ? (transport as QrWebRtcTransport) : null
            setActiveProtocol(transport.protocol)

            const unsubs: (() => void)[] = []

            unsubs.push(
                transport.onPeerJoin(peerId => {
                    const announce: HostMessage = {
                        type: "HOST_ANNOUNCE",
                        roomCode: code,
                    }
                    transport.send("host", encodeJson(announce), peerId)
                    if (ydocRef.current) {
                        transport.send(
                            "yjs",
                            Y.encodeStateAsUpdate(ydocRef.current),
                            peerId,
                        )
                    }
                }),
            )

            unsubs.push(
                transport.onPeerLeave(peerId => {
                    lastSentSecretRef.current.delete(peerId)
                    if (peerToPlayerRef.current.delete(peerId)) {
                        syncConnectedPlayersToDoc()
                    }
                }),
            )

            unsubs.push(
                transport.onMessage("intent", (data, peerId) => {
                    const intent = decodeJson<ClientIntent>(data)
                    if (intent) {
                        handleHostIntent(intent, peerId)
                    }
                }),
            )

            if (transport.onRelayError) {
                unsubs.push(
                    transport.onRelayError(() => {
                        setStatusNotice(
                            "Online signaling lost — you can switch to Offline QR in Room settings.",
                        )
                    }),
                )
            }

            transportUnsubsRef.current = unsubs
        },
        [handleHostIntent, syncConnectedPlayersToDoc, teardownTransport],
    )

    const attachClientTransport = useCallback(
        (transport: SessionTransport, doc: Y.Doc) => {
            teardownTransport()
            transportRef.current = transport
            qrTransportRef.current =
                transport.protocol === "qr" ? (transport as QrWebRtcTransport) : null
            setActiveProtocol(transport.protocol)

            const unsubs: (() => void)[] = []

            unsubs.push(
                transport.onMessage("yjs", data => {
                    try {
                        Y.applyUpdate(doc, data, "remote")
                    } catch (e) {
                        console.error("Failed to apply Yjs update", e)
                    }
                }),
            )

            unsubs.push(
                transport.onMessage("host", (data, peerId) => {
                    const msg = decodeJson<HostMessage>(data)
                    if (!msg) return

                    switch (msg.type) {
                        case "HOST_ANNOUNCE": {
                            hostPeerIdRef.current = peerId
                            roomCodeRef.current = msg.roomCode
                            setRoomCode(msg.roomCode)
                            setConnectionStatus("connected")
                            setError(null)

                            const token = getClientToken()
                            const pending = pendingJoinRef.current
                            if (pending) {
                                const intent: ClientIntent = {
                                    type: "JOIN",
                                    token,
                                    playerName: pending.playerName,
                                    photo: pending.photo,
                                }
                                transport.send("intent", encodeJson(intent), peerId)
                            } else if (myPlayerNameRef.current) {
                                const intent: ClientIntent = {
                                    type: "HELLO",
                                    token,
                                    playerName: myPlayerNameRef.current,
                                }
                                transport.send("intent", encodeJson(intent), peerId)
                            }
                            return
                        }

                        case "JOIN_ACK": {
                            const pending = pendingJoinRef.current
                            pendingJoinRef.current = null
                            if (msg.ok) {
                                modeRef.current = "client"
                                setMode("client")
                                myPlayerNameRef.current = msg.playerName
                                setMyPlayerName(msg.playerName)
                                saveLastUsedPlayerName(msg.playerName)
                                setError(null)
                                pending?.resolve?.(true)
                            } else {
                                setError(msg.reason)
                                pending?.resolve?.(false)
                            }
                            return
                        }

                        case "SECRET": {
                            setMySecret(msg.secret)
                            return
                        }

                        case "ROOM_CLOSED": {
                            pendingJoinRef.current?.resolve?.(false)
                            pendingJoinRef.current = null
                            teardownTransport()
                            teardownDoc()
                            modeRef.current = "local"
                            roomCodeRef.current = null
                            myPlayerNameRef.current = null
                            hostPlayerNameRef.current = null
                            setMode("local")
                            setRoomCode(null)
                            setActiveProtocol(null)
                            setConnectionStatus("idle")
                            setMyPlayerName(null)
                            setHostPlayerName(null)
                            setConnectedPlayers([])
                            setMySecret(null)
                            setSyncedGameState(null)
                            setSyncedRound(null)
                            setStatusNotice("The host ended the room.")
                            return
                        }
                    }
                }),
            )

            unsubs.push(
                transport.onPeerLeave(peerId => {
                    if (hostPeerIdRef.current === peerId) {
                        hostPeerIdRef.current = null
                        setConnectionStatus("reconnecting")
                    }
                }),
            )

            transportUnsubsRef.current = unsubs
        },
        [teardownDoc, teardownTransport],
    )

    const createDocForHost = useCallback(() => {
        teardownDoc()
        const doc = new Y.Doc()
        doc.on("update", (update: Uint8Array) => {
            transportRef.current?.send("yjs", update)
        })
        ydocRef.current = doc
        return doc
    }, [teardownDoc])

    const createDocForClient = useCallback(() => {
        teardownDoc()
        const doc = new Y.Doc()
        const syncFromDoc = () => {
            const gameResult = readGameStateFromYDoc(doc, getLocalDarkModeRef.current())
            if (gameResult) {
                setSyncedGameState(gameResult.state)
                hostPlayerNameRef.current = gameResult.hostPlayerName
                setHostPlayerName(gameResult.hostPlayerName)
                setConnectedPlayers(gameResult.connectedPlayers)
            }
            const roundResult = readRoundStateFromYDoc(doc)
            if (roundResult) {
                setSyncedRound(roundResult)
            }
        }
        doc.on("update", syncFromDoc)
        ydocRef.current = doc
        return doc
    }, [teardownDoc])

    const connectHostTransport = useCallback(
        async (
            code: string,
            pref: ProtocolPreference,
        ): Promise<{ ok: boolean; protocol: ActiveProtocol }> => {
            setError(null)
            setStatusNotice(null)

            if (pref === "qr") {
                const qr = createQrWebRtcTransport()
                attachHostTransport(qr, code)
                setConnectionStatus("connected")
                return { ok: true, protocol: "qr" }
            }

            setConnectionStatus("connecting")
            try {
                const trystero = await createTrysteroTransport(code)
                attachHostTransport(trystero, code)
                setConnectionStatus("connected")
                return { ok: true, protocol: "trystero" }
            } catch (err) {
                if (pref === "auto" && err instanceof TrysteroUnavailableError) {
                    const qr = createQrWebRtcTransport()
                    attachHostTransport(qr, code)
                    setConnectionStatus("fallback-qr")
                    setStatusNotice(
                        "Offline mode — Trystero unavailable, using QR pairing instead.",
                    )
                    return { ok: true, protocol: "qr" }
                }

                setConnectionStatus("disconnected")
                setError(
                    err instanceof Error ? err.message : "Unable to start online room.",
                )
                return { ok: false, protocol: null }
            }
        },
        [attachHostTransport],
    )

    const hostRoom: SessionContextValue["hostRoom"] = useCallback(
        async (hostName, options) => {
            const trimmed = hostName.trim().slice(0, 24)
            if (!trimmed) {
                setError("Please enter your name.")
                return { ok: false, protocol: null }
            }

            const pref = options?.protocol ?? protocolPreference
            setProtocolPreference(pref)
            saveLastUsedPlayerName(trimmed)

            const code = generateRoomCode()
            peerToPlayerRef.current.clear()
            tokenToPlayerRef.current.clear()
            lastSentSecretRef.current.clear()

            modeRef.current = "host"
            roomCodeRef.current = code
            myPlayerNameRef.current = trimmed
            hostPlayerNameRef.current = trimmed

            setMode("host")
            setRoomCode(code)
            setMyPlayerName(trimmed)
            setHostPlayerName(trimmed)
            setConnectedPlayers([trimmed])
            setMySecret(null)
            setSyncedGameState(null)
            setSyncedRound(null)

            createDocForHost()

            const result = await connectHostTransport(code, pref)
            if (!result.ok) {
                teardownTransport()
                teardownDoc()
                modeRef.current = "local"
                roomCodeRef.current = null
                myPlayerNameRef.current = null
                hostPlayerNameRef.current = null
                setMode("local")
                setRoomCode(null)
                setMyPlayerName(null)
                setHostPlayerName(null)
                setConnectedPlayers([])
                return result
            }

            hostGameDispatchRef.current?.({
                type: "START_HOST_ROOM",
                hostPlayer: {
                    name: trimmed,
                    score: 0,
                    ...(options?.photo ? { photo: options.photo } : {}),
                },
            })

            return result
        },
        [
            connectHostTransport,
            createDocForHost,
            protocolPreference,
            teardownDoc,
            teardownTransport,
        ],
    )

    const switchHostProtocol = useCallback(
        async (pref: ProtocolPreference) => {
            setProtocolPreference(pref)
            if (modeRef.current !== "host" || !roomCodeRef.current) {
                return
            }
            peerToPlayerRef.current.clear()
            lastSentSecretRef.current.clear()
            syncConnectedPlayersToDoc()
            await connectHostTransport(roomCodeRef.current, pref)
        },
        [connectHostTransport, syncConnectedPlayersToDoc],
    )

    const createQrOffer = useCallback(async () => {
        if (!roomCodeRef.current) {
            throw new Error("No active room.")
        }
        if (!qrTransportRef.current) {
            // Seamlessly switch/enable QR transport if needed
            await switchHostProtocol("qr")
        }
        const qr = qrTransportRef.current
        if (!qr) {
            throw new Error("Offline QR transport is not active.")
        }
        return qr.createOffer(roomCodeRef.current)
    }, [switchHostProtocol])

    const acceptQrAnswer = useCallback(async (pairingId: string, answerCode: string) => {
        const qr = qrTransportRef.current
        if (!qr) {
            throw new Error("Offline QR transport is not active.")
        }
        await qr.acceptAnswer(pairingId, answerCode)
    }, [])

    const cancelQrPairing = useCallback((pairingId: string) => {
        qrTransportRef.current?.cancelPairing(pairingId)
    }, [])

    const joinOnlineRoom: SessionContextValue["joinOnlineRoom"] = useCallback(
        async (rawCode, rawName, options) => {
            const code = normalizeRoomCode(rawCode)
            const trimmedName = rawName.trim().slice(0, 24)
            if (code.length < 4) {
                setError("Enter the 4-letter room code.")
                return false
            }
            if (!trimmedName) {
                setError("Please enter your name.")
                return false
            }

            saveLastUsedPlayerName(trimmedName)
            setError(null)
            setStatusNotice(null)
            setConnectionStatus("connecting")

            const doc = createDocForClient()
            let transport: SessionTransport
            try {
                transport = await createTrysteroTransport(code)
            } catch (err) {
                teardownDoc()
                setConnectionStatus("disconnected")
                setError(
                    err instanceof Error
                        ? err.message
                        : "Could not reach online room. Try Offline QR mode instead.",
                )
                return false
            }

            // Keep mode as "local" until JOIN_ACK { ok: true } arrives so JoinDialog
            // stays mounted while connecting and displays any error clearly instead
            // of bouncing the user back to the home page.
            roomCodeRef.current = code
            setRoomCode(code)
            setMyPlayerName(null)
            setMySecret(null)
            setSyncedGameState(null)
            setSyncedRound(null)

            return await new Promise<boolean>(resolve => {
                const timer = window.setTimeout(() => {
                    if (pendingJoinRef.current) {
                        pendingJoinRef.current = null
                        setError(
                            `Room ${code} did not respond. Make sure the host's screen is awake, or try Offline QR mode.`,
                        )
                        setConnectionStatus("disconnected")
                        teardownTransport()
                        teardownDoc()
                        modeRef.current = "local"
                        roomCodeRef.current = null
                        setMode("local")
                        setRoomCode(null)
                        setActiveProtocol(null)
                        resolve(false)
                    }
                }, 20_000)

                pendingJoinRef.current = {
                    playerName: trimmedName,
                    photo: options?.photo,
                    resolve: ok => {
                        window.clearTimeout(timer)
                        if (!ok) {
                            teardownTransport()
                            teardownDoc()
                            modeRef.current = "local"
                            roomCodeRef.current = null
                            setMode("local")
                            setRoomCode(null)
                            setActiveProtocol(null)
                            setConnectionStatus("idle")
                        }
                        resolve(ok)
                    },
                }

                attachClientTransport(transport, doc)

                if (transport.onRelayError) {
                    transportUnsubsRef.current.push(
                        transport.onRelayError(reason => {
                            if (pendingJoinRef.current) {
                                setError(reason)
                            }
                        }),
                    )
                }
            })
        },
        [attachClientTransport, createDocForClient, teardownDoc, teardownTransport],
    )

    const acceptQrOffer: SessionContextValue["acceptQrOffer"] = useCallback(
        async (offerCode, rawName, options) => {
            const trimmedName = rawName.trim().slice(0, 24)
            if (!trimmedName) {
                throw new Error("Please enter your name first.")
            }

            saveLastUsedPlayerName(trimmedName)
            setError(null)
            setStatusNotice(null)
            setConnectionStatus("connecting")

            const doc = createDocForClient()
            const qr = createQrWebRtcTransport()
            attachClientTransport(qr, doc)

            try {
                const { roomCode: parsedCode, answerCode } =
                    await qr.acceptOffer(offerCode)

                // Keep mode as "local" until the host scans our answer QR and
                // sends JOIN_ACK, so JoinDialog stays mounted showing the answer QR.
                roomCodeRef.current = parsedCode
                setRoomCode(parsedCode)
                setMyPlayerName(null)
                setMySecret(null)
                setSyncedGameState(null)
                setSyncedRound(null)

                pendingJoinRef.current = {
                    playerName: trimmedName,
                    photo: options?.photo,
                }

                return { roomCode: parsedCode, answerCode }
            } catch (err) {
                teardownTransport()
                teardownDoc()
                setConnectionStatus("idle")
                throw err
            }
        },
        [attachClientTransport, createDocForClient, teardownDoc, teardownTransport],
    )

    const leaveRoom = useCallback(
        (options?: { silent?: boolean }) => {
            if (modeRef.current === "host" && !options?.silent) {
                sendHostMsg({ type: "ROOM_CLOSED" })
            }
            pendingJoinRef.current?.resolve?.(false)
            pendingJoinRef.current = null
            peerToPlayerRef.current.clear()
            tokenToPlayerRef.current.clear()
            lastSentSecretRef.current.clear()
            teardownTransport()
            teardownDoc()

            modeRef.current = "local"
            roomCodeRef.current = null
            myPlayerNameRef.current = null
            hostPlayerNameRef.current = null

            setMode("local")
            setRoomCode(null)
            setActiveProtocol(null)
            setConnectionStatus("idle")
            setStatusNotice(null)
            setError(null)
            setMyPlayerName(null)
            setHostPlayerName(null)
            setConnectedPlayers([])
            setMySecret(null)
            setSyncedGameState(null)
            setSyncedRound(null)
        },
        [sendHostMsg, teardownDoc, teardownTransport],
    )

    const sendIntent = useCallback((intent: ClientIntent) => {
        if (modeRef.current !== "client") return
        const transport = transportRef.current
        const hostPeerId = hostPeerIdRef.current
        if (!transport || !hostPeerId) return
        transport.send("intent", encodeJson(intent), hostPeerId)
    }, [])

    const registerGameBridge = useCallback(
        (dispatch: Dispatch<Actions>, getDarkMode: () => boolean) => {
            hostGameDispatchRef.current = dispatch
            getLocalDarkModeRef.current = getDarkMode
            return () => {
                if (hostGameDispatchRef.current === dispatch) {
                    hostGameDispatchRef.current = null
                }
            }
        },
        [],
    )

    const registerRoundBridge = useCallback((dispatch: Dispatch<ActionsRound>) => {
        hostRoundDispatchRef.current = dispatch
        return () => {
            if (hostRoundDispatchRef.current === dispatch) {
                hostRoundDispatchRef.current = null
            }
        }
    }, [])

    const publishGameState = useCallback(
        (state: State) => {
            latestHostGameStateRef.current = state
            if (modeRef.current !== "host" || !ydocRef.current) return

            // Drop peer mappings for players removed by the host
            const validNames = new Set(state.players.map(p => p.name))
            for (const [peerId, playerName] of Array.from(
                peerToPlayerRef.current.entries(),
            )) {
                if (!validNames.has(playerName)) {
                    peerToPlayerRef.current.delete(peerId)
                    lastSentSecretRef.current.delete(peerId)
                }
            }

            const connected = computeHostConnectedPlayers()
            setConnectedPlayers(connected)
            writeGameStateToYDoc(
                ydocRef.current,
                state,
                hostPlayerNameRef.current,
                connected,
            )
        },
        [computeHostConnectedPlayers],
    )

    const publishRoundState = useCallback(
        (roundState: RoundState, roundId: number) => {
            latestHostRoundRef.current = { roundId, roundState }
            if (modeRef.current !== "host" || !ydocRef.current) return

            writeRoundStateToYDoc(ydocRef.current, roundState, roundId)
            broadcastAllSecrets()
        },
        [broadcastAllSecrets],
    )

    // Re-send HELLO when a child phone wakes up from screen lock
    useEffect(() => {
        if (typeof document === "undefined") return
        const onVisible = () => {
            if (document.visibilityState !== "visible") return
            if (modeRef.current !== "client") return
            if (!myPlayerNameRef.current || !hostPeerIdRef.current) return
            transportRef.current?.send(
                "intent",
                encodeJson({
                    type: "HELLO",
                    token: getClientToken(),
                    playerName: myPlayerNameRef.current,
                } satisfies ClientIntent),
                hostPeerIdRef.current,
            )
        }
        document.addEventListener("visibilitychange", onVisible)
        return () => document.removeEventListener("visibilitychange", onVisible)
    }, [])

    // Clean up on unmount
    useEffect(() => {
        return () => {
            teardownTransport()
            teardownDoc()
        }
    }, [teardownDoc, teardownTransport])

    const value = useMemo<SessionContextValue>(
        () => ({
            mode,
            isController: mode !== "client",
            isOnline: mode !== "local",
            roomCode,
            protocolPreference,
            activeProtocol,
            connectionStatus,
            statusNotice,
            error,
            myPlayerName,
            hostPlayerName,
            connectedPlayers,
            mySecret,
            syncedGameState,
            syncedRound,
            setProtocolPreference,
            clearNotice,
            clearError,
            hostRoom,
            switchHostProtocol,
            createQrOffer,
            acceptQrAnswer,
            cancelQrPairing,
            joinOnlineRoom,
            acceptQrOffer,
            leaveRoom,
            sendIntent,
            registerGameBridge,
            registerRoundBridge,
            publishGameState,
            publishRoundState,
        }),
        [
            mode,
            roomCode,
            protocolPreference,
            activeProtocol,
            connectionStatus,
            statusNotice,
            error,
            myPlayerName,
            hostPlayerName,
            connectedPlayers,
            mySecret,
            syncedGameState,
            syncedRound,
            clearNotice,
            clearError,
            hostRoom,
            switchHostProtocol,
            createQrOffer,
            acceptQrAnswer,
            cancelQrPairing,
            joinOnlineRoom,
            acceptQrOffer,
            leaveRoom,
            sendIntent,
            registerGameBridge,
            registerRoundBridge,
            publishGameState,
            publishRoundState,
        ],
    )

    return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export const useSession = () => useContext(SessionContext)
