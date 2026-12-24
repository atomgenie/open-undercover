/** Side of the saved square, in pixels: sharp on the biggest avatar, light in localStorage */
export const PHOTO_SIZE = 256

const PHOTO_QUALITY = 0.8

/** Largest centered square that fits in a `width` x `height` image */
export const getCenterCrop = (
    width: number,
    height: number,
): { x: number; y: number; size: number } => {
    const size = Math.min(width, height)

    return { x: (width - size) / 2, y: (height - size) / 2, size }
}

/** Crops an image or video frame to a small square and returns it as a JPEG data URL */
export const toPhoto = (
    source: CanvasImageSource,
    width: number,
    height: number,
    mirrored = false,
): string => {
    const canvas = document.createElement("canvas")
    canvas.width = PHOTO_SIZE
    canvas.height = PHOTO_SIZE

    const context = canvas.getContext("2d")
    if (!context || width === 0 || height === 0) {
        throw new Error("Cannot draw the photo")
    }

    // JPEG has no transparency: without this, see-through pixels turn black
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE)

    if (mirrored) {
        context.translate(PHOTO_SIZE, 0)
        context.scale(-1, 1)
    }

    const { x, y, size } = getCenterCrop(width, height)
    context.drawImage(source, x, y, size, size, 0, 0, PHOTO_SIZE, PHOTO_SIZE)

    return canvas.toDataURL("image/jpeg", PHOTO_QUALITY)
}

/** Same as `toPhoto`, for an image file picked by the user */
export const fileToPhoto = async (file: File): Promise<string> => {
    const url = URL.createObjectURL(file)
    try {
        const image = new Image()
        image.src = url
        await image.decode()

        return toPhoto(image, image.naturalWidth, image.naturalHeight)
    } finally {
        URL.revokeObjectURL(url)
    }
}
