import { describe, expect, test } from "bun:test"
import { cleanPlayerName, parseClientIntent } from "./intent"

describe("parseClientIntent", () => {
    test("cleans the name and keeps a valid photo", () => {
        expect(
            parseClientIntent({
                type: "JOIN",
                token: "t",
                playerName: "  Sam ",
                photo: "data:image/jpeg;base64,AAA",
            }),
        ).toEqual({
            type: "JOIN",
            token: "t",
            playerName: "Sam",
            photo: "data:image/jpeg;base64,AAA",
        })
    })

    test("drops photos that aren't small inline images", () => {
        const join = { type: "JOIN", token: "t", playerName: "Sam" } as const
        expect(parseClientIntent({ ...join, photo: "https://evil.test/a.png" })).toEqual(
            join,
        )
        expect(
            parseClientIntent({
                type: "SET_PLAYER_PHOTO",
                photo: `data:image/jpeg;base64,${"A".repeat(300_000)}`,
            }),
        ).toBeNull()
        expect(parseClientIntent({ type: "SET_PLAYER_PHOTO" })).toEqual({
            type: "SET_PLAYER_PHOTO",
        })
    })

    test("rejects malformed messages", () => {
        expect(parseClientIntent(null)).toBeNull()
        expect(parseClientIntent("JOIN")).toBeNull()
        expect(parseClientIntent({ type: "JOIN", token: "t" })).toBeNull()
        expect(parseClientIntent({ type: "CAST_VOTE", targetName: "Bob" })).toBeNull()
        expect(
            parseClientIntent({ type: "SET_PLAYER_LANGUAGE", language: "de" }),
        ).toBeNull()
        expect(parseClientIntent({ type: "ADD_SCORE" })).toBeNull()
    })
})

test("cleanPlayerName trims and caps the length", () => {
    expect(cleanPlayerName(`  ${"a".repeat(23)} bcd`)).toBe("a".repeat(23))
})
