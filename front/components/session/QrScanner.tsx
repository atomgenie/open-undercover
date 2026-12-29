import { useEffect, useRef, useState } from "react"
import jsQR from "jsqr"
import { FiCameraOff, FiCheck } from "react-icons/fi"

interface props {
    hint: string
    pastePlaceholder?: string
    onScan: (value: string) => void
}

/** Live rear-camera QR scanner with a manual paste fallback for devices without camera access */
export const QrScanner: React.FC<props> = ({
    hint,
    pastePlaceholder = "Or paste code here…",
    onScan,
}) => {
    const videoRef = useRef<HTMLVideoElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const onScanRef = useRef(onScan)
    onScanRef.current = onScan

    const [cameraError, setCameraError] = useState<string | null>(null)
    const [manualCode, setManualCode] = useState("")

    useEffect(() => {
        let stopped = false
        let stream: MediaStream | null = null
        let intervalId: number | null = null

        const start = async () => {
            if (!navigator.mediaDevices?.getUserMedia) {
                setCameraError("Camera not available on this device.")
                return
            }

            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: "environment" } },
                    audio: false,
                })
                if (stopped) {
                    stream.getTracks().forEach(t => t.stop())
                    return
                }
                const video = videoRef.current
                if (!video) return
                video.srcObject = stream
                await video.play()

                intervalId = window.setInterval(() => {
                    const v = videoRef.current
                    const canvas = canvasRef.current
                    if (!v || !canvas || v.readyState < 2 || v.videoWidth === 0) return

                    const width = Math.min(v.videoWidth, 640)
                    const height = Math.round((v.videoHeight / v.videoWidth) * width)
                    canvas.width = width
                    canvas.height = height
                    const ctx = canvas.getContext("2d", { willReadFrequently: true })
                    if (!ctx) return
                    ctx.drawImage(v, 0, 0, width, height)
                    const imageData = ctx.getImageData(0, 0, width, height)
                    const code = jsQR(imageData.data, width, height, {
                        inversionAttempts: "dontInvert",
                    })
                    if (code?.data) {
                        stopped = true
                        if (intervalId !== null) window.clearInterval(intervalId)
                        stream?.getTracks().forEach(t => t.stop())
                        onScanRef.current(code.data)
                    }
                }, 160)
            } catch {
                setCameraError("Camera permission denied. Paste the code below instead.")
            }
        }

        void start()

        return () => {
            stopped = true
            if (intervalId !== null) window.clearInterval(intervalId)
            stream?.getTracks().forEach(t => t.stop())
        }
    }, [])

    const handleManualSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        const trimmed = manualCode.trim()
        if (!trimmed) return
        onScan(trimmed)
    }

    return (
        <div className="flex flex-col gap-3 w-full">
            <p className="text-xs font-bold text-muted text-center">{hint}</p>

            {cameraError ? (
                <div className="pop-border bg-surface-muted rounded-2xl p-4 flex flex-col items-center gap-2 text-center">
                    <FiCameraOff className="text-2xl text-muted" />
                    <span className="text-sm font-semibold text-muted">
                        {cameraError}
                    </span>
                </div>
            ) : (
                <div className="relative pop-border rounded-2xl overflow-hidden bg-ink aspect-square max-h-64 w-full mx-auto">
                    <video
                        ref={videoRef}
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                    />
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-6 border-2 border-pop-yellow rounded-xl"
                    />
                    <canvas ref={canvasRef} className="hidden" />
                </div>
            )}

            <form
                onSubmit={handleManualSubmit}
                className="pop-border bg-surface rounded-2xl flex items-center gap-2 p-1.5 pl-3"
            >
                <input
                    type="text"
                    value={manualCode}
                    onChange={e => setManualCode(e.target.value)}
                    placeholder={pastePlaceholder}
                    className="flex-grow min-w-0 bg-transparent text-sm font-semibold outline-none placeholder:text-muted"
                    aria-label="Paste QR code text"
                />
                <button
                    type="submit"
                    disabled={!manualCode.trim()}
                    className="pop-border pop-press h-9 w-9 flex-shrink-0 rounded-xl bg-pop-mint text-ink flex items-center justify-center"
                    aria-label="Use pasted code"
                >
                    <FiCheck strokeWidth={3} />
                </button>
            </form>
        </div>
    )
}
