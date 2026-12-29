import { PlayerRound } from "types/player"
import { Avatar } from "components/ui/Avatar"

interface props {
    player: PlayerRound
    selected: boolean
    disabled: boolean
    onSelect: () => void
    /** Players who voted for this player, once revealed (multi-phone mode) */
    voters?: string[]
    /** True when this card belongs to the local phone's own player */
    isSelf?: boolean
}

export const getRoleLabel = (player: PlayerRound) =>
    player.isMrWhite ? "Mr. White" : player.isUndercover ? "Undercover" : "Civilian"

export const getRoleColor = (player: PlayerRound) =>
    player.isMrWhite
        ? "bg-pop-yellow"
        : player.isUndercover
          ? "bg-pop-red"
          : "bg-pop-mint"

export const VotePlayer: React.FC<props> = ({
    player,
    selected,
    disabled,
    onSelect,
    voters = [],
    isSelf = false,
}) => {
    if (!player.alive) {
        return (
            <li className="pop-border rounded-[1.125rem] bg-surface-muted p-3 flex flex-col items-center gap-2 rotate-1 min-h-36 justify-center">
                <Avatar name={player.name} size="md" dimmed />
                <span className="font-extrabold text-muted line-through truncate max-w-full">
                    {player.name}
                </span>
                <span
                    className={`${getRoleColor(player)} text-ink border-2 border-ink rounded-md px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider animate-stamp`}
                >
                    {getRoleLabel(player)}
                </span>
            </li>
        )
    }

    return (
        <li>
            <button
                // Votes that were just revealed must stay easy to read
                className={`relative pop-card pop-press w-full p-3 flex flex-col items-center gap-2 min-h-36 justify-center transition-transform ${
                    voters.length > 0 ? "disabled:opacity-100" : ""
                } ${
                    selected
                        ? "bg-pop-yellow text-ink -translate-y-1 -rotate-1"
                        : "bg-surface text-fg"
                }`}
                onClick={onSelect}
                disabled={disabled || isSelf}
                aria-pressed={selected}
            >
                {voters.length > 0 && (
                    <span
                        className="absolute top-2 right-2 bg-pop-red text-ink border-2 border-ink rounded-full min-w-6 h-6 px-1.5 text-xs font-extrabold flex items-center justify-center tabular-nums"
                        aria-label={`${voters.length} vote${voters.length > 1 ? "s" : ""}`}
                    >
                        {voters.length}
                    </span>
                )}
                <Avatar name={player.name} size="md" />
                <span className="font-extrabold truncate max-w-full">{player.name}</span>
                {voters.length > 0 ? (
                    <div
                        className="flex flex-wrap items-center justify-center gap-1 max-w-full"
                        title={`Voted by ${voters.join(", ")}`}
                    >
                        {voters.map(voter => (
                            <span
                                key={voter}
                                className="inline-flex items-center gap-1 bg-surface text-fg border border-ink rounded-full pr-1.5 pl-0.5 py-0.5 text-[10px] font-bold max-w-full"
                            >
                                <Avatar
                                    name={voter}
                                    size="sm"
                                    className="!h-4 !w-4 !text-[9px] !border"
                                />
                                <span className="truncate max-w-14">{voter}</span>
                            </span>
                        ))}
                    </div>
                ) : (
                    <span className={`text-xs font-bold ${selected ? "" : "text-muted"}`}>
                        {isSelf
                            ? "You"
                            : selected
                              ? "Your vote"
                              : disabled
                                ? "Alive"
                                : "Tap to vote"}
                    </span>
                )}
            </button>
        </li>
    )
}
