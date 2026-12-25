import { useStoreDispatch, useStoreState } from "helpers/redux"
import { useRoundDispatcher, useRoundState } from "helpers/redux/round"
import { useEffect, useMemo, useState } from "react"
import { getRoleColor, getRoleLabel, VotePlayer } from "./VotePlayer"
import { MrWhiteGuess, MrWhiteGuessResult } from "./MrWhiteGuess"
import { RevealDialog } from "./RevealDialog"
import {
    getCivilsAlive,
    getUndercoverAlive,
    isCivilsWin,
    isUndercoversWin,
    pickStarter,
} from "helpers/undercover"
import confetti from "canvas-confetti"
import { FiArrowRight, FiX } from "react-icons/fi"
import { BottomBar } from "components/ui/BottomBar"

export const Vote: React.FC = () => {
    const { players } = useStoreState()
    const storeDispatch = useStoreDispatch()
    const roundState = useRoundState()
    const roundDispatch = useRoundDispatcher()

    const [selected, setSelected] = useState<string | null>(null)
    const [revealed, setRevealed] = useState<string | null>(null)
    const [guessResult, setGuessResult] = useState<MrWhiteGuessResult | null>(null)

    // A new player opens the discussion after each vote. Those who haven't started
    // lately are favored, and Mr. White is never picked
    const playerStart = useMemo(() => {
        return pickStarter(roundState.players, players)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [roundState.voteNuber, roundState.players.length])

    const nbUndercoversAlive = useMemo(() => {
        return getUndercoverAlive(roundState.players)
    }, [roundState.players])

    const nbCivilsAlive = useMemo(() => {
        return getCivilsAlive(roundState.players)
    }, [roundState.players])

    const mrWhiteWin = roundState.mrWhiteWin
    // Hold the verdict (and the confetti) until an ejected Mr. White has made a guess
    const isGuessing = roundState.mrWhiteGuessing !== null

    const isLoose = useMemo(() => {
        if (mrWhiteWin) return true
        return !isGuessing && isUndercoversWin(nbUndercoversAlive, nbCivilsAlive)
    }, [nbCivilsAlive, nbUndercoversAlive, mrWhiteWin, isGuessing])

    const isWin = useMemo(() => {
        return !mrWhiteWin && !isGuessing && isCivilsWin(nbUndercoversAlive)
    }, [nbUndercoversAlive, mrWhiteWin, isGuessing])

    const isOver = isWin || isLoose

    // Only count starters who really open a discussion, not picks made as the round ends
    const starterName = isOver || isGuessing ? undefined : playerStart?.name

    useEffect(() => {
        if (starterName) {
            storeDispatch({ type: "RECORD_STARTER", playerName: starterName })
        }
        // The same player can start twice in a row: voteNuber makes both count
    }, [starterName, roundState.voteNuber])

    useEffect(() => {
        if (isWin) {
            confetti({
                particleCount: 180,
                spread: 90,
                origin: { y: 0.55 },
                colors: ["#7c3aed", "#facc15", "#34d399", "#f472b6", "#ffffff"],
            })
        } else if (isLoose) {
            const fire = (angle: number, origin: { x: number }) =>
                confetti({
                    particleCount: 60,
                    angle,
                    spread: 55,
                    origin: { ...origin, y: 0.6 },
                    colors: ["#f43f5e", "#fb923c", "#facc15", "#141414"],
                })
            fire(60, { x: 0 })
            fire(120, { x: 1 })
        }
    }, [isWin, isLoose])

    const selectedPlayer = roundState.players.find(p => p.name === selected && p.alive)
    const revealedPlayer = roundState.players.find(p => p.name === revealed)

    const handleEject = () => {
        if (!selectedPlayer || isOver) {
            return
        }

        roundDispatch({
            type: "INCR_VOTE_NB",
        })

        roundDispatch({
            type: "KILL_PLAYER",
            playerName: selectedPlayer.name,
        })

        // Mr. White gets the guess dialog instead of the reveal
        if (!selectedPlayer.isMrWhite) {
            setRevealed(selectedPlayer.name)
        }
        setSelected(null)
    }

    const outcome = mrWhiteWin
        ? { title: "Mr. White guessed it!", emoji: "👻", color: "bg-pop-yellow" }
        : isWin
          ? { title: "Civilians win!", emoji: "🎉", color: "bg-pop-mint" }
          : { title: "Undercovers win!", emoji: "😈", color: "bg-pop-pink" }

    return (
        <div className="flex-grow flex flex-col overflow-hidden">
            <MrWhiteGuess onGuess={setGuessResult} />
            {/* When the guess ends the round, the outcome banner takes over */}
            {guessResult && !isOver && (
                <RevealDialog
                    playerName={guessResult.playerName}
                    label={`${guessResult.playerName} ${guessResult.isCorrect ? "guessed the word" : "didn't guess the word"}, the game continues`}
                    onClose={() => setGuessResult(null)}
                >
                    <span className="text-lg font-bold">
                        {guessResult.playerName}{" "}
                        {guessResult.isCorrect
                            ? "guessed the word!"
                            : "didn't guess the word!"}
                    </span>
                    <span
                        className={`${guessResult.isCorrect ? "bg-pop-mint" : "bg-pop-red"} text-ink pop-border pop-shadow rounded-xl px-4 py-1 text-3xl font-extrabold uppercase tracking-tight animate-stamp`}
                        style={{ animationDelay: "0.25s" }}
                    >
                        {guessResult.isCorrect ? "Correct" : "Wrong"}
                    </span>
                    <span className="font-bold mt-1">
                        {guessResult.isCorrect
                            ? "But the game continues…"
                            : "The game continues…"}
                    </span>
                </RevealDialog>
            )}
            {revealedPlayer && !roundState.mrWhiteGuessing && (
                <RevealDialog
                    playerName={revealedPlayer.name}
                    label={`${revealedPlayer.name} was ${getRoleLabel(revealedPlayer)}`}
                    onClose={() => setRevealed(null)}
                >
                    <span className="text-lg font-bold">{revealedPlayer.name} was…</span>
                    <span
                        className={`${getRoleColor(revealedPlayer)} text-ink pop-border pop-shadow rounded-xl px-4 py-1 text-3xl font-extrabold uppercase tracking-tight animate-stamp`}
                        style={{ animationDelay: "0.25s" }}
                    >
                        {getRoleLabel(revealedPlayer)}
                    </span>
                </RevealDialog>
            )}

            <div className="flex-grow overflow-y-auto">
                <div className="mx-auto w-full max-w-xl px-4 pt-4 pb-6 flex flex-col gap-4">
                    <div className="flex items-center gap-3">
                        <h1 className="text-4xl font-extrabold tracking-tighter leading-none flex-grow">
                            Vote!
                        </h1>
                        <span className="pop-border bg-surface rounded-full px-3 py-1 text-sm font-extrabold">
                            🕵️ {nbUndercoversAlive} still hiding
                        </span>
                    </div>

                    {isOver ? (
                        <div
                            key="outcome"
                            className={`pop-card ${outcome.color} text-ink px-4 py-3 flex items-center gap-3 animate-pop-in`}
                        >
                            <span className="text-3xl">{outcome.emoji}</span>
                            <span className="text-xl font-extrabold">
                                {outcome.title}
                            </span>
                        </div>
                    ) : (
                        playerStart && (
                            <div
                                key={playerStart.name + roundState.voteNuber}
                                className="pop-card bg-pop-pink text-ink px-4 py-3 flex items-center gap-3 animate-slide-in-down"
                            >
                                <span className="text-2xl">🎤</span>
                                <span className="font-bold">
                                    <b className="font-extrabold">{playerStart.name}</b>{" "}
                                    starts describing their word
                                </span>
                            </div>
                        )
                    )}

                    <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {roundState.players.map(player => (
                            <VotePlayer
                                key={player.name}
                                player={player}
                                selected={player.name === selected}
                                disabled={isOver}
                                onSelect={() =>
                                    setSelected(
                                        player.name === selected ? null : player.name,
                                    )
                                }
                            />
                        ))}
                    </ul>
                </div>
            </div>

            <BottomBar>
                {isOver ? (
                    <button
                        className="pop-border pop-shadow pop-press w-full h-14 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide animate-pop-in"
                        onClick={() => roundDispatch({ type: "NEXT_STEP" })}
                    >
                        <span>See results</span>
                        <FiArrowRight strokeWidth={3} />
                    </button>
                ) : (
                    <button
                        className={`pop-border pop-shadow pop-press w-full h-14 rounded-2xl flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide ${
                            selectedPlayer ? "bg-pop-red text-ink" : "bg-surface text-fg"
                        }`}
                        disabled={!selectedPlayer}
                        onClick={handleEject}
                    >
                        {selectedPlayer ? (
                            <>
                                <FiX strokeWidth={3} />
                                <span className="truncate">
                                    Eject {selectedPlayer.name}
                                </span>
                            </>
                        ) : (
                            <span>Tap a player to vote</span>
                        )}
                    </button>
                )}
            </BottomBar>
        </div>
    )
}
