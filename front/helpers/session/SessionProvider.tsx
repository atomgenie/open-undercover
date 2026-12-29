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
import { GAME_STEPS, initialState, State } from "helpers/redux/store"
import { Actions } from "helpers/redux/actions"
import { RoundState } from "helpers/redux/round/store"
import { ActionsRound } from "helpers/redux/round/actions"
import { findSameName } from "helpers/player"
import { resolveMrWhiteGuess } from "helpers/undercover"
import { Player } from "types/player"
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
import { createId, getClientToken, saveLastUsedPlayerName } from "./identity"
import { cleanPlayerName, parseClientIntent } from "./intent"
import { PlayerRoster } from "./roster"
import { clearSavedRoom, loadRoom, saveRoom } from "./savedRoom"
import {
    getPlayerSecret,
    readGameStateFromYDoc,
    readRoundStateFromYDoc,
    writeGameStateToYDoc,
    writeRoundStateToYDoc,
} from "./sync"
import { createTrysteroTransport } from "./trysteroTransport"
import { createQrWebRtcTransport, QrWebRtcTransport } from "./qrWebRtcTransport"
import { useWakeLock } from "./useWakeLock"

/** Leaves time to be found through the relays, then for a full connection attempt (15s) */
const JOIN_TIMEOUT_MS = 30_000
/** Lets the last messages reach the other phones before the connections close */
const CLOSE_FLUSH_MS = 500

/** What the UI can see of the session */
interface SessionView {
    mode: SessionMode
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
    /** Private word/role info received from the host (child phones only) */
    mySecret: PlayerSecret | null
    /** Latest synced game state (populated on child phones) */
    syncedGameState: State | null
    /** Latest synced round state (populated on child phones) */
    syncedRound: { roundId: number; roundState: RoundState } | null
}

const IDLE_VIEW: SessionView = {
    mode: "local",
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
}

export interface SessionContextValue extends SessionView {
    /** True in single-phone (`local`) or `host` mode; false on child phones */
    isController: boolean
    /** True in multi-phone (`host` or `client`) mode */
    isOnline: boolean

    setProtocolPreference: (pref: ProtocolPreference) => void
    clearNotice: () => void
    clearError: () => void

    /** Host: start a new multi-phone room (host is always a player) */
    hostRoom: (
        hostName: string,
        options?: { protocol?: ProtocolPreference; photo?: string },
    ) => Promise<{ ok: boolean; protocol: ActiveProtocol }>
    /** Host: switch protocol without resetting the game. Connected phones must rejoin */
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
    /** Leave the room, end it as host, or cancel a join. Returns to local mode */
    leaveRoom: () => void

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
    /** Host: the round to resume after a reload, or null to start a new one */
    getRestoredRound: (roundId: number) => RoundState | null
}

const noop = () => {}
const noopUnsub = () => noop

const SessionContext = createContext<SessionContextValue>({
    ...IDLE_VIEW,
    isController: true,
    isOnline: false,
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
    getRestoredRound: () => null,
})

const errorMessage = (error: unknown, fallback: string) =>
    error instanceof Error ? error.message : fallback

export const SessionProvider: React.FC<PropsWithChildren> = ({ children }) => {
    // The ref is always up to date, unlike the state, which transport callbacks would
    // read from an old render. Only write them through `update`.
    const [view, setView] = useState<SessionView>(IDLE_VIEW)
    const viewRef = useRef<SessionView>(IDLE_VIEW)
    const update = useCallback((patch: Partial<SessionView>) => {
        viewRef.current = { ...viewRef.current, ...patch }
        setView(viewRef.current)
    }, [])

    /** The host's document. Child phones have `hostDocsRef` instead */
    const ydocRef = useRef<Y.Doc | null>(null)
    const transportRef = useRef<SessionTransport | null>(null)
    const qrTransportRef = useRef<QrWebRtcTransport | null>(null)
    const transportUnsubsRef = useRef<(() => void)[]>([])
    /** Bumped by every connection or exit, so a slow connection can tell it is stale */
    const attemptRef = useRef(0)
    /** Identifies the host of the current room, even after it reloads its page */
    const hostIdRef = useRef<string | null>(null)

    // Host-side refs
    const hostGameDispatchRef = useRef<Dispatch<Actions> | null>(null)
    const hostRoundDispatchRef = useRef<Dispatch<ActionsRound> | null>(null)
    const getLocalDarkModeRef = useRef<() => boolean>(() => false)
    const latestGameRef = useRef<State | null>(null)
    const latestRoundRef = useRef<{ roundId: number; roundState: RoundState } | null>(
        null,
    )
    /** Set after a reload, until the round resumes */
    const restoredRoundRef = useRef<{ roundId: number; roundState: RoundState } | null>(
        null,
    )
    const rosterRef = useRef(new PlayerRoster())
    const lastSentSecretRef = useRef<Map<string, string>>(new Map())

    // Client-side refs
    const hostPeerIdRef = useRef<string | null>(null)
    /**
     * One document per peer that shares one, which is only ever the host. A host that
     * reloaded starts a new document, that must not be merged with the previous one.
     */
    const hostDocsRef = useRef<Map<string, Y.Doc>>(new Map())
    const pendingJoinRef = useRef<{
        playerName: string
        photo?: string
        /** Called once, when the host answers or the join is given up */
        settle: (ok: boolean) => void
    } | null>(null)

    const setProtocolPreference = useCallback(
        (protocolPreference: ProtocolPreference) => update({ protocolPreference }),
        [update],
    )
    const clearNotice = useCallback(() => update({ statusNotice: null }), [update])
    const clearError = useCallback(() => update({ error: null }), [update])

    useWakeLock(
        // The room lives on the host's phone, and QR phones can't reconnect by themselves
        view.mode === "host" || (view.mode === "client" && view.activeProtocol === "qr"),
    )

    // --- Lifecycle ---------------------------------------------------------------

    const closeTransport = useCallback((options?: { flush: boolean }) => {
        transportUnsubsRef.current.forEach(unsub => unsub())
        transportUnsubsRef.current = []

        const transport = transportRef.current
        transportRef.current = null
        qrTransportRef.current = null
        hostPeerIdRef.current = null

        if (options?.flush && transport) {
            window.setTimeout(() => transport.destroy(), CLOSE_FLUSH_MS)
        } else {
            transport?.destroy()
        }
    }, [])

    /** Drops everything about the current room or join, and goes back to local mode */
    const resetSession = useCallback(
        (patch: Partial<SessionView> = {}, options = { flush: false }) => {
            const pending = pendingJoinRef.current
            pendingJoinRef.current = null
            attemptRef.current++

            closeTransport(options)
            ydocRef.current?.destroy()
            ydocRef.current = null
            hostDocsRef.current.forEach(doc => doc.destroy())
            hostDocsRef.current.clear()
            hostIdRef.current = null
            restoredRoundRef.current = null
            clearSavedRoom()
            rosterRef.current.clear()
            lastSentSecretRef.current.clear()
            latestGameRef.current = null
            latestRoundRef.current = null

            update({
                ...IDLE_VIEW,
                protocolPreference: viewRef.current.protocolPreference,
                ...patch,
            })
            pending?.settle(false)
        },
        [closeTransport, update],
    )

    /** Makes `transport` the current one, replacing (and closing) any previous one */
    const attachTransport = useCallback(
        (transport: SessionTransport, unsubs: () => (() => void)[]) => {
            closeTransport({ flush: true })
            transportRef.current = transport
            qrTransportRef.current =
                transport.protocol === "qr" ? (transport as QrWebRtcTransport) : null
            update({ activeProtocol: transport.protocol })
            transportUnsubsRef.current = unsubs()
        },
        [closeTransport, update],
    )

    // --- Host --------------------------------------------------------------------

    const sendHostMsg = useCallback((msg: HostMessage, peerId?: string) => {
        transportRef.current?.send("host", encodeJson(msg), peerId)
    }, [])

    /** Lets the room survive a reload of this page */
    const persistRoom = useCallback(() => {
        const { mode, roomCode, hostPlayerName, protocolPreference } = viewRef.current
        const game = latestGameRef.current
        if (mode !== "host" || !roomCode || !hostPlayerName || !game) return

        saveRoom({
            roomCode,
            hostId: hostIdRef.current ?? "",
            hostPlayerName,
            protocolPreference,
            tokens: rosterRef.current.getTokens(),
            game,
            round: latestRoundRef.current,
        })
    }, [])

    /** Publishes the latest game state, along with who is connected right now */
    const syncGameToDoc = useCallback(() => {
        const { hostPlayerName } = viewRef.current
        const connectedPlayers = Array.from(
            new Set([
                ...(hostPlayerName ? [hostPlayerName] : []),
                ...rosterRef.current.playerNames(),
            ]),
        ).sort()
        update({ connectedPlayers })

        if (ydocRef.current && latestGameRef.current) {
            writeGameStateToYDoc(
                ydocRef.current,
                latestGameRef.current,
                hostPlayerName,
                connectedPlayers,
            )
        }
        persistRoom()
    }, [persistRoom, update])

    const sendSecretToPeer = useCallback(
        (peerId: string, playerName: string) => {
            const round = latestRoundRef.current
            if (!round) return

            const secret = getPlayerSecret(round.roundState, round.roundId, playerName)
            const serialized = JSON.stringify(secret)
            if (lastSentSecretRef.current.get(peerId) === serialized) return

            lastSentSecretRef.current.set(peerId, serialized)
            sendHostMsg({ type: "SECRET", secret }, peerId)
        },
        [sendHostMsg],
    )

    const handleHostIntent = useCallback(
        (intent: ClientIntent, peerId: string) => {
            const game = latestGameRef.current
            const gameDispatch = hostGameDispatchRef.current
            if (!game || !gameDispatch) return

            const roster = rosterRef.current

            if (intent.type === "HELLO" || intent.type === "JOIN") {
                const { token } = intent
                const reject = (reason: string) =>
                    sendHostMsg({ type: "JOIN_ACK", ok: false, reason }, peerId)

                if (!intent.playerName) {
                    reject("Please enter a name.")
                    return
                }

                // Coming back as "sam" must not create a second "Sam", even if Sam left the
                // game and is only part of the current round
                const roundPlayers = latestRoundRef.current?.roundState.players ?? []
                const playerName =
                    findSameName(intent.playerName, [
                        ...game.players.map(p => p.name),
                        ...roster.playerNames(),
                        ...roundPlayers.map(p => p.name),
                    ]) ?? intent.playerName

                const existing = game.players.find(p => p.name === playerName)
                // The player may have just joined, without being in `game` yet
                const isKnown = existing || roster.playerNames().includes(playerName)
                if (intent.type === "HELLO" && !isKnown) {
                    reject("You are no longer in this game.")
                    return
                }

                if (
                    playerName === viewRef.current.hostPlayerName ||
                    !roster.claim(peerId, playerName, token)
                ) {
                    reject(`${playerName} is already playing.`)
                    return
                }

                if (intent.type === "JOIN") {
                    const { photo } = intent
                    if (!isKnown) {
                        gameDispatch({
                            type: "ADD_PLAYER",
                            player: {
                                name: playerName,
                                score: 0,
                                ...(photo ? { photo } : {}),
                            },
                        })
                    } else if (photo && existing && !existing.photo) {
                        gameDispatch({ type: "SET_PLAYER_PHOTO", playerName, photo })
                    }
                }

                // Whatever went wrong or was being waited for is over
                const connected = roster.playerNames()
                const isEveryoneHere = game.players.every(
                    ({ name }) =>
                        name === viewRef.current.hostPlayerName ||
                        connected.includes(name),
                )
                if (isEveryoneHere) update({ statusNotice: null })

                sendHostMsg({ type: "JOIN_ACK", ok: true, playerName }, peerId)
                syncGameToDoc()
                lastSentSecretRef.current.delete(peerId)
                sendSecretToPeer(peerId, playerName)
                return
            }

            // A phone only ever acts for the player it joined as
            const playerName = roster.playerOf(peerId)
            if (!playerName) return

            if (intent.type === "LEAVE") {
                roster.release(peerId)
                gameDispatch({ type: "DELETE_PLAYER", playerName })
                return
            }
            if (intent.type === "SET_PLAYER_PHOTO") {
                gameDispatch({ ...intent, playerName })
                return
            }
            if (intent.type === "SET_PLAYER_LANGUAGE") {
                gameDispatch({ ...intent, playerName })
                return
            }

            const roundState = latestRoundRef.current?.roundState
            const roundDispatch = hostRoundDispatchRef.current
            if (!roundState || !roundDispatch) return

            switch (intent.type) {
                case "MARK_WORD_SEEN":
                    roundDispatch({ type: "MARK_WORD_SEEN", playerName })
                    return
                case "CAST_VOTE":
                    // Sent before the last ejection reached that phone
                    if (intent.voteNumber !== roundState.voteNuber) return
                    roundDispatch({
                        type: "CAST_VOTE",
                        voterName: playerName,
                        targetName: intent.targetName,
                    })
                    return
                case "SUBMIT_MR_WHITE_GUESS":
                    if (roundState.mrWhiteGuessing !== playerName) return
                    roundDispatch(
                        resolveMrWhiteGuess(intent.guess, roundState, game.players),
                    )
                    return
            }
        },
        [sendHostMsg, sendSecretToPeer, syncGameToDoc, update],
    )

    const attachHostTransport = useCallback(
        (transport: SessionTransport, roomCode: string) => {
            rosterRef.current.clearPeers()
            lastSentSecretRef.current.clear()

            attachTransport(transport, () => [
                transport.onPeerJoin(peerId => {
                    const hostId = hostIdRef.current ?? ""
                    sendHostMsg({ type: "HOST_ANNOUNCE", roomCode, hostId }, peerId)
                    if (ydocRef.current) {
                        const doc = Y.encodeStateAsUpdate(ydocRef.current)
                        transport.send("yjs", doc, peerId)
                    }
                }),
                transport.onPeerLeave(peerId => {
                    lastSentSecretRef.current.delete(peerId)
                    if (rosterRef.current.release(peerId)) {
                        syncGameToDoc()
                    }
                }),
                transport.onMessage("intent", (data, peerId) => {
                    const intent = parseClientIntent(decodeJson(data))
                    if (intent) {
                        handleHostIntent(intent, peerId)
                    }
                }),
                transport.onError(statusNotice => update({ statusNotice })),
            ])
        },
        [attachTransport, handleHostIntent, sendHostMsg, syncGameToDoc, update],
    )

    /** Opens the preferred transport. "auto" falls back to QR when relays are down */
    const openHostTransport = useCallback(
        async (roomCode: string, pref: ProtocolPreference) => {
            if (pref === "qr") {
                return { transport: createQrWebRtcTransport(), notice: null }
            }
            try {
                return {
                    transport: await createTrysteroTransport(roomCode),
                    notice: null,
                }
            } catch (err) {
                if (pref !== "auto") throw err
                return {
                    // Keep the phones already paired if we were on QR before
                    transport: qrTransportRef.current ?? createQrWebRtcTransport(),
                    notice: "Online mode unavailable: pair phones with QR codes instead.",
                }
            }
        },
        [],
    )

    const createHostDoc = useCallback(() => {
        const doc = new Y.Doc()
        doc.on("update", (data: Uint8Array) => {
            transportRef.current?.send("yjs", data)
        })
        ydocRef.current = doc
    }, [])

    const hostRoom: SessionContextValue["hostRoom"] = useCallback(
        async (hostName, options) => {
            const failed = { ok: false, protocol: null }
            const name = cleanPlayerName(hostName)
            if (!name) {
                update({ error: "Please enter your name." })
                return failed
            }

            saveLastUsedPlayerName(name)
            const protocolPreference =
                options?.protocol ?? viewRef.current.protocolPreference
            update({ protocolPreference, error: null, statusNotice: null })

            const roomCode = generateRoomCode()
            const attempt = ++attemptRef.current
            let opened: Awaited<ReturnType<typeof openHostTransport>>
            try {
                opened = await openHostTransport(roomCode, protocolPreference)
            } catch (err) {
                if (attempt === attemptRef.current) {
                    update({ error: errorMessage(err, "Unable to start online room.") })
                }
                return failed
            }

            const { transport, notice } = opened
            if (attempt !== attemptRef.current) {
                transport.destroy()
                return failed
            }

            const hostPlayer: Player = {
                name,
                score: 0,
                ...(options?.photo ? { photo: options.photo } : {}),
            }
            createHostDoc()
            hostIdRef.current = createId()
            // Joins can arrive before React has published the new game
            latestGameRef.current = {
                ...initialState,
                gameStep: GAME_STEPS.INIT,
                players: [hostPlayer],
            }

            update({
                mode: "host",
                roomCode,
                myPlayerName: name,
                hostPlayerName: name,
                connectedPlayers: [name],
                connectionStatus: "connected",
                statusNotice: notice,
            })
            hostGameDispatchRef.current?.({ type: "START_HOST_ROOM", hostPlayer })
            attachHostTransport(transport, roomCode)

            return { ok: true, protocol: transport.protocol }
        },
        [attachHostTransport, createHostDoc, openHostTransport, update],
    )

    /** Reopens the room this page was hosting before it got reloaded */
    const restoreRoom = useCallback(async () => {
        const saved = loadRoom()
        const gameDispatch = hostGameDispatchRef.current
        if (!saved || !gameDispatch) return

        const { roomCode, hostPlayerName, protocolPreference } = saved
        const attempt = ++attemptRef.current

        const game: State = { ...initialState, ...saved.game }
        hostIdRef.current = saved.hostId
        rosterRef.current.restoreTokens(saved.tokens)
        latestGameRef.current = game
        latestRoundRef.current = saved.round
        restoredRoundRef.current = saved.round
        createHostDoc()
        update({
            mode: "host",
            roomCode,
            protocolPreference,
            myPlayerName: hostPlayerName,
            hostPlayerName,
            connectedPlayers: [hostPlayerName],
            connectionStatus: "connecting",
        })
        gameDispatch({ type: "HYDRATE", state: game })

        // Without the relays, pairing with QR codes is the only way to go on
        const pref = protocolPreference === "trystero" ? "auto" : protocolPreference
        const { transport, notice } = await openHostTransport(roomCode, pref)
        if (attempt !== attemptRef.current) {
            transport.destroy()
            return
        }

        const isAlone = game.players.length < 2
        update({
            connectionStatus: "connected",
            ...(notice && { protocolPreference: pref }),
            statusNotice:
                notice ??
                (isAlone
                    ? null
                    : transport.protocol === "qr"
                      ? "Room restored. Pair the other phones again with QR codes."
                      : "Room restored. The other phones will reconnect by themselves."),
        })
        attachHostTransport(transport, roomCode)
    }, [attachHostTransport, createHostDoc, openHostTransport, update])

    const switchHostProtocol = useCallback(
        async (pref: ProtocolPreference) => {
            const { mode, roomCode, activeProtocol, protocolPreference } = viewRef.current
            // No transport yet: the room is still being restored
            if (mode !== "host" || !roomCode || !activeProtocol) return

            update({ protocolPreference: pref, error: null })
            if (activeProtocol === (pref === "qr" ? "qr" : "trystero")) return

            const attempt = ++attemptRef.current
            let opened: Awaited<ReturnType<typeof openHostTransport>>
            try {
                opened = await openHostTransport(roomCode, pref)
            } catch (err) {
                // The current transport is untouched: phones stay connected
                if (attempt === attemptRef.current) {
                    update({
                        protocolPreference,
                        error: errorMessage(err, "Could not switch protocol."),
                    })
                }
                return
            }

            const { transport, notice } = opened
            if (attempt !== attemptRef.current) {
                if (transport !== transportRef.current) transport.destroy()
                return
            }
            update({ statusNotice: notice })
            if (transport === transportRef.current) return

            sendHostMsg({
                type: "ROOM_CLOSED",
                reason: "The host switched to another connection mode. Join the room again.",
            })
            attachHostTransport(transport, roomCode)
            syncGameToDoc()
        },
        [attachHostTransport, openHostTransport, sendHostMsg, syncGameToDoc, update],
    )

    const createQrOffer = useCallback(async () => {
        const { roomCode } = viewRef.current
        if (!roomCode || !qrTransportRef.current) {
            throw new Error("Offline QR mode is not active.")
        }
        return qrTransportRef.current.createOffer(roomCode)
    }, [])

    const acceptQrAnswer = useCallback(async (pairingId: string, answerCode: string) => {
        if (!qrTransportRef.current) {
            throw new Error("Offline QR mode is not active.")
        }
        await qrTransportRef.current.acceptAnswer(pairingId, answerCode)
    }, [])

    const cancelQrPairing = useCallback((pairingId: string) => {
        qrTransportRef.current?.cancelPairing(pairingId)
    }, [])

    // --- Client ------------------------------------------------------------------

    const sendToHost = useCallback((intent: ClientIntent) => {
        if (!hostPeerIdRef.current) return
        transportRef.current?.send("intent", encodeJson(intent), hostPeerIdRef.current)
    }, [])

    /** Takes our seat back after a reconnection */
    const sendHello = useCallback(() => {
        const { mode, myPlayerName } = viewRef.current
        if (mode !== "client" || !myPlayerName) return
        sendToHost({ type: "HELLO", token: getClientToken(), playerName: myPlayerName })
    }, [sendToHost])

    /** Shows what the current host shares, and forgets the documents of the others */
    const showHostDoc = useCallback(() => {
        const docs = hostDocsRef.current
        for (const [peerId, doc] of docs) {
            if (peerId === hostPeerIdRef.current) continue
            doc.destroy()
            docs.delete(peerId)
        }

        const doc = hostPeerIdRef.current && docs.get(hostPeerIdRef.current)
        if (!doc) return
        const game = readGameStateFromYDoc(doc, getLocalDarkModeRef.current())
        const round = readRoundStateFromYDoc(doc)
        update({
            ...(game && {
                syncedGameState: game.state,
                hostPlayerName: game.hostPlayerName,
                connectedPlayers: game.connectedPlayers,
            }),
            ...(round && { syncedRound: round }),
        })
    }, [update])

    const handleHostMessage = useCallback(
        (msg: HostMessage, peerId: string) => {
            if (msg.type === "HOST_ANNOUNCE") {
                // Everyone in an online room is connected to each other: only listen to
                // the first phone that announced itself as the host. It comes back as
                // another peer when it reloads, maybe before the old one is seen leaving.
                if (hostIdRef.current && hostIdRef.current !== msg.hostId) return
                hostIdRef.current = msg.hostId
                hostPeerIdRef.current = peerId
                showHostDoc()
                update({
                    roomCode: msg.roomCode,
                    connectionStatus: "connected",
                    error: null,
                })
                const pending = pendingJoinRef.current
                if (pending) {
                    sendToHost({
                        type: "JOIN",
                        token: getClientToken(),
                        playerName: pending.playerName,
                        photo: pending.photo,
                    })
                } else {
                    sendHello()
                }
                return
            }

            if (hostPeerIdRef.current !== peerId) return

            switch (msg.type) {
                case "JOIN_ACK": {
                    if (!msg.ok) {
                        // Either shown in the join dialog, or on the home screen when
                        // the host refused to give us our seat back
                        resetSession(
                            pendingJoinRef.current
                                ? { error: msg.reason }
                                : { statusNotice: msg.reason },
                        )
                        return
                    }
                    const pending = pendingJoinRef.current
                    pendingJoinRef.current = null
                    saveLastUsedPlayerName(msg.playerName)
                    update({ mode: "client", myPlayerName: msg.playerName, error: null })
                    pending?.settle(true)
                    return
                }
                case "SECRET":
                    update({ mySecret: msg.secret })
                    return
                case "ROOM_CLOSED":
                    resetSession(
                        pendingJoinRef.current
                            ? { error: msg.reason }
                            : { statusNotice: msg.reason },
                    )
                    return
            }
        },
        [resetSession, sendHello, sendToHost, showHostDoc, update],
    )

    const attachClientTransport = useCallback(
        (transport: SessionTransport) => {
            attachTransport(transport, () => [
                transport.onMessage("yjs", (data, peerId) => {
                    // Can arrive before the announcement of a new host
                    const docs = hostDocsRef.current
                    const doc = docs.get(peerId) ?? new Y.Doc()
                    docs.set(peerId, doc)
                    try {
                        Y.applyUpdate(doc, data, "remote")
                    } catch (e) {
                        console.error("Failed to apply Yjs update", e)
                        return
                    }
                    if (peerId === hostPeerIdRef.current) showHostDoc()
                }),
                transport.onMessage("host", (data, peerId) => {
                    const msg = decodeJson<HostMessage>(data)
                    if (msg) {
                        handleHostMessage(msg, peerId)
                    }
                }),
                transport.onPeerLeave(peerId => {
                    if (hostPeerIdRef.current !== peerId) return
                    hostPeerIdRef.current = null
                    if (transport.protocol === "trystero") {
                        update({ connectionStatus: "reconnecting" })
                        return
                    }
                    // Nothing can reconnect two phones without a signaling server
                    update({
                        connectionStatus: "disconnected",
                        statusNotice:
                            "Connection to the host lost. Leave the room, then pair again with a new QR code.",
                    })
                }),
                transport.onError(error => {
                    // Once in the room, other phones failing to connect is not our concern
                    if (pendingJoinRef.current && !hostPeerIdRef.current) {
                        update({ error })
                    }
                }),
            ])
        },
        [attachTransport, handleHostMessage, showHostDoc, update],
    )

    const joinOnlineRoom: SessionContextValue["joinOnlineRoom"] = useCallback(
        async (rawCode, rawName, options) => {
            const roomCode = normalizeRoomCode(rawCode)
            const playerName = cleanPlayerName(rawName)
            if (roomCode.length < 4) {
                update({ error: "Enter the 4-letter room code." })
                return false
            }
            if (!playerName) {
                update({ error: "Please enter your name." })
                return false
            }

            saveLastUsedPlayerName(playerName)
            resetSession({ connectionStatus: "connecting" })
            const attempt = attemptRef.current

            let transport: SessionTransport
            try {
                transport = await createTrysteroTransport(roomCode)
            } catch (err) {
                if (attempt === attemptRef.current) {
                    resetSession({
                        error: errorMessage(err, "Could not reach the online room."),
                    })
                }
                return false
            }
            if (attempt !== attemptRef.current) {
                transport.destroy()
                return false
            }

            // The mode stays "local" until the host accepts us, so that JoinDialog stays
            // mounted while connecting and can show what went wrong.
            return new Promise<boolean>(resolve => {
                const timer = window.setTimeout(() => {
                    resetSession({
                        error: `Room ${roomCode} did not respond. Make sure the host's screen is awake, or try Offline QR mode.`,
                    })
                }, JOIN_TIMEOUT_MS)

                pendingJoinRef.current = {
                    playerName,
                    photo: options?.photo,
                    settle: ok => {
                        window.clearTimeout(timer)
                        resolve(ok)
                    },
                }
                update({ roomCode })
                attachClientTransport(transport)
            })
        },
        [attachClientTransport, resetSession, update],
    )

    const acceptQrOffer: SessionContextValue["acceptQrOffer"] = useCallback(
        async (offerCode, rawName, options) => {
            const playerName = cleanPlayerName(rawName)
            if (!playerName) {
                throw new Error("Please enter your name first.")
            }

            saveLastUsedPlayerName(playerName)
            resetSession({ connectionStatus: "connecting" })
            const attempt = attemptRef.current

            // The host answers once it has scanned our QR code. There is no timeout as
            // that depends on people, but the join dialog can cancel.
            pendingJoinRef.current = {
                playerName,
                photo: options?.photo,
                settle: () => {},
            }
            const qr = createQrWebRtcTransport()
            attachClientTransport(qr)

            try {
                const answer = await qr.acceptOffer(offerCode)
                if (attempt === attemptRef.current) {
                    update({ roomCode: answer.roomCode })
                }
                return answer
            } catch (err) {
                if (attempt === attemptRef.current) {
                    resetSession()
                }
                throw err
            }
        },
        [attachClientTransport, resetSession, update],
    )

    const leaveRoom = useCallback(() => {
        if (viewRef.current.mode === "host") {
            sendHostMsg({ type: "ROOM_CLOSED", reason: "The host ended the room." })
        } else if (viewRef.current.mode === "client") {
            sendToHost({ type: "LEAVE" })
        }
        resetSession({}, { flush: viewRef.current.mode !== "local" })
    }, [resetSession, sendHostMsg, sendToHost])

    const sendIntent = useCallback(
        (intent: ClientIntent) => {
            if (viewRef.current.mode === "client") {
                sendToHost(intent)
            }
        },
        [sendToHost],
    )

    // --- Store bridge ------------------------------------------------------------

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
            if (viewRef.current.mode !== "host") return

            // Compare with the previous state rather than with the roster: a phone that
            // has just joined is in the roster before being in the state
            const names = new Set(state.players.map(p => p.name))
            for (const { name } of latestGameRef.current?.players ?? []) {
                if (names.has(name)) continue
                for (const peerId of rosterRef.current.removePlayer(name)) {
                    lastSentSecretRef.current.delete(peerId)
                    sendHostMsg(
                        {
                            type: "ROOM_CLOSED",
                            reason: "The host removed you from the game.",
                        },
                        peerId,
                    )
                }
            }

            latestGameRef.current = state
            syncGameToDoc()
        },
        [sendHostMsg, syncGameToDoc],
    )

    const publishRoundState = useCallback(
        (roundState: RoundState, roundId: number) => {
            if (viewRef.current.mode !== "host" || !ydocRef.current) return

            restoredRoundRef.current = null
            latestRoundRef.current = { roundId, roundState }
            writeRoundStateToYDoc(ydocRef.current, roundState, roundId)
            for (const [peerId, playerName] of rosterRef.current.entries()) {
                sendSecretToPeer(peerId, playerName)
            }
            persistRoom()
        },
        [persistRoom, sendSecretToPeer],
    )

    const getRestoredRound = useCallback((roundId: number) => {
        const restored = restoredRoundRef.current
        return restored?.roundId === roundId ? restored.roundState : null
    }, [])

    // Runs after the effects of StoreProvider, which registers its dispatch and loads
    // its own saved state: the room's state wins
    useEffect(() => {
        void restoreRoom()
    }, [restoreRoom])

    // Phones drop messages while their screen is locked: check in again on wake up
    useEffect(() => {
        const onVisible = () => {
            if (document.visibilityState === "visible") sendHello()
        }
        document.addEventListener("visibilitychange", onVisible)
        return () => document.removeEventListener("visibilitychange", onVisible)
    }, [sendHello])

    useEffect(
        () => () => {
            attemptRef.current++
            closeTransport()
            ydocRef.current?.destroy()
            hostDocsRef.current.forEach(doc => doc.destroy())
        },
        [closeTransport],
    )

    const value = useMemo<SessionContextValue>(
        () => ({
            ...view,
            isController: view.mode !== "client",
            isOnline: view.mode !== "local",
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
            getRestoredRound,
        }),
        [
            view,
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
            getRestoredRound,
        ],
    )

    return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export const useSession = () => useContext(SessionContext)
