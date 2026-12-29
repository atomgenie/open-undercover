import { useEffect, useState } from "react"
import {
    FiCamera,
    FiCheck,
    FiChevronDown,
    FiChevronUp,
    FiCopy,
    FiRadio,
    FiRefreshCw,
    FiShare2,
    FiSliders,
    FiX,
} from "react-icons/fi"
import { ProtocolPreference, useSession } from "helpers/session"
import { QrCode } from "./QrCode"
import { QrScanner } from "./QrScanner"
import { ProtocolSelector } from "./ProtocolSelector"

interface props {
    open: boolean
    onClose: () => void
}

/** Host's room invite / QR pairing dialog (re-openable anytime during the game) */
export const RoomDialog: React.FC<props> = ({ open, onClose }) => {
    const session = useSession()
    const [copied, setCopied] = useState(false)
    const [showAdvanced, setShowAdvanced] = useState(false)
    const [switching, setSwitching] = useState(false)

    // Offline QR pairing state
    const [pairingId, setPairingId] = useState<string | null>(null)
    const [offerCode, setOfferCode] = useState<string | null>(null)
    const [scanningAnswer, setScanningAnswer] = useState(false)
    const [pairingStatus, setPairingStatus] = useState<string | null>(null)
    const [pairingError, setPairingError] = useState<string | null>(null)

    const generateOffer = async () => {
        setPairingError(null)
        setPairingStatus(null)
        setScanningAnswer(false)
        if (pairingId) {
            session.cancelQrPairing(pairingId)
        }
        try {
            const next = await session.createQrOffer()
            setPairingId(next.pairingId)
            setOfferCode(next.offerCode)
        } catch (err) {
            setPairingError(
                err instanceof Error ? err.message : "Could not generate QR invite.",
            )
        }
    }

    useEffect(() => {
        if (!open) {
            if (pairingId) {
                session.cancelQrPairing(pairingId)
                setPairingId(null)
                setOfferCode(null)
            }
            setScanningAnswer(false)
            setPairingError(null)
            setPairingStatus(null)
            return
        }

        if (session.activeProtocol === "qr" && !offerCode) {
            void generateOffer()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, session.activeProtocol])

    useEffect(() => {
        if (!open) return
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose()
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [open, onClose])

    if (!open || !session.roomCode) return null

    const shareUrl =
        typeof window !== "undefined"
            ? `${window.location.origin}/?room=${session.roomCode}`
            : `/?room=${session.roomCode}`

    const handleCopy = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1800)
        } catch {}
    }

    const handleShare = async () => {
        if (typeof navigator !== "undefined" && navigator.share) {
            try {
                await navigator.share({
                    title: "Join my Undercover game",
                    text: `Join room ${session.roomCode}`,
                    url: shareUrl,
                })
                return
            } catch {}
        }
        await handleCopy(shareUrl)
    }

    const handleAnswerScanned = async (raw: string) => {
        if (!pairingId) return
        setScanningAnswer(false)
        setPairingError(null)
        try {
            await session.acceptQrAnswer(pairingId, raw.trim())
            setPairingStatus("Phone paired! Generate another QR to add the next player.")
            setPairingId(null)
            setOfferCode(null)
        } catch (err) {
            setPairingError(
                err instanceof Error ? err.message : "Invalid response QR code.",
            )
        }
    }

    const handleProtocolSwitch = async (pref: ProtocolPreference) => {
        setSwitching(true)
        setPairingId(null)
        setOfferCode(null)
        setScanningAnswer(false)
        setPairingStatus(null)
        setPairingError(null)
        await session.switchHostProtocol(pref)
        setSwitching(false)
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 animate-fade-in sm:p-4"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="room-dialog-title"
                className="w-full sm:max-w-md max-h-[90dvh] flex flex-col bg-paper text-fg border-ink border-t-[2.5px] sm:border-[2.5px] rounded-t-3xl sm:rounded-3xl sm:pop-shadow animate-slide-in-up sm:animate-pop-in"
                onClick={e => e.stopPropagation()}
            >
                <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
                    <div className="h-1.5 w-12 rounded-full bg-ink/30 dark:bg-fg/30" />
                </div>

                <div className="flex items-center gap-3 px-4 pt-3 pb-2">
                    <div className="pop-border bg-pop-purple text-white h-9 w-9 rounded-xl flex items-center justify-center -rotate-6">
                        <FiRadio />
                    </div>
                    <div className="flex-grow min-w-0">
                        <h2
                            id="room-dialog-title"
                            className="text-2xl font-extrabold tracking-tight leading-none"
                        >
                            Room {session.roomCode}
                        </h2>
                        <span className="text-xs font-bold text-muted">
                            {session.activeProtocol === "qr"
                                ? "Offline · QR WebRTC"
                                : "Online · Trystero"}{" "}
                            · {session.connectedPlayers.length} connected
                        </span>
                    </div>
                    <button
                        type="button"
                        className="pop-border pop-shadow-sm pop-press h-10 w-10 flex items-center justify-center rounded-xl bg-surface text-xl"
                        onClick={onClose}
                        aria-label="Close"
                    >
                        <FiX />
                    </button>
                </div>

                <div className="flex-grow overflow-y-auto px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-4">
                    {session.activeProtocol === "trystero" ? (
                        <div className="flex flex-col items-center gap-3 text-center">
                            <p className="text-sm font-semibold text-muted">
                                Friends scan this QR code or enter code{" "}
                                <strong className="text-fg tracking-wider">
                                    {session.roomCode}
                                </strong>
                            </p>
                            <QrCode
                                value={shareUrl}
                                label={`Join room ${session.roomCode}`}
                            />
                            <div className="flex gap-2 w-full">
                                <button
                                    type="button"
                                    onClick={() => handleCopy(shareUrl)}
                                    className="pop-border pop-shadow-sm pop-press flex-1 h-11 rounded-xl bg-surface font-bold text-sm flex items-center justify-center gap-2"
                                >
                                    {copied ? <FiCheck /> : <FiCopy />}
                                    <span>{copied ? "Copied!" : "Copy link"}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleShare}
                                    className="pop-border pop-shadow-sm pop-press flex-1 h-11 rounded-xl bg-pop-yellow text-ink font-extrabold text-sm flex items-center justify-center gap-2"
                                >
                                    <FiShare2 />
                                    <span>Share</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center gap-3 text-center">
                            {scanningAnswer ? (
                                <>
                                    <QrScanner
                                        hint="Scan the player's response QR code"
                                        pastePlaceholder="Or paste OU2:… response code"
                                        onScan={handleAnswerScanned}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setScanningAnswer(false)}
                                        className="text-xs font-bold text-muted underline"
                                    >
                                        Back to invite QR
                                    </button>
                                </>
                            ) : offerCode ? (
                                <>
                                    <p className="text-sm font-semibold text-muted">
                                        <strong>Step 1:</strong> Have the next player scan
                                        this invite QR.
                                    </p>
                                    <QrCode value={offerCode} label="Offline invite QR" />
                                    <div className="flex gap-2 w-full">
                                        <button
                                            type="button"
                                            onClick={() => handleCopy(offerCode)}
                                            className="pop-border pop-press h-11 px-3 rounded-xl bg-surface font-bold text-xs flex items-center gap-1.5"
                                        >
                                            {copied ? <FiCheck /> : <FiCopy />}
                                            <span>{copied ? "Copied" : "Copy"}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setScanningAnswer(true)}
                                            className="pop-border pop-shadow pop-press flex-grow h-11 rounded-xl bg-pop-purple text-white font-extrabold text-sm flex items-center justify-center gap-2"
                                        >
                                            <FiCamera />
                                            <span>Step 2: Scan response QR</span>
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <button
                                    type="button"
                                    onClick={generateOffer}
                                    className="pop-border pop-shadow pop-press w-full h-12 rounded-2xl bg-pop-purple text-white font-extrabold flex items-center justify-center gap-2"
                                >
                                    <FiRefreshCw />
                                    <span>Pair next phone</span>
                                </button>
                            )}

                            {pairingStatus && (
                                <div className="pop-border bg-pop-mint text-ink rounded-xl px-3 py-2 text-xs font-extrabold w-full">
                                    {pairingStatus}
                                </div>
                            )}
                            {pairingError && (
                                <div
                                    role="alert"
                                    className="pop-border bg-pop-red text-ink rounded-xl px-3 py-2 text-xs font-bold w-full"
                                >
                                    {pairingError}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="border-t-2 border-ink/15 dark:border-fg/15 pt-3 flex flex-col gap-2">
                        <button
                            type="button"
                            onClick={() => setShowAdvanced(prev => !prev)}
                            className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted hover:text-fg self-start"
                        >
                            <FiSliders />
                            <span>Advanced · Switch protocol</span>
                            {showAdvanced ? <FiChevronUp /> : <FiChevronDown />}
                        </button>
                        {showAdvanced && (
                            <ProtocolSelector
                                value={session.protocolPreference}
                                onChange={handleProtocolSwitch}
                                disabled={switching}
                            />
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}
