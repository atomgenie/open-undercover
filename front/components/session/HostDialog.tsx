import { useEffect, useState } from "react"
import { FiChevronDown, FiChevronUp, FiRadio, FiSliders } from "react-icons/fi"
import { getLastUsedPlayerName, ProtocolPreference, useSession } from "helpers/session"
import { SheetDialog } from "components/ui/SheetDialog"
import { ProtocolSelector } from "./ProtocolSelector"

interface props {
    open: boolean
    onClose: () => void
}

/** Dialog to create a multi-phone room; the host phone is always a player */
export const HostDialog: React.FC<props> = ({ open, onClose }) => {
    const session = useSession()
    const [name, setName] = useState("")
    const [protocol, setProtocol] = useState<ProtocolPreference>(
        session.protocolPreference,
    )
    const [showAdvanced, setShowAdvanced] = useState(false)
    const [submitting, setSubmitting] = useState(false)

    useEffect(() => {
        if (!open) return
        setName(prev => prev || getLastUsedPlayerName())
        setProtocol(session.protocolPreference)
        session.clearError()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    if (!open) return null

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!name.trim() || submitting) return
        setSubmitting(true)
        const result = await session.hostRoom(name.trim(), { protocol })
        setSubmitting(false)
        if (result.ok) {
            onClose()
        }
    }

    return (
        <SheetDialog
            title="Host a room"
            icon={<FiRadio />}
            onClose={onClose}
            closeDisabled={submitting}
        >
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <p className="text-sm font-semibold text-muted">
                    Your phone controls the game and joins as a player. Friends scan your
                    QR code to get their secret word on their own phone.
                </p>

                <div className="flex flex-col gap-1.5">
                    <label
                        htmlFor="host-player-name"
                        className="text-xs font-extrabold uppercase tracking-wider text-muted"
                    >
                        Your player name
                    </label>
                    <input
                        id="host-player-name"
                        type="text"
                        autoComplete="off"
                        autoCapitalize="words"
                        enterKeyHint="go"
                        maxLength={24}
                        autoFocus
                        value={name}
                        onChange={e => setName(e.target.value)}
                        placeholder="e.g. Alex"
                        className="pop-border bg-surface text-fg rounded-2xl h-13 px-4 text-base font-bold outline-none placeholder:text-muted"
                    />
                </div>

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
                        <ProtocolSelector
                            value={protocol}
                            onChange={setProtocol}
                            disabled={submitting}
                        />
                    )}
                </div>

                {session.error && (
                    <div
                        role="alert"
                        className="pop-border bg-pop-red text-ink rounded-xl px-3 py-2 text-sm font-bold"
                    >
                        {session.error}
                    </div>
                )}

                <button
                    type="submit"
                    disabled={!name.trim() || submitting}
                    className="pop-border pop-shadow pop-press w-full h-14 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-2 text-lg font-extrabold uppercase tracking-wide"
                >
                    {submitting ? "Creating room…" : "Create room"}
                </button>
            </form>
        </SheetDialog>
    )
}
