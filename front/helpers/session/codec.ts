import { TransportChannel } from "./types"

const ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
const ROOM_CODE_LENGTH = 4

export const generateRoomCode = (random: () => number = Math.random): string => {
    let code = ""
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_ALPHABET[Math.trunc(random() * ROOM_ALPHABET.length)]
    }
    return code
}

export const normalizeRoomCode = (input: string): string =>
    input
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8)

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export const encodeJson = (value: unknown): Uint8Array =>
    textEncoder.encode(JSON.stringify(value))

export const decodeJson = <T>(bytes: Uint8Array): T | null => {
    try {
        return JSON.parse(textDecoder.decode(bytes)) as T
    } catch {
        return null
    }
}

const CHANNEL_TO_ID: Record<TransportChannel, number> = {
    yjs: 1,
    intent: 2,
    host: 3,
}

const ID_TO_CHANNEL: Record<number, TransportChannel> = {
    1: "yjs",
    2: "intent",
    3: "host",
}

/** 9-byte frame header: [msgId:4][index:2][total:2][channelId:1] */
const FRAME_HEADER_BYTES = 9
const DEFAULT_MAX_CHUNK_BYTES = 12_000

let nextMessageId = 1

export const chunkMessage = (
    channel: TransportChannel,
    payload: Uint8Array,
    maxChunkBytes: number = DEFAULT_MAX_CHUNK_BYTES,
): Uint8Array[] => {
    const msgId = nextMessageId++ >>> 0
    const channelId = CHANNEL_TO_ID[channel]
    const total = Math.max(1, Math.ceil(payload.byteLength / maxChunkBytes))
    const frames: Uint8Array[] = []

    for (let index = 0; index < total; index++) {
        const start = index * maxChunkBytes
        const slice = payload.subarray(start, start + maxChunkBytes)
        const frame = new Uint8Array(FRAME_HEADER_BYTES + slice.byteLength)
        const view = new DataView(frame.buffer)
        view.setUint32(0, msgId)
        view.setUint16(4, index)
        view.setUint16(6, total)
        view.setUint8(8, channelId)
        frame.set(slice, FRAME_HEADER_BYTES)
        frames.push(frame)
    }

    return frames
}

interface PendingMessage {
    channel: TransportChannel
    total: number
    parts: (Uint8Array | undefined)[]
    received: number
    createdAt: number
}

/** Reassembles framed chunks received over a WebRTC DataChannel */
export class MessageReassembler {
    private pending = new Map<string, PendingMessage>()

    push(
        peerId: string,
        frame: Uint8Array,
    ): { channel: TransportChannel; payload: Uint8Array } | null {
        if (frame.byteLength < FRAME_HEADER_BYTES) {
            return null
        }

        const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
        const msgId = view.getUint32(0)
        const index = view.getUint16(4)
        const total = view.getUint16(6)
        const channelId = view.getUint8(8)
        const channel = ID_TO_CHANNEL[channelId]

        if (!channel || total === 0 || index >= total) {
            return null
        }

        const body = frame.subarray(FRAME_HEADER_BYTES)

        if (total === 1) {
            return { channel, payload: body }
        }

        const key = `${peerId}:${msgId}`
        let entry = this.pending.get(key)
        if (!entry) {
            this.pruneStale()
            entry = {
                channel,
                total,
                parts: new Array(total),
                received: 0,
                createdAt: Date.now(),
            }
            this.pending.set(key, entry)
        }

        if (!entry.parts[index]) {
            entry.parts[index] = body.slice()
            entry.received++
        }

        if (entry.received < entry.total) {
            return null
        }

        this.pending.delete(key)
        const totalLength = entry.parts.reduce(
            (sum, part) => sum + (part?.byteLength ?? 0),
            0,
        )
        const payload = new Uint8Array(totalLength)
        let offset = 0
        for (const part of entry.parts) {
            if (!part) continue
            payload.set(part, offset)
            offset += part.byteLength
        }

        return { channel: entry.channel, payload }
    }

    private pruneStale() {
        const cutoff = Date.now() - 30_000
        for (const [key, entry] of this.pending.entries()) {
            if (entry.createdAt < cutoff) {
                this.pending.delete(key)
            }
        }
    }
}

export interface SignalPayload {
    kind: "offer" | "answer"
    roomCode: string
    sdp: string
}

const OFFER_PREFIX = "OU1:"
const ANSWER_PREFIX = "OU2:"

const toBase64Url = (bytes: Uint8Array): string => {
    let binary = ""
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i])
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

const fromBase64Url = (str: string): Uint8Array => {
    const padded =
        str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4)
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i)
    }
    return bytes
}

const pipeThroughStream = async (
    bytes: Uint8Array,
    transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array> => {
    const copy = new Uint8Array(bytes.byteLength)
    copy.set(bytes)
    // Pipe via Blob.stream() so readable and writable pump concurrently without
    // deadlocking browser TransformStream backpressure queues.
    const output = new Blob([copy]).stream().pipeThrough(transform)
    const buffer = await new Response(output).arrayBuffer()
    return new Uint8Array(buffer)
}

const compressBytes = async (
    bytes: Uint8Array,
): Promise<{ compressed: boolean; data: Uint8Array }> => {
    if (typeof CompressionStream === "undefined") {
        return { compressed: false, data: bytes }
    }

    try {
        const compressed = await pipeThroughStream(
            bytes,
            new CompressionStream("deflate-raw"),
        )
        if (compressed.byteLength < bytes.byteLength) {
            return { compressed: true, data: compressed }
        }
    } catch {
        // Fall back to uncompressed encoding
    }

    return { compressed: false, data: bytes }
}

const decompressBytes = async (bytes: Uint8Array): Promise<Uint8Array> =>
    pipeThroughStream(bytes, new DecompressionStream("deflate-raw"))

/** Encodes a WebRTC SDP offer/answer into a compact QR-friendly string */
export const encodeSignalPayload = async (payload: SignalPayload): Promise<string> => {
    const prefix = payload.kind === "offer" ? OFFER_PREFIX : ANSWER_PREFIX
    const raw = encodeJson({ r: payload.roomCode, s: payload.sdp })
    const { compressed, data } = await compressBytes(raw)
    return `${prefix}${compressed ? "1" : "0"}${toBase64Url(data)}`
}

/** Decodes a scanned offline WebRTC QR string back into an offer/answer */
export const decodeSignalPayload = async (
    text: string,
): Promise<SignalPayload | null> => {
    const trimmed = text.trim()
    let kind: "offer" | "answer"
    let rest: string

    if (trimmed.startsWith(OFFER_PREFIX)) {
        kind = "offer"
        rest = trimmed.slice(OFFER_PREFIX.length)
    } else if (trimmed.startsWith(ANSWER_PREFIX)) {
        kind = "answer"
        rest = trimmed.slice(ANSWER_PREFIX.length)
    } else {
        return null
    }

    const mode = rest[0]
    const body = rest.slice(1)
    if ((mode !== "0" && mode !== "1") || !body) {
        return null
    }

    try {
        const rawBytes = fromBase64Url(body)
        const jsonBytes = mode === "1" ? await decompressBytes(rawBytes) : rawBytes
        const parsed = decodeJson<{ r?: string; s?: string }>(jsonBytes)
        if (!parsed?.r || !parsed?.s) {
            return null
        }
        return {
            kind,
            roomCode: parsed.r,
            sdp: parsed.s,
        }
    } catch {
        return null
    }
}
