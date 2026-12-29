import { Language } from "helpers/words"

export type SessionMode = "local" | "host" | "client"

export type ProtocolPreference = "auto" | "trystero" | "qr"

export type ActiveProtocol = "trystero" | "qr" | null

export type ConnectionStatus =
    "idle" | "connecting" | "connected" | "fallback-qr" | "reconnecting" | "disconnected"

export interface PlayerSecret {
    roundId: number
    playerName: string
    isMrWhite: boolean
    /** Secret word in every supported language, or null for Mr. White */
    words: Record<Language, string> | null
}

export type ClientIntent =
    | { type: "HELLO"; token: string; playerName?: string }
    | { type: "JOIN"; token: string; playerName: string; photo?: string }
    | { type: "SET_PLAYER_PHOTO"; photo?: string }
    | { type: "SET_PLAYER_LANGUAGE"; language: Language }
    | { type: "MARK_WORD_SEEN" }
    | { type: "CAST_VOTE"; targetName: string | null }
    | { type: "SUBMIT_MR_WHITE_GUESS"; guess: string }

export type HostMessage =
    | { type: "HOST_ANNOUNCE"; roomCode: string }
    | { type: "JOIN_ACK"; ok: true; playerName: string }
    | { type: "JOIN_ACK"; ok: false; reason: string }
    | { type: "SECRET"; secret: PlayerSecret | null }
    | { type: "ROOM_CLOSED" }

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
    onRelayError?(cb: (reason: string) => void): () => void
    destroy(): void
}
