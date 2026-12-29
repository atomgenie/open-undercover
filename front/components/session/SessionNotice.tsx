import { FiX } from "react-icons/fi"
import { useSession } from "helpers/session"

/** Dismissable message about the room, shown on every screen */
export const SessionNotice: React.FC = () => {
    const { statusNotice, clearNotice } = useSession()

    if (!statusNotice) {
        return null
    }

    return (
        <div
            role="status"
            className="pop-border bg-pop-yellow text-ink rounded-2xl px-3.5 py-2 text-xs font-bold flex items-center gap-2"
        >
            <span className="flex-grow">{statusNotice}</span>
            <button
                type="button"
                onClick={clearNotice}
                aria-label="Dismiss notice"
                className="h-7 w-7 flex-shrink-0 flex items-center justify-center rounded-lg hover:bg-ink/10"
            >
                <FiX />
            </button>
        </div>
    )
}
