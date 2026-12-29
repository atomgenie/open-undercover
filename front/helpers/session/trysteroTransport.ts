import { SessionTransport } from "./types"

/** Phones only find each other when they use the same ID */
const APP_ID = "com.tamtanguy.undercover"
const RELAY_TIMEOUT_MS = 8000
const RELAY_POLL_MS = 100
const ICE_SERVERS: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
]

const toUint8Array = (data: unknown): Uint8Array => {
    if (data instanceof Uint8Array) return data
    if (data instanceof ArrayBuffer) return new Uint8Array(data)
    if (ArrayBuffer.isView(data)) {
        return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    }
    return new Uint8Array()
}

/**
 * Online serverless WebRTC transport backed by Trystero. Rejects when no signaling
 * relay can be reached.
 * Dynamically imports Trystero so SSR / Next.js builds stay clean.
 */
export const createTrysteroTransport = async (
    roomCode: string,
): Promise<SessionTransport> => {
    if (!navigator.onLine) {
        throw new Error("This phone is offline.")
    }

    const { joinRoom, getRelaySockets } = await import("trystero").catch(() => {
        throw new Error("Could not load the online mode. Check your connection.")
    })
    const room = joinRoom(
        {
            appId: APP_ID,
            identity: "none",
            rtcConfig: { iceServers: ICE_SERVERS },
        },
        roomCode,
    )

    const actions = {
        yjs: room.makeAction<Uint8Array>("yjs"),
        intent: room.makeAction<Uint8Array>("intent"),
        host: room.makeAction<Uint8Array>("host"),
    }

    const errorListeners = new Set<(reason: string) => void>()
    let relaysFailed = false

    const unsubError = room.onError(error => {
        if (error.code === "relay-failed") {
            relaysFailed = true
            errorListeners.forEach(cb =>
                cb("Online signaling lost. Check your internet connection."),
            )
        } else if (
            error.code === "peer-connect-failed" ||
            error.code === "handshake-failed"
        ) {
            errorListeners.forEach(cb =>
                cb(
                    "A direct connection was blocked by the network. Try the same Wi-Fi or Offline QR mode.",
                ),
            )
        }
    })

    const destroy = () => {
        unsubError()
        errorListeners.clear()
        void room.leave().catch(() => {})
    }

    // `room.ready` only means the local identity is set up. Without an open relay
    // nobody can find the room, so wait for one before calling it online.
    const hasOpenRelay = () =>
        Object.values(getRelaySockets()).some(
            socket => socket.readyState === WebSocket.OPEN,
        )
    const deadline = Date.now() + RELAY_TIMEOUT_MS
    while (!hasOpenRelay()) {
        if (relaysFailed || Date.now() > deadline) {
            destroy()
            throw new Error("Could not reach the online relays.")
        }
        await new Promise(resolve => window.setTimeout(resolve, RELAY_POLL_MS))
    }

    return {
        protocol: "trystero",
        send(channel, data, peerId) {
            void actions[channel]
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
        onError(cb) {
            errorListeners.add(cb)
            return () => errorListeners.delete(cb)
        },
        destroy,
    }
}
