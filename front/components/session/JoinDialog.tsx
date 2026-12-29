import { useEffect, useRef, useState } from "react"
import {
    FiCamera,
    FiCheck,
    FiChevronDown,
    FiChevronUp,
    FiCopy,
    FiLogIn,
    FiSliders,
    FiX,
} from "react-icons/fi"
import { getLastUsedPlayerName, normalizeRoomCode, useSession } from "helpers/session"
import { QrCode } from "./QrCode"
import { QrScanner } from "./QrScanner"

interface props {
    open: boolean
    initialRoomCode?: string
    onClose: () => void
}

type JoinProtocolMode = "auto" | "trystero" | "qr"

const extractRoomCodeFromQr = (raw: string): string | null => {
    try {
        const url = new URL(raw)
        const param = url.searchParams.get("room")
        if (param) return normalizeRoomCode(param)
    } catch {
        // Not a URL
    }
    const cleaned = normalizeRoomCode(raw)
    if (cleaned.length === 4 && !raw.startsWith("OU1:") && !raw.startsWith("OU2:")) {
        return cleaned
    }
    return null
}

/** Dialog to join a host's room via code/link (Trystero) or 2-way Offline QR */
export const JoinDialog: React.FC<props> = ({ open, initialRoomCode = "", onClose }) => {
    const session = useSession()

    const [name, setName] = useState("")
    const [roomCode, setRoomCode] = useState("")
    const [protocolMode, setProtocolMode] = useState<JoinProtocolMode>("auto")
    const [showAdvanced, setShowAdvanced] = useState(false)
    const [scanning, setScanning] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [localError, setLocalError] = useState<string | null>(null)
    const [qrAnswerCode, setQrAnswerCode] = useState<string | null>(null)
    const [copied, setCopied] = useState(false)
    const wasOpenRef = useRef(false)

    useEffect(() => {
        if (open && !wasOpenRef.current) {
            setName(prev => prev || getLastUsedPlayerName())
            if (initialRoomCode) {
                setRoomCode(normalizeRoomCode(initialRoomCode))
            }
            setLocalError(null)
            setScanning(false)
            setQrAnswerCode(null)
            session.clearError()
        } else if (open && initialRoomCode) {
            setRoomCode(prev => prev || normalizeRoomCode(initialRoomCode))
        }
        wasOpenRef.current = open
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, initialRoomCode])

    // Auto-close once the host confirms our join (especially after QR answer is scanned)
    useEffect(() => {
        if (open && session.mode === "client" && session.myPlayerName) {
            onClose()
        }
    }, [open, session.mode, session.myPlayerName, onClose])

    useEffect(() => {
        if (!open) return
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !submitting) handleCancel()
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    })

    if (!open) return null

    const handleCancel = () => {
        if (submitting || (qrAnswerCode && !session.myPlayerName)) {
            session.leaveRoom({ silent: true })
        }
        setSubmitting(false)
        setQrAnswerCode(null)
        setScanning(false)
        onClose()
    }

    const handleOnlineJoin = async (codeOverride?: string) => {
        const code = normalizeRoomCode(codeOverride ?? roomCode)
        if (!name.trim()) {
            setLocalError("Please enter your name first.")
            return
        }
        if (code.length < 4) {
            setLocalError("Enter the 4-letter room code.")
            return
        }
        setLocalError(null)
        setSubmitting(true)
        const ok = await session.joinOnlineRoom(code, name.trim())
        setSubmitting(false)
        if (ok) {
            onClose()
        } else if (
            protocolMode === "auto" &&
            typeof navigator !== "undefined" &&
            navigator.onLine === false
        ) {
            // Transparently fall back to Offline QR scan when offline
            setProtocolMode("qr")
            setScanning(true)
        }
    }

    const handleScanResult = async (raw: string) => {
        setScanning(false)
        setLocalError(null)

        if (raw.trim().startsWith("OU1:")) {
            if (!name.trim()) {
                setLocalError("Enter your name first, then scan the host's QR code.")
                return
            }
            setSubmitting(true)
            try {
                const { answerCode } = await session.acceptQrOffer(
                    raw.trim(),
                    name.trim(),
                )
                setQrAnswerCode(answerCode)
            } catch (err) {
                setLocalError(
                    err instanceof Error ? err.message : "Could not read host QR code.",
                )
            } finally {
                setSubmitting(false)
            }
            return
        }

        const parsedCode = extractRoomCodeFromQr(raw)
        if (parsedCode) {
            setRoomCode(parsedCode)
            if (name.trim()) {
                void handleOnlineJoin(parsedCode)
            }
            return
        }

        setLocalError("That QR code is not a valid Open Undercover room invite.")
    }

    const handleCopyAnswer = async () => {
        if (!qrAnswerCode) return
        try {
            await navigator.clipboard.writeText(qrAnswerCode)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1800)
        } catch {}
    }

    const isOfflineQrMode =
        protocolMode === "qr" ||
        (protocolMode === "auto" &&
            typeof navigator !== "undefined" &&
            navigator.onLine === false)

    const displayError = localError || session.error

    return (
        <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 animate-fade-in sm:p-4"
            onClick={() => !submitting && handleCancel()}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="join-dialog-title"
                className="w-full sm:max-w-md max-h-[90dvh] flex flex-col bg-paper text-fg border-ink border-t-[2.5px] sm:border-[2.5px] rounded-t-3xl sm:rounded-3xl sm:pop-shadow animate-slide-in-up sm:animate-pop-in"
                onClick={e => e.stopPropagation()}
            >
                <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
                    <div className="h-1.5 w-12 rounded-full bg-ink/30 dark:bg-fg/30" />
                </div>

                <div className="flex items-center gap-3 px-4 pt-3 pb-2">
                    <div className="pop-border bg-pop-mint text-ink h-9 w-9 rounded-xl flex items-center justify-center -rotate-6">
                        <FiLogIn />
                    </div>
                    <h2
                        id="join-dialog-title"
                        className="text-2xl font-extrabold tracking-tight flex-grow"
                    >
                        Join a room
                    </h2>
                    <button
                        type="button"
                        className="pop-border pop-shadow-sm pop-press h-10 w-10 flex items-center justify-center rounded-xl bg-surface text-xl"
                        onClick={handleCancel}
                        aria-label="Close"
                    >
                        <FiX />
                    </button>
                </div>

                <div className="flex-grow overflow-y-auto px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-4">
                    {qrAnswerCode ? (
                        <div className="flex flex-col items-center gap-4 text-center">
                            <p className="text-sm font-bold">
                                Show this QR code to the host so they can finish pairing
                                your phone.
                            </p>
                            <QrCode
                                value={qrAnswerCode}
                                label="Player response QR code"
                            />
                            <div className="text-xs font-bold text-muted animate-pulse">
                                Waiting for host to scan…
                            </div>
                            <button
                                type="button"
                                onClick={handleCopyAnswer}
                                className="pop-border pop-press h-10 px-4 rounded-xl bg-surface text-sm font-bold flex items-center gap-2"
                            >
                                {copied ? <FiCheck /> : <FiCopy />}
                                <span>{copied ? "Copied!" : "Copy response code"}</span>
                            </button>
                        </div>
                    ) : (
                        <>
                            <div className="flex flex-col gap-1.5">
                                <label
                                    htmlFor="join-player-name"
                                    className="text-xs font-extrabold uppercase tracking-wider text-muted"
                                >
                                    Your player name
                                </label>
                                <input
                                    id="join-player-name"
                                    type="text"
                                    autoComplete="off"
                                    autoCapitalize="words"
                                    maxLength={24}
                                    autoFocus
                                    value={name}
                                    onChange={e => setName(e.target.value)}
                                    placeholder="e.g. Sam"
                                    className="pop-border bg-surface text-fg rounded-2xl h-13 px-4 text-base font-bold outline-none placeholder:text-muted"
                                />
                            </div>

                            {scanning ? (
                                <div className="flex flex-col gap-2">
                                    <QrScanner
                                        hint="Point your camera at the host's QR code"
                                        pastePlaceholder="Or paste room code / OU1:… offer"
                                        onScan={handleScanResult}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setScanning(false)}
                                        className="text-xs font-bold text-muted underline self-center py-1"
                                    >
                                        Cancel scan
                                    </button>
                                </div>
                            ) : isOfflineQrMode ? (
                                <div className="flex flex-col gap-3">
                                    <p className="text-sm font-semibold text-muted">
                                        Offline QR mode: scan the host&apos;s pairing QR
                                        code (no internet needed).
                                    </p>
                                    <button
                                        type="button"
                                        disabled={!name.trim() || submitting}
                                        onClick={() => setScanning(true)}
                                        className="pop-border pop-shadow pop-press w-full h-14 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-2 text-lg font-extrabold uppercase tracking-wide"
                                    >
                                        <FiCamera />
                                        <span>Scan host QR</span>
                                    </button>
                                </div>
                            ) : (
                                <form
                                    onSubmit={e => {
                                        e.preventDefault()
                                        void handleOnlineJoin()
                                    }}
                                    className="flex flex-col gap-3"
                                >
                                    <div className="flex flex-col gap-1.5">
                                        <label
                                            htmlFor="join-room-code"
                                            className="text-xs font-extrabold uppercase tracking-wider text-muted"
                                        >
                                            Room code
                                        </label>
                                        <div className="flex gap-2">
                                            <input
                                                id="join-room-code"
                                                type="text"
                                                autoComplete="off"
                                                autoCapitalize="characters"
                                                maxLength={6}
                                                value={roomCode}
                                                onChange={e =>
                                                    setRoomCode(
                                                        normalizeRoomCode(e.target.value),
                                                    )
                                                }
                                                placeholder="K7P9"
                                                className="pop-border bg-surface text-fg rounded-2xl h-13 px-4 flex-grow min-w-0 text-xl font-extrabold tracking-widest uppercase outline-none placeholder:text-muted"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setScanning(true)}
                                                className="pop-border pop-shadow-sm pop-press h-13 px-4 rounded-2xl bg-pop-yellow text-ink font-extrabold flex items-center gap-2 flex-shrink-0"
                                                aria-label="Scan QR code"
                                            >
                                                <FiCamera className="text-lg" />
                                                <span className="text-sm">Scan</span>
                                            </button>
                                        </div>
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={
                                            !name.trim() ||
                                            roomCode.length < 4 ||
                                            submitting
                                        }
                                        className="pop-border pop-shadow pop-press w-full h-14 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-2 text-lg font-extrabold uppercase tracking-wide"
                                    >
                                        {submitting ? "Connecting…" : "Join room"}
                                    </button>
                                </form>
                            )}

                            <div className="flex flex-col gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowAdvanced(prev => !prev)}
                                    className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted hover:text-fg self-start"
                                >
                                    <FiSliders />
                                    <span>Advanced · Protocol</span>
                                    {showAdvanced ? <FiChevronUp /> : <FiChevronDown />}
                                </button>
                                {showAdvanced && (
                                    <div className="grid grid-cols-3 gap-2">
                                        {(
                                            [
                                                { id: "auto", label: "Auto" },
                                                { id: "trystero", label: "Trystero" },
                                                { id: "qr", label: "Offline QR" },
                                            ] as {
                                                id: JoinProtocolMode
                                                label: string
                                            }[]
                                        ).map(opt => (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => {
                                                    setProtocolMode(opt.id)
                                                    setScanning(false)
                                                }}
                                                className={`pop-border rounded-xl py-2 px-2 text-xs font-extrabold ${
                                                    protocolMode === opt.id
                                                        ? "bg-pop-yellow text-ink"
                                                        : "bg-surface text-fg"
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {displayError && (
                        <div
                            role="alert"
                            className="pop-border bg-pop-red text-ink rounded-xl px-3 py-2 text-sm font-bold flex flex-col gap-2"
                        >
                            <span>{displayError}</span>
                            {!isOfflineQrMode && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setLocalError(null)
                                        session.clearError()
                                        setProtocolMode("qr")
                                        setScanning(true)
                                    }}
                                    className="pop-border pop-press self-start bg-surface text-fg rounded-lg px-2.5 py-1 text-xs font-extrabold"
                                >
                                    Try Offline QR instead
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
