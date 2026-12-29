import { useEffect, useRef, useState } from "react"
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
} from "react-icons/fi"
import { ProtocolPreference, useSession } from "helpers/session"
import { SheetDialog } from "components/ui/SheetDialog"
import { SessionNotice } from "./SessionNotice"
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
    const [generating, setGenerating] = useState(false)
    const [scanningAnswer, setScanningAnswer] = useState(false)
    const [pairingStatus, setPairingStatus] = useState<string | null>(null)
    const [pairingError, setPairingError] = useState<string | null>(null)
    const offerRequestId = useRef(0)

    const generateOffer = async () => {
        const reqId = ++offerRequestId.current
        setGenerating(true)
        setPairingError(null)
        setPairingStatus(null)
        setScanningAnswer(false)
        if (pairingId) {
            session.cancelQrPairing(pairingId)
            setPairingId(null)
            setOfferCode(null)
        }
        try {
            const next = await session.createQrOffer()
            if (reqId !== offerRequestId.current) {
                session.cancelQrPairing(next.pairingId)
                return
            }
            setPairingId(next.pairingId)
            setOfferCode(next.offerCode)
        } catch (err) {
            if (reqId !== offerRequestId.current) return
            setPairingError(
                err instanceof Error ? err.message : "Could not generate QR invite.",
            )
        } finally {
            if (reqId === offerRequestId.current) {
                setGenerating(false)
            }
        }
    }

    useEffect(() => {
        if (!open || session.activeProtocol !== "qr") {
            offerRequestId.current++
            if (pairingId) {
                session.cancelQrPairing(pairingId)
                setPairingId(null)
                setOfferCode(null)
            }
            setGenerating(false)
            setScanningAnswer(false)
            setPairingError(null)
            setPairingStatus(null)
            return
        }

        if (!offerCode && !generating) {
            void generateOffer()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, session.activeProtocol])

    // Either the phone made it, or the notice says why it did not
    useEffect(() => {
        setPairingStatus(null)
    }, [session.connectedPlayers.length, session.statusNotice])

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
        session.clearNotice()
        try {
            await session.acceptQrAnswer(pairingId, raw.trim())
            setPairingStatus("Response accepted! The phone is connecting…")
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
        await session.switchHostProtocol(pref)
        setSwitching(false)
    }

    return (
        <SheetDialog
            title={`Room ${session.roomCode}`}
            subtitle={
                session.activeProtocol
                    ? `${session.activeProtocol === "qr" ? "Offline · QR WebRTC" : "Online · Trystero"} · ${session.connectedPlayers.length} connected`
                    : "Reopening…"
            }
            icon={<FiRadio />}
            onClose={onClose}
        >
            <SessionNotice />

            {!session.activeProtocol ? (
                <div className="pop-border bg-surface rounded-2xl w-full py-10 px-4 flex flex-col items-center gap-2">
                    <FiRefreshCw className="text-2xl animate-spin text-pop-purple" />
                    <span className="text-sm font-extrabold">Reopening the room…</span>
                </div>
            ) : session.activeProtocol === "trystero" ? (
                <div className="flex flex-col items-center gap-3 text-center">
                    <p className="text-sm font-semibold text-muted">
                        Friends scan this QR code or enter code{" "}
                        <strong className="text-fg tracking-wider">
                            {session.roomCode}
                        </strong>
                    </p>
                    <QrCode value={shareUrl} label={`Join room ${session.roomCode}`} />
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
                    ) : generating ? (
                        <div className="pop-border bg-surface rounded-2xl w-full py-10 px-4 flex flex-col items-center gap-2">
                            <FiRefreshCw className="text-2xl animate-spin text-pop-purple" />
                            <span className="text-sm font-extrabold">
                                Generating pairing QR…
                            </span>
                        </div>
                    ) : offerCode ? (
                        <>
                            <p className="text-sm font-semibold text-muted">
                                <strong>Step 1:</strong> Have the next player scan this
                                invite QR.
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
                        disabled={switching || !session.activeProtocol}
                    />
                )}
                {session.error && (
                    <div
                        role="alert"
                        className="pop-border bg-pop-red text-ink rounded-xl px-3 py-2 text-xs font-bold"
                    >
                        {session.error}
                    </div>
                )}
            </div>
        </SheetDialog>
    )
}
