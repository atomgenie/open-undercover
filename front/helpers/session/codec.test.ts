import { describe, expect, test } from "bun:test"
import {
    chunkMessage,
    decodeSignalPayload,
    encodeSignalPayload,
    generateRoomCode,
    MessageReassembler,
    normalizeRoomCode,
} from "./codec"

describe("room codes", () => {
    test("generateRoomCode produces a 4-char code without ambiguous characters", () => {
        const code = generateRoomCode(() => 0)
        expect(code).toHaveLength(4)
        expect(code).toMatch(/^[A-Z0-9]{4}$/)
        expect(code).not.toMatch(/[01ILO]/)
    })

    test("normalizeRoomCode uppercases and strips separators", () => {
        expect(normalizeRoomCode("  k7-p9 ")).toBe("K7P9")
    })
})

describe("message chunking and reassembly", () => {
    test("round-trips a single small message", () => {
        const payload = new Uint8Array([1, 2, 3, 4, 5])
        const frames = chunkMessage("intent", payload, 100)
        expect(frames).toHaveLength(1)

        const reassembler = new MessageReassembler()
        const result = reassembler.push("peer-1", frames[0])
        expect(result?.channel).toBe("intent")
        expect(Array.from(result?.payload ?? [])).toEqual([1, 2, 3, 4, 5])
    })

    test("round-trips a multi-chunk payload even when chunks arrive out of order", () => {
        const payload = new Uint8Array(50)
        for (let i = 0; i < payload.length; i++) payload[i] = i

        const frames = chunkMessage("yjs", payload, 16)
        expect(frames.length).toBe(4)

        const reassembler = new MessageReassembler()
        expect(reassembler.push("peer-1", frames[2])).toBeNull()
        expect(reassembler.push("peer-1", frames[0])).toBeNull()
        expect(reassembler.push("peer-1", frames[3])).toBeNull()
        const done = reassembler.push("peer-1", frames[1])

        expect(done?.channel).toBe("yjs")
        expect(Array.from(done?.payload ?? [])).toEqual(Array.from(payload))
    })
})

describe("offline WebRTC QR signal codec", () => {
    test("round-trips offer and answer payloads", async () => {
        const sdp =
            "v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=ice-ufrag:abcd\r\na=ice-pwd:supersecretpassword\r\n"

        const offerText = await encodeSignalPayload({
            kind: "offer",
            roomCode: "K7P9",
            sdp,
        })
        expect(offerText.startsWith("OU1:")).toBe(true)

        const decodedOffer = await decodeSignalPayload(offerText)
        expect(decodedOffer).toEqual({ kind: "offer", roomCode: "K7P9", sdp })

        const answerText = await encodeSignalPayload({
            kind: "answer",
            roomCode: "K7P9",
            sdp,
        })
        expect(answerText.startsWith("OU2:")).toBe(true)
        expect(await decodeSignalPayload(answerText)).toEqual({
            kind: "answer",
            roomCode: "K7P9",
            sdp,
        })
    })

    test("rejects unrelated QR strings", async () => {
        expect(await decodeSignalPayload("https://example.com")).toBeNull()
        expect(await decodeSignalPayload("OU1:9invalid")).toBeNull()
    })
})
