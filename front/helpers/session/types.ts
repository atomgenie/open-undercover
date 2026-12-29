import { Language } from "helpers/words"

export type SessionMode = "local" | "host" | "client"

export type ProtocolPreference = "auto" | "trystero" | "qr"

export type ActiveProtocol = "trystero" | "qr" | null

export type ConnectionStatus =
    "idle" | "connecting" | "connected" | "reconnecting" | "disconnected"

export interface PlayerSecret {
    roundId: number
    playerName: string
    isMrWhite: boolean
    /** Secret word in every supported language, or null for Mr. White */
    words: Record<Language, string> | null
    /** Who this player is voting for, as votes stay hidden until they are revealed */
    vote: string | null
}

export type ClientIntent =
    | { type: "HELLO"; token: string; playerName: string }
    | { type: "JOIN"; token: string; playerName: string; photo?: string }
    /** Left on purpose, unlike a dropped connection: the player is removed */
    | { type: "LEAVE" }
    | { type: "SET_PLAYER_PHOTO"; photo?: string }
    | { type: "SET_PLAYER_LANGUAGE"; language: Language }
    | { type: "MARK_WORD_SEEN" }
    /** `voteNumber` lets the host drop a vote that arrives after the ejection */
    | { type: "CAST_VOTE"; targetName: string | null; voteNumber: number }
    | { type: "SUBMIT_MR_WHITE_GUESS"; guess: string }

export type HostMessage =
    /** `hostId` survives a reload of the host's page, unlike its peer ID */
    | { type: "HOST_ANNOUNCE"; roomCode: string; hostId: string }
    | { type: "JOIN_ACK"; ok: true; playerName: string }
    | { type: "JOIN_ACK"; ok: false; reason: string }
    | { type: "SECRET"; secret: PlayerSecret | null }
    /** This phone has to leave: room ended, player removed, protocol switched */
    | { type: "ROOM_CLOSED"; reason: string }

export type TransportChannel = "yjs" | "intent" | "host"

export interface SessionTransport {
    readonly protocol: "trystero" | "qr"
    send(channel: TransportChannel, data: Uint8Array, peerId?: string): void
    onMessage(
        channel: TransportChannel,
        cb: (data: Uint8Array, peerId: string) => void,
    ): () => void
    onPeerJoin(cb: (peerId: string) => void): () => void
    onPeerLeave(cb: (peerId: string) => void): () => void
    /** Relays lost, or a phone that could not be reached. The transport stays usable */
    onError(cb: (reason: string) => void): () => void
    destroy(): void
}
