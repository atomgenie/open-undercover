import { FiMaximize2, FiRadio, FiWifiOff, FiX } from "react-icons/fi"
import { useSession } from "helpers/session"

interface props {
    onOpenRoom?: () => void
}

/** Compact multi-phone status banner shown on the setup screen (and notices) */
export const RoomBanner: React.FC<props> = ({ onOpenRoom }) => {
    const session = useSession()

    if (!session.isOnline && !session.statusNotice) {
        return null
    }

    return (
        <div className="flex flex-col gap-2">
            {session.isOnline && session.roomCode && (
                <div className="pop-card bg-surface px-3.5 py-2.5 flex items-center gap-3">
                    <div
                        className={`pop-border h-10 w-10 rounded-xl flex-shrink-0 flex items-center justify-center text-lg ${
                            session.activeProtocol === "qr"
                                ? "bg-pop-yellow text-ink"
                                : "bg-pop-mint text-ink"
                        }`}
                    >
                        {session.activeProtocol === "qr" ? <FiWifiOff /> : <FiRadio />}
                    </div>
                    <div className="flex-grow min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-extrabold tracking-wide">
                                Room {session.roomCode}
                            </span>
                            <span className="text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-surface-muted text-muted">
                                {session.activeProtocol === "qr"
                                    ? "Offline QR"
                                    : "Online"}
                            </span>
                        </div>
                        <div className="text-xs font-semibold text-muted truncate">
                            {session.mode === "host"
                                ? `${session.connectedPlayers.length} phone${session.connectedPlayers.length > 1 ? "s" : ""} connected`
                                : session.connectionStatus === "reconnecting"
                                  ? "Reconnecting to host…"
                                  : `Playing as ${session.myPlayerName ?? "…"}`}
                        </div>
                    </div>
                    {session.mode === "host" && onOpenRoom && (
                        <button
                            type="button"
                            onClick={onOpenRoom}
                            className="pop-border pop-shadow-sm pop-press h-10 px-3 rounded-xl bg-pop-purple text-white text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 flex-shrink-0"
                        >
                            <FiMaximize2 />
                            <span>
                                {session.activeProtocol === "qr" ? "Pair" : "Invite"}
                            </span>
                        </button>
                    )}
                </div>
            )}

            {session.statusNotice && (
                <div className="pop-border bg-pop-yellow text-ink rounded-2xl px-3.5 py-2 text-xs font-bold flex items-center gap-2">
                    <span className="flex-grow">{session.statusNotice}</span>
                    <button
                        type="button"
                        onClick={session.clearNotice}
                        aria-label="Dismiss notice"
                        className="h-6 w-6 flex items-center justify-center rounded-lg hover:bg-ink/10"
                    >
                        <FiX />
                    </button>
                </div>
            )}
        </div>
    )
}
