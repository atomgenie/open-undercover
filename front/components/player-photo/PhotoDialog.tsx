import { fileToPhoto, toPhoto } from "helpers/photo"
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
    FiCamera,
    FiCameraOff,
    FiCheck,
    FiImage,
    FiRefreshCw,
    FiTrash2,
    FiX,
} from "react-icons/fi"
import { Player } from "types/player"

interface props {
    player: Player
    /** Called without a photo to remove the current one */
    onSave: (photo?: string) => void
    onClose: () => void
}

type CameraStatus = "starting" | "ready" | "unavailable"

export const PhotoDialog: React.FC<props> = ({ player, onSave, onClose }) => {
    /** Photo on screen. When there is none, the live camera is shown instead */
    const [photo, setPhoto] = useState(player.photo)
    const [status, setStatus] = useState<CameraStatus>("starting")
    const [facingMode, setFacingMode] = useState<"user" | "environment">("user")
    const [mirrored, setMirrored] = useState(true)
    const [canFlip, setCanFlip] = useState(false)
    const [fileError, setFileError] = useState(false)
    const videoRef = useRef<HTMLVideoElement>(null)
    const fileRef = useRef<HTMLInputElement>(null)

    const isLive = photo === undefined

    // The camera only runs while its picture is on screen
    useEffect(() => {
        if (!isLive) {
            return
        }

        let cancelled = false
        let stream: MediaStream | undefined

        const startCamera = async () => {
            setStatus("starting")
            try {
                // `mediaDevices` is undefined outside of HTTPS, which also lands in `catch`
                const newStream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
                })
                if (cancelled) {
                    newStream.getTracks().forEach(track => track.stop())
                    return
                }

                stream = newStream
                // Like a mirror for selfies, but not for the back camera
                const settings = newStream.getVideoTracks()[0].getSettings()
                setMirrored(settings.facingMode !== "environment")
                if (videoRef.current) {
                    videoRef.current.srcObject = newStream
                }

                const devices = await navigator.mediaDevices.enumerateDevices()
                if (!cancelled) {
                    setCanFlip(devices.filter(d => d.kind === "videoinput").length > 1)
                }
            } catch (e) {
                if (!cancelled) {
                    console.error("Failed to start the camera", e)
                    setStatus("unavailable")
                }
            }
        }

        startCamera()

        return () => {
            cancelled = true
            stream?.getTracks().forEach(track => track.stop())
        }
    }, [isLive, facingMode])

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                // Captured first, so the settings sheet underneath stays open
                e.stopPropagation()
                onClose()
            }
        }

        window.addEventListener("keydown", onKeyDown, true)
        return () => window.removeEventListener("keydown", onKeyDown, true)
    }, [onClose])

    const handleCapture = () => {
        const video = videoRef.current
        if (!video || status !== "ready") {
            return
        }

        setFileError(false)
        setPhoto(toPhoto(video, video.videoWidth, video.videoHeight, mirrored))
    }

    const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        // Lets the same file be picked again
        e.target.value = ""
        if (!file) {
            return
        }

        try {
            setPhoto(await fileToPhoto(file))
            setFileError(false)
        } catch (error) {
            console.error("Failed to read the image", error)
            setFileError(true)
        }
    }

    const primaryButtonClass =
        "pop-border pop-shadow pop-press h-13 rounded-2xl flex items-center justify-center gap-2 font-extrabold uppercase tracking-wide"
    const secondaryButtonClass =
        "pop-border pop-shadow-sm pop-press h-12 rounded-2xl bg-surface flex items-center justify-center gap-2 font-bold"

    // Rendered in <body>: the animated parents would otherwise trap `position: fixed`
    return createPortal(
        <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 animate-fade-in p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onClick={e => {
                // React events bubble through portals, up to the settings sheet
                e.stopPropagation()
                onClose()
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="photo-title"
                className="pop-card bg-paper w-full max-w-sm max-h-full overflow-y-auto p-5 flex flex-col gap-5 text-fg animate-pop-in"
                onClick={e => e.stopPropagation()}
            >
                <div className="flex items-center gap-3">
                    <h2
                        id="photo-title"
                        className="flex-grow min-w-0 truncate text-2xl font-extrabold tracking-tight"
                    >
                        {player.name}'s photo
                    </h2>
                    <button
                        className="pop-border pop-shadow-sm pop-press h-10 w-10 flex-shrink-0 flex items-center justify-center rounded-xl bg-surface text-xl"
                        onClick={onClose}
                        aria-label="Close photo"
                        autoFocus
                    >
                        <FiX />
                    </button>
                </div>

                <div className="relative mx-auto h-60 w-60 flex-shrink-0">
                    <div className="pop-border pop-shadow h-full w-full rounded-full overflow-hidden bg-surface-muted flex items-center justify-center text-muted text-center font-semibold">
                        {photo && (
                            <img
                                src={photo}
                                alt={`${player.name}'s photo`}
                                className="h-full w-full object-cover"
                            />
                        )}
                        {isLive && status === "unavailable" && (
                            <p
                                role="alert"
                                className="flex flex-col items-center gap-2 px-6 text-sm"
                            >
                                <FiCameraOff className="text-3xl" />
                                Can't use the camera. Allow access to it, or choose a
                                photo instead.
                            </p>
                        )}
                        {isLive && status !== "unavailable" && (
                            <video
                                ref={videoRef}
                                className={`h-full w-full object-cover ${
                                    mirrored ? "-scale-x-100" : ""
                                } ${status === "ready" ? "" : "opacity-0"}`}
                                onPlaying={() => setStatus("ready")}
                                autoPlay
                                playsInline
                                muted
                            />
                        )}
                    </div>
                    {isLive && canFlip && (
                        <button
                            className="pop-border pop-shadow-sm pop-press absolute bottom-1 right-1 h-12 w-12 rounded-full bg-surface flex items-center justify-center text-xl"
                            onClick={() =>
                                setFacingMode(
                                    facingMode === "user" ? "environment" : "user",
                                )
                            }
                            aria-label="Switch camera"
                        >
                            <FiRefreshCw />
                        </button>
                    )}
                </div>

                {fileError && (
                    <p
                        role="alert"
                        className="text-center text-sm font-semibold text-pop-red"
                    >
                        This image can't be read. Try another one.
                    </p>
                )}

                <div className="flex flex-col gap-3">
                    {isLive ? (
                        <>
                            <button
                                className={`${primaryButtonClass} bg-pop-purple text-white`}
                                onClick={handleCapture}
                                disabled={status !== "ready"}
                            >
                                <FiCamera />
                                <span>Take photo</span>
                            </button>
                            <button
                                className={secondaryButtonClass}
                                onClick={() => fileRef.current?.click()}
                            >
                                <FiImage />
                                <span>Choose a photo</span>
                            </button>
                        </>
                    ) : (
                        <>
                            {photo !== player.photo && (
                                <button
                                    className={`${primaryButtonClass} bg-pop-mint text-ink`}
                                    onClick={() => onSave(photo)}
                                >
                                    <FiCheck strokeWidth={3} />
                                    <span>Use photo</span>
                                </button>
                            )}
                            <button
                                className={secondaryButtonClass}
                                onClick={() => {
                                    setStatus("starting")
                                    setPhoto(undefined)
                                }}
                            >
                                <FiCamera />
                                <span>Retake</span>
                            </button>
                            {photo === player.photo && (
                                <button
                                    className={secondaryButtonClass}
                                    onClick={() => onSave()}
                                >
                                    <FiTrash2 />
                                    <span>Remove photo</span>
                                </button>
                            )}
                        </>
                    )}
                    <input
                        ref={fileRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleFile}
                        aria-label="Choose a photo"
                    />
                </div>
            </div>
        </div>,
        document.body,
    )
}
