import { FiCheck, FiClock, FiWifiOff } from "react-icons/fi"
import { useSession } from "helpers/session"

interface props {
    playerNames: string[]
    /** Players who did what everyone is waiting for */
    done: string[]
}

/** Who is ready, who we are waiting for, and whose phone is offline (multi-phone mode) */
export const PlayerStatusList: React.FC<props> = ({ playerNames, done }) => {
    const { connectedPlayers, myPlayerName } = useSession()

    return (
        <ul className="flex flex-wrap gap-1.5">
            {playerNames.map(name => {
                const isDone = done.includes(name)
                const isOffline = !connectedPlayers.includes(name)

                return (
                    <li
                        key={name}
                        className={`border-2 border-ink rounded-full px-2.5 py-0.5 text-xs font-extrabold flex items-center gap-1 transition-colors ${
                            isDone
                                ? "bg-pop-mint text-ink"
                                : name === myPlayerName
                                  ? "bg-pop-yellow text-ink"
                                  : "bg-surface text-muted border-dashed"
                        }`}
                    >
                        {isDone ? (
                            <FiCheck strokeWidth={3} />
                        ) : isOffline ? (
                            <FiWifiOff aria-label="Offline" />
                        ) : (
                            <FiClock />
                        )}
                        <span>{name}</span>
                    </li>
                )
            })}
        </ul>
    )
}
