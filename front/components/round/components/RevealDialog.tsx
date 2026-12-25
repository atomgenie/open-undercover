import { PropsWithChildren } from "react"
import { Avatar } from "components/ui/Avatar"

interface props {
    playerName: string
    label: string
    onClose: () => void
}

/** Full screen announcement about an ejected player, dismissed with a tap */
export const RevealDialog: React.FC<PropsWithChildren<props>> = ({
    playerName,
    label,
    onClose,
    children,
}) => (
    <div
        className="fixed inset-0 z-40 bg-ink/60 flex items-center justify-center p-6 animate-fade-in"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={label}
    >
        <div className="pop-card bg-surface text-fg w-full max-w-xs p-6 flex flex-col items-center gap-3 text-center animate-pop-in">
            <Avatar name={playerName} size="lg" dimmed />
            {children}
            <span className="text-sm text-muted font-semibold mt-2">
                Tap anywhere to continue
            </span>
        </div>
    </div>
)
