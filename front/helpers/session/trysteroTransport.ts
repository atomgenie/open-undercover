import { SessionTransport, TransportChannel } from "./types"

const APP_ID = "open-undercover-p2p-v1"
const DEFAULT_CONNECT_TIMEOUT_MS = 8000
const ICE_SERVERS: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
]

export class TrysteroUnavailableError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "TrysteroUnavailableError"
    }
}

const toUint8Array = (data: unknown): Uint8Array => {
    if (data instanceof Uint8Array) return data
    if (data instanceof ArrayBuffer) return new Uint8Array(data)
    if (ArrayBuffer.isView(data)) {
        return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    }
    return new Uint8Array()
}

/**
 * Online serverless WebRTC transport backed by Trystero.
 * Dynamically imports Trystero so SSR / Next.js builds stay clean.
 */
export const createTrysteroTransport = async (
    roomCode: string,
    options?: { timeoutMs?: number },
): Promise<SessionTransport> => {
    if (typeof window === "undefined") {
        throw new TrysteroUnavailableError("Trystero requires a browser environment")
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
        throw new TrysteroUnavailableError("Device is offline")
    }

    const { joinRoom } = await import("trystero")
    const room = joinRoom(
        {
            appId: APP_ID,
            identity: "none",
            rtcConfig: { iceServers: ICE_SERVERS },
        },
        roomCode,
    )

    const yjsAction = room.makeAction<Uint8Array>("yjs")
    const intentAction = room.makeAction<Uint8Array>("intent")
    const hostAction = room.makeAction<Uint8Array>("host")

    const actions = {
        yjs: yjsAction,
        intent: intentAction,
        host: hostAction,
    }

    const relayErrorListeners = new Set<(reason: string) => void>()
    let failedBeforeReady: string | null = null

    const unsubError = room.onError(error => {
        if (error.code === "relay-failed") {
            failedBeforeReady = error.message || "Unable to reach signaling relays"
            relayErrorListeners.forEach(cb => cb(failedBeforeReady!))
        } else if (
            error.code === "peer-connect-failed" ||
            error.code === "handshake-failed"
        ) {
            relayErrorListeners.forEach(cb =>
                cb(
                    "Direct P2P connection was blocked by the network. Try using the same Wi-Fi or Offline QR mode.",
                ),
            )
        }
    })

    const timeoutMs = options?.timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS
    try {
        await Promise.race([
            room.ready.then(() => {
                if (failedBeforeReady) {
                    throw new TrysteroUnavailableError(failedBeforeReady)
                }
            }),
            new Promise<never>((_, reject) => {
                const timer = window.setTimeout(() => {
                    reject(
                        new TrysteroUnavailableError(
                            "Signaling relays did not respond in time",
                        ),
                    )
                }, timeoutMs)
                room.ready.finally(() => window.clearTimeout(timer))
            }),
        ])
    } catch (error) {
        unsubError()
        void room.leave().catch(() => {})
        if (error instanceof TrysteroUnavailableError) {
            throw error
        }
        throw new TrysteroUnavailableError(
            error instanceof Error ? error.message : "Failed to connect via Trystero",
        )
    }

    return {
        protocol: "trystero",
        send(channel: TransportChannel, data: Uint8Array, peerId?: string) {
            const action = actions[channel]
            void action
                .send(data, peerId ? { target: peerId } : undefined)
                .catch(() => {})
        },
        onMessage(channel, cb) {
            return actions[channel].onMessage((data, context) => {
                cb(toUint8Array(data), context.peerId)
            })
        },
        onPeerJoin(cb) {
            return room.onPeerJoin(context => cb(context.peerId), { replay: true })
        },
        onPeerLeave(cb) {
            return room.onPeerLeave(context => cb(context.peerId))
        },
        onRelayError(cb) {
            relayErrorListeners.add(cb)
            return () => relayErrorListeners.delete(cb)
        },
        destroy() {
            unsubError()
            relayErrorListeners.clear()
            void room.leave().catch(() => {})
        },
    }
}
