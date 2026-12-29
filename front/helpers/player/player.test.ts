import { describe, expect, test } from "bun:test"

import {
    getAvatarColor,
    getInitials,
    isPlayerNameValid,
    findSameName,
    formatNames,
} from "./player"

describe("getInitials", () => {
    test("returns the uppercased first letter", () => {
        expect(getInitials("alice")).toBe("A")
    })

    test("falls back to ? for an empty name", () => {
        expect(getInitials("")).toBe("?")
    })
})

describe("isPlayerNameValid", () => {
    const players = [{ name: "Alice", score: 0 }]

    test("rejects blank names", () => {
        expect(isPlayerNameValid("   ", players)).toBe(false)
    })

    test("rejects duplicates, ignoring surrounding spaces", () => {
        expect(isPlayerNameValid(" Alice ", players)).toBe(false)
    })

    test("accepts a new name", () => {
        expect(isPlayerNameValid("Bob", players)).toBe(true)
    })
})

describe("getAvatarColor", () => {
    test("is stable for a given name", () => {
        expect(getAvatarColor("Alice")).toBe(getAvatarColor("Alice"))
    })

    test("gives every player at the table a distinct color", () => {
        const table = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]
        const colors = new Set(table.map(name => getAvatarColor(name, table)))
        expect(colors.size).toBe(table.length)
    })
})

test("findSameName ignores the case", () => {
    expect(findSameName("sam", ["Alex", "Sam"])).toBe("Sam")
    expect(findSameName("Samy", ["Alex", "Sam"])).toBeUndefined()
})

test("formatNames stays short", () => {
    expect(formatNames(["Alice"])).toBe("Alice")
    expect(formatNames(["Alice", "Bob"])).toBe("Alice & Bob")
    expect(formatNames(["Alice", "Bob", "Carol"])).toBe("Alice & 2 others")
})
