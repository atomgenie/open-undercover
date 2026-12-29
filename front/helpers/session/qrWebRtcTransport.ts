import {
    chunkMessage,
    decodeSignalPayload,
    encodeSignalPayload,
    MessageReassembler,
} from "./codec"
import { SessionTransport, TransportChannel } from "./types"

const ICE_WAIT_MAX_MS = 2500
const ICE_SETTLE_AFTER_CANDIDATE_MS = 700

const createPeerConnection = (): RTCPeerConnection => {
    const isOnline = typeof navigator !== "undefined" && navigator.onLine
    const iceServers: RTCIceServer[] = isOnline
        ? [{ urls: "stun:stun.l.google.com:19302" }]
        : []
    return new RTCPeerConnection({ iceServers })
}

const waitForIceGathering = (pc: RTCPeerConnection): Promise<void> =>
    new Promise(resolve => {
        if (pc.iceGatheringState === "complete") {
            resolve()
            return
        }

        let done = false
        let settleTimer: number | null = null

        const finish = () => {
            if (done) return
            done = true
            window.clearTimeout(maxTimer)
            if (settleTimer !== null) window.clearTimeout(settleTimer)
            pc.removeEventListener("icegatheringstatechange", onState)
            pc.removeEventListener("icecandidate", onCandidate)
            resolve()
        }

        const onState = () => {
            if (pc.iceGatheringState === "complete") {
                finish()
            }
        }

        const onCandidate = (event: RTCPeerConnectionIceEvent) => {
            if (!event.candidate) {
                finish()
                return
            }
            if (settleTimer === null) {
                settleTimer = window.setTimeout(finish, ICE_SETTLE_AFTER_CANDIDATE_MS)
            }
        }

        const maxTimer = window.setTimeout(finish, ICE_WAIT_MAX_MS)
        pc.addEventListener("icegatheringstatechange", onState)
        pc.addEventListener("icecandidate", onCandidate)
    })

export interface QrWebRtcTransport extends SessionTransport {
    readonly protocol: "qr"
    /** Host: create a new offer QR string to pair one child phone */
    createOffer(roomCode: string): Promise<{ pairingId: string; offerCode: string }>
    /** Host: finish pairing after scanning the child's answer QR string */
    acceptAnswer(pairingId: string, answerCode: string): Promise<void>
    /** Host: cancel an in-progress pairing offer */
    cancelPairing(pairingId: string): void
    /** Client: accept the host's offer QR string and produce an answer QR string */
    acceptOffer(offerCode: string): Promise<{ roomCode: string; answerCode: string }>
}

interface PeerEntry {
    pc: RTCPeerConnection
    dc: RTCDataChannel | null
    open: boolean
    /** Host side: the child's answer was scanned, so the connection should succeed */
    answered: boolean
}

let peerSeq = 1

/**
 * Direct WebRTC DataChannel transport paired via 2-way QR codes.
 * Works completely offline on local Wi-Fi / hotspot with zero signaling server.
 */
export const createQrWebRtcTransport = (): QrWebRtcTransport => {
    const peers = new Map<string, PeerEntry>()
    const reassembler = new MessageReassembler()

    const messageListeners: Record<
        TransportChannel,
        Set<(data: Uint8Array, peerId: string) => void>
    > = {
        yjs: new Set(),
        intent: new Set(),
        host: new Set(),
    }
    const joinListeners = new Set<(peerId: string) => void>()
    const leaveListeners = new Set<(peerId: string) => void>()
    const errorListeners = new Set<(reason: string) => void>()

    const removePeer = (peerId: string) => {
        const entry = peers.get(peerId)
        if (!entry) return
        peers.delete(peerId)
        const wasOpen = entry.open
        entry.open = false
        try {
            entry.dc?.close()
        } catch {}
        try {
            entry.pc.close()
        } catch {}
        if (wasOpen) {
            leaveListeners.forEach(cb => cb(peerId))
        }
    }

    const attachDataChannel = (peerId: string, entry: PeerEntry, dc: RTCDataChannel) => {
        dc.binaryType = "arraybuffer"
        entry.dc = dc

        dc.onopen = () => {
            if (entry.open) return
            entry.open = true
            joinListeners.forEach(cb => cb(peerId))
        }

        dc.onmessage = event => {
            const raw =
                event.data instanceof ArrayBuffer
                    ? new Uint8Array(event.data)
                    : event.data instanceof Uint8Array
                      ? event.data
                      : null
            if (!raw) return
            const assembled = reassembler.push(peerId, raw)
            if (!assembled) return
            messageListeners[assembled.channel].forEach(cb =>
                cb(assembled.payload, peerId),
            )
        }

        dc.onclose = () => removePeer(peerId)
        dc.onerror = () => removePeer(peerId)
    }

    const attachPeerLifecycle = (peerId: string, entry: PeerEntry) => {
        entry.pc.onconnectionstatechange = () => {
            // "disconnected" is left alone: it is often a short Wi-Fi or screen lock
            // blip, and giving up would mean pairing with two QR codes again
            if (entry.pc.connectionState !== "failed") return

            if (entry.open) {
                removePeer(peerId)
            } else if (entry.answered) {
                removePeer(peerId)
                errorListeners.forEach(cb =>
                    cb(
                        "Pairing failed. Check that both phones are on the same Wi-Fi or hotspot, then pair again.",
                    ),
                )
            }
            // Otherwise a child is still waiting for the host to scan its answer. Its
            // checks time out in the meantime but recover once the host connects
        }
    }

    return {
        protocol: "qr",

        async createOffer(roomCode: string) {
            const pairingId = `qr-peer-${peerSeq++}`
            const pc = createPeerConnection()
            const entry: PeerEntry = { pc, dc: null, open: false, answered: false }
            peers.set(pairingId, entry)

            attachPeerLifecycle(pairingId, entry)
            const dc = pc.createDataChannel("ou", { ordered: true })
            attachDataChannel(pairingId, entry, dc)

            const offer = await pc.createOffer()
            await pc.setLocalDescription(offer)
            await waitForIceGathering(pc)

            const sdp = pc.localDescription?.sdp
            if (!sdp) {
                removePeer(pairingId)
                throw new Error("Could not build WebRTC offer")
            }

            const offerCode = await encodeSignalPayload({
                kind: "offer",
                roomCode,
                sdp,
            })

            return { pairingId, offerCode }
        },

        async acceptAnswer(pairingId: string, answerCode: string) {
            const entry = peers.get(pairingId)
            if (!entry) {
                throw new Error("Pairing session expired — generate a fresh QR code.")
            }

            const decoded = await decodeSignalPayload(answerCode)
            if (!decoded || decoded.kind !== "answer") {
                throw new Error("That QR code is not a valid player response.")
            }

            await entry.pc.setRemoteDescription({
                type: "answer",
                sdp: decoded.sdp,
            })
            entry.answered = true
        },

        cancelPairing(pairingId: string) {
            const entry = peers.get(pairingId)
            if (entry && !entry.open) {
                removePeer(pairingId)
            }
        },

        async acceptOffer(offerCode: string) {
            const decoded = await decodeSignalPayload(offerCode)
            if (!decoded || decoded.kind !== "offer") {
                throw new Error("That QR code is not a valid room invite.")
            }

            // Client connects to a single host peer
            for (const existingId of Array.from(peers.keys())) {
                removePeer(existingId)
            }

            const peerId = `qr-host-${peerSeq++}`
            const pc = createPeerConnection()
            const entry: PeerEntry = { pc, dc: null, open: false, answered: false }
            peers.set(peerId, entry)

            attachPeerLifecycle(peerId, entry)
            pc.ondatachannel = event => {
                attachDataChannel(peerId, entry, event.channel)
            }

            await pc.setRemoteDescription({
                type: "offer",
                sdp: decoded.sdp,
            })
            const answer = await pc.createAnswer()
            await pc.setLocalDescription(answer)
            await waitForIceGathering(pc)

            const sdp = pc.localDescription?.sdp
            if (!sdp) {
                removePeer(peerId)
                throw new Error("Could not build WebRTC answer")
            }

            const answerCode = await encodeSignalPayload({
                kind: "answer",
                roomCode: decoded.roomCode,
                sdp,
            })

            return { roomCode: decoded.roomCode, answerCode }
        },

        send(channel, data, peerId) {
            const frames = chunkMessage(channel, data)
            const targets = peerId
                ? ([peers.get(peerId)].filter(Boolean) as PeerEntry[])
                : Array.from(peers.values())

            for (const entry of targets) {
                if (!entry.open || !entry.dc || entry.dc.readyState !== "open") {
                    continue
                }
                for (const frame of frames) {
                    try {
                        const copy = new ArrayBuffer(frame.byteLength)
                        new Uint8Array(copy).set(frame)
                        entry.dc.send(copy)
                    } catch {
                        // Ignore transient send errors; lifecycle handler cleans up
                    }
                }
            }
        },

        onMessage(channel, cb) {
            messageListeners[channel].add(cb)
            return () => messageListeners[channel].delete(cb)
        },

        onPeerJoin(cb) {
            joinListeners.add(cb)
            for (const [peerId, entry] of peers.entries()) {
                if (entry.open) cb(peerId)
            }
            return () => joinListeners.delete(cb)
        },

        onPeerLeave(cb) {
            leaveListeners.add(cb)
            return () => leaveListeners.delete(cb)
        },

        onError(cb) {
            errorListeners.add(cb)
            return () => errorListeners.delete(cb)
        },

        destroy() {
            for (const peerId of Array.from(peers.keys())) {
                removePeer(peerId)
            }
            messageListeners.yjs.clear()
            messageListeners.intent.clear()
            messageListeners.host.clear()
            joinListeners.clear()
            leaveListeners.clear()
            errorListeners.clear()
        },
    }
}
