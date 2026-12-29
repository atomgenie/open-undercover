import { VoteTally } from "helpers/undercover"
import { PlayerRound } from "types/player"
import { Avatar } from "components/ui/Avatar"
import { SheetDialog } from "components/ui/SheetDialog"

interface props {
    /** Living players */
    players: PlayerRound[]
    tally: VoteTally
    onPick: (playerName: string) => void
    onClose: () => void
}

/** Lets the host settle a tie, or overrule the votes */
export const EjectPicker: React.FC<props> = ({ players, tally, onPick, onClose }) => {
    const getVotes = (player: PlayerRound) => tally.byTarget[player.name]?.length ?? 0
    const sorted = [...players].sort((a, b) => getVotes(b) - getVotes(a))

    return (
        <SheetDialog title="Who gets ejected?" onClose={onClose}>
            {tally.leaders.length > 1 && (
                <p className="text-xs font-bold text-muted">
                    It&apos;s a tie ({tally.topVotes} vote{tally.topVotes > 1 && "s"}{" "}
                    each). Tap who the group decides to eject.
                </p>
            )}
            <div className="flex flex-col gap-2">
                {sorted.map(player => {
                    const count = getVotes(player)
                    return (
                        <button
                            key={player.name}
                            type="button"
                            onClick={() => onPick(player.name)}
                            className={`pop-border pop-press rounded-2xl p-2.5 flex items-center gap-3 text-left ${
                                tally.leaders.includes(player.name)
                                    ? "bg-pop-yellow text-ink"
                                    : "bg-surface text-fg"
                            }`}
                        >
                            <Avatar name={player.name} size="sm" />
                            <span className="font-extrabold flex-grow truncate">
                                {player.name}
                            </span>
                            <span className="text-xs font-extrabold tabular-nums px-2 py-0.5 rounded-full bg-surface text-fg border border-ink">
                                {count} vote{count === 1 ? "" : "s"}
                            </span>
                        </button>
                    )
                })}
            </div>
        </SheetDialog>
    )
}
