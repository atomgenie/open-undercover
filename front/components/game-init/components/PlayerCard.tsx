import { useStoreDispatch } from "helpers/redux"
import { useSession } from "helpers/session"
import { FiX } from "react-icons/fi"
import { Player } from "types/player"
import { PlayerPhotoButton } from "components/player-photo/PlayerPhotoButton"
import { Avatar } from "components/ui/Avatar"

interface props {
    player: Player
}

/** Removable player chip shown on the setup screen */
export const PlayerCard: React.FC<props> = ({ player }) => {
    const dispatch = useStoreDispatch()
    const session = useSession()

    const isMe = session.isOnline && player.name === session.myPlayerName
    const isHostPlayer = session.isOnline && player.name === session.hostPlayerName
    const isConnected = session.isOnline && session.connectedPlayers.includes(player.name)
    const canEditPhoto = session.isController || isMe
    const canRemove = session.isController && !isHostPlayer

    return (
        <li className="pop-border pop-shadow-sm bg-surface rounded-full flex items-center gap-2 pl-1 pr-2 py-1 max-w-full animate-pop-in">
            {canEditPhoto ? (
                <PlayerPhotoButton player={player} />
            ) : (
                <Avatar name={player.name} size="sm" />
            )}
            <span className="font-bold truncate min-w-0">{player.name}</span>
            {session.isOnline && (
                <span
                    className={`h-2 w-2 rounded-full flex-shrink-0 ${
                        isConnected
                            ? "bg-pop-mint"
                            : "bg-surface-muted border border-ink/40"
                    }`}
                    title={isConnected ? "Connected phone" : "Phone disconnected"}
                />
            )}
            {isHostPlayer && (
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-pop-yellow text-ink flex-shrink-0">
                    Host
                </span>
            )}
            {isMe && !isHostPlayer && (
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-pop-mint text-ink flex-shrink-0">
                    You
                </span>
            )}
            {canRemove && (
                <button
                    className="h-8 w-8 -mr-1 flex-shrink-0 rounded-full flex items-center justify-center text-muted hover:text-fg hover:bg-surface-muted"
                    onClick={() =>
                        dispatch({
                            type: "DELETE_PLAYER",
                            playerName: player.name,
                        })
                    }
                    aria-label={`Remove ${player.name}`}
                >
                    <FiX />
                </button>
            )}
        </li>
    )
}
