import { describe, expect, test } from "bun:test"

import { getCenterCrop } from "./photo"

describe("getCenterCrop", () => {
    test("trims the sides of a landscape image", () => {
        expect(getCenterCrop(1280, 720)).toEqual({ x: 280, y: 0, size: 720 })
    })

    test("trims the top and bottom of a portrait image", () => {
        expect(getCenterCrop(720, 1280)).toEqual({ x: 0, y: 280, size: 720 })
    })

    test("keeps a square image whole", () => {
        expect(getCenterCrop(500, 500)).toEqual({ x: 0, y: 0, size: 500 })
    })
})
