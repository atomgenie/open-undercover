import { useStoreDispatch, useStoreState } from "helpers/redux"
import { useRoundDispatcher, useRoundState } from "helpers/redux/round"
import { useSession } from "helpers/session"
import { Language } from "helpers/words"
import { useEffect, useMemo, useState } from "react"
import { getRoleColor, getRoleLabel, VotePlayer } from "./VotePlayer"
import { MrWhiteGuess } from "./MrWhiteGuess"
import { RevealDialog } from "./RevealDialog"
import { PlayerStatusList } from "./PlayerStatusList"
import { EjectPicker } from "./EjectPicker"
import { usePlayerSecret } from "../usePlayerSecret"
import { formatNames } from "helpers/player"
import {
    canRevealVotes,
    getEjectable,
    getVoteTally,
    pickStarter,
    splitMissing,
} from "helpers/undercover"
import confetti from "canvas-confetti"
import { FiArrowRight, FiEye, FiRefreshCw, FiUsers, FiX } from "react-icons/fi"
import { BottomBar } from "components/ui/BottomBar"

export const Vote: React.FC = () => {
    const { players } = useStoreState()
    const storeDispatch = useStoreDispatch()
    const roundState = useRoundState()
    const roundDispatch = useRoundDispatcher()
    const session = useSession()

    // Single-phone selection state (unused in multi-phone mode)
    const [selected, setSelected] = useState<string | null>(null)
    // Per-device dismissal of synced ejection / Mr. White guess announcements. One that is
    // already there was announced before this page got reloaded
    const [dismissedRevealId, setDismissedRevealId] = useState(
        () => roundState.lastReveal?.id ?? 0,
    )
    // Host picker to settle a tie in multi-phone mode
    const [ejectPickerOpen, setEjectPickerOpen] = useState(false)
    // Quick word reminder modal for multi-phone players
    const [peekWordOpen, setPeekWordOpen] = useState(false)

    const isMultiPhone = session.isOnline
    const nbUndercoversAlive = roundState.undercoversAliveCount
    const mrWhiteWin = roundState.mrWhiteWin
    const isGuessing = roundState.mrWhiteGuessing !== null
    const isWin = !isGuessing && roundState.winner === "civilians"
    const isLoose =
        !isGuessing &&
        (roundState.winner === "undercovers" || roundState.winner === "mr_white")
    const isOver = isWin || isLoose

    const starterName =
        isOver || isGuessing ? undefined : (roundState.starterName ?? undefined)

    // Controller records who opened each discussion so fairness weights stay in sync
    useEffect(() => {
        if (!session.isController || !starterName) return
        storeDispatch({ type: "RECORD_STARTER", playerName: starterName })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [starterName, roundState.voteNuber, session.isController])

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

    const tally = useMemo(
        () => getVoteTally(roundState.votes, roundState.players),
        [roundState.votes, roundState.players],
    )

    const myPlayerName = session.myPlayerName
    const myRoundPlayer = myPlayerName
        ? roundState.players.find(p => p.name === myPlayerName)
        : undefined
    const mySecret = usePlayerSecret(isMultiPhone ? myPlayerName : null)
    const myVote = mySecret?.vote ?? null
    const { votesRevealed, voteCandidates } = roundState
    const canCastVote =
        isMultiPhone && !isOver && !isGuessing && !votesRevealed && !!myRoundPlayer?.alive
    const canBeVotedFor = (playerName: string) =>
        voteCandidates?.includes(playerName) ?? true

    const selectedPlayer = roundState.players.find(p => p.name === selected && p.alive)

    const ejectPlayer = (targetName: string) => {
        const target = roundState.players.find(p => p.name === targetName && p.alive)
        if (!target || isOver || !session.isController) {
            return
        }

        const remainingPlayers = roundState.players.map(p =>
            p.name === target.name ? { ...p, alive: false } : p,
        )
        const nextStarterName = pickStarter(remainingPlayers, players)?.name ?? null

        roundDispatch({ type: "INCR_VOTE_NB" })
        roundDispatch({
            type: "KILL_PLAYER",
            playerName: target.name,
            nextStarterName,
        })

        setSelected(null)
        setEjectPickerOpen(false)
    }

    const handleCardSelect = (targetName: string) => {
        if (isOver) return

        if (isMultiPhone) {
            if (!canCastVote || !myPlayerName || targetName === myPlayerName) return
            if (!canBeVotedFor(targetName)) return
            roundDispatch({
                type: "CAST_VOTE",
                voterName: myPlayerName,
                targetName: myVote === targetName ? null : targetName,
            })
            return
        }

        setSelected(targetName === selected ? null : targetName)
    }

    // Active announcement dialog driven by synced `lastReveal`
    const activeReveal =
        roundState.lastReveal && roundState.lastReveal.id > dismissedRevealId
            ? roundState.lastReveal
            : null
    const revealedPlayer =
        activeReveal?.type === "eject"
            ? roundState.players.find(p => p.name === activeReveal.playerName)
            : undefined

    // Word reminder for multi-phone mode
    const myGlobalPlayer = myPlayerName
        ? players.find(p => p.name === myPlayerName)
        : undefined
    const myLanguage: Language = myGlobalPlayer?.language ?? "fr"

    const outcome = mrWhiteWin
        ? { title: "Mr. White guessed it!", emoji: "👻", color: "bg-pop-yellow" }
        : isWin
          ? { title: "Civilians win!", emoji: "🎉", color: "bg-pop-mint" }
          : { title: "Undercovers win!", emoji: "😈", color: "bg-pop-pink" }

    const { waitingFor } = splitMissing(tally.missingVoters, session.connectedPlayers)
    const canReveal = !votesRevealed && canRevealVotes(tally, session.connectedPlayers)
    const ejectable = getEjectable(tally, roundState, session.connectedPlayers)
    const isTie = votesRevealed && tally.leaders.length > 1
    const tiedPlayers = isTie ? tally.leaders : votesRevealed ? null : voteCandidates
    const alivePlayers = roundState.players.filter(p => p.alive)

    const voteStatus = !myRoundPlayer
        ? "You will join in the next round"
        : !myRoundPlayer.alive
          ? "You were eliminated"
          : myVote
            ? `You voted for ${myVote}`
            : "Tap a player above to cast your vote"
    const hostName = session.hostPlayerName ?? "host"
    const waitingStatus =
        waitingFor.length > 0
            ? `waiting for ${formatNames(waitingFor)} to vote`
            : `waiting for ${hostName} to reveal the votes`
    const status = votesRevealed
        ? isTie
            ? `It's a tie · waiting for ${hostName}`
            : `Most votes: ${formatNames(tally.leaders)} · waiting for ${hostName} to eject`
        : canCastVote && !myVote
          ? voteStatus
          : `${voteStatus} · ${waitingStatus}`

    return (
        <div className="flex-grow flex flex-col overflow-hidden">
            <MrWhiteGuess />

            {/* When the guess ends the round, the outcome banner takes over */}
            {activeReveal?.type === "mr_white_guess" && !isOver && (
                <RevealDialog
                    playerName={activeReveal.playerName}
                    label={`${activeReveal.playerName} ${activeReveal.isCorrect ? "guessed the word" : "didn't guess the word"}, the game continues`}
                    onClose={() => setDismissedRevealId(activeReveal.id)}
                >
                    <span className="text-lg font-bold">
                        {activeReveal.playerName}{" "}
                        {activeReveal.isCorrect
                            ? "guessed the word!"
                            : "didn't guess the word!"}
                    </span>
                    <span
                        className={`${activeReveal.isCorrect ? "bg-pop-mint" : "bg-pop-red"} text-ink pop-border pop-shadow rounded-xl px-4 py-1 text-3xl font-extrabold uppercase tracking-tight animate-stamp`}
                        style={{ animationDelay: "0.25s" }}
                    >
                        {activeReveal.isCorrect ? "Correct" : "Wrong"}
                    </span>
                    <span className="font-bold mt-1">
                        {activeReveal.isCorrect
                            ? "But the game continues…"
                            : "The game continues…"}
                    </span>
                </RevealDialog>
            )}

            {activeReveal?.type === "eject" &&
                revealedPlayer &&
                !roundState.mrWhiteGuessing && (
                    <RevealDialog
                        playerName={revealedPlayer.name}
                        label={`${revealedPlayer.name} was ${getRoleLabel(revealedPlayer)}`}
                        onClose={() => setDismissedRevealId(activeReveal.id)}
                    >
                        <span className="text-lg font-bold">
                            {revealedPlayer.name} was…
                        </span>
                        <span
                            className={`${getRoleColor(revealedPlayer)} text-ink pop-border pop-shadow rounded-xl px-4 py-1 text-3xl font-extrabold uppercase tracking-tight animate-stamp`}
                            style={{ animationDelay: "0.25s" }}
                        >
                            {getRoleLabel(revealedPlayer)}
                        </span>
                    </RevealDialog>
                )}

            {peekWordOpen && mySecret && (
                <div
                    className="fixed inset-0 z-40 bg-ink/60 flex items-center justify-center p-6 animate-fade-in"
                    onClick={() => setPeekWordOpen(false)}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Your secret word"
                >
                    <div className="pop-card bg-pop-yellow text-ink w-full max-w-xs p-6 flex flex-col items-center gap-3 text-center animate-pop-in">
                        <span className="text-xs font-extrabold uppercase tracking-widest">
                            {mySecret.isMrWhite ? "Your role" : "Your secret word"}
                        </span>
                        <span className="bg-surface text-fg pop-border pop-shadow rounded-2xl px-5 py-2 text-3xl font-extrabold tracking-tight break-words max-w-full">
                            {mySecret.words?.[myLanguage] ?? "Mr. White"}
                        </span>
                        <span className="text-xs font-bold opacity-75 mt-1">
                            Tap anywhere to hide
                        </span>
                    </div>
                </div>
            )}

            {ejectPickerOpen && ejectable.length > 1 && !isOver && !isGuessing && (
                <EjectPicker
                    players={alivePlayers.filter(p => ejectable.includes(p.name))}
                    tally={tally}
                    onPick={ejectPlayer}
                    onClose={() => setEjectPickerOpen(false)}
                />
            )}

            <div className="flex-grow overflow-y-auto">
                <div className="mx-auto w-full max-w-xl px-4 pt-4 pb-6 flex flex-col gap-4">
                    <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="text-4xl font-extrabold tracking-tighter leading-none flex-grow">
                            Vote!
                        </h1>
                        {isMultiPhone && mySecret && !isOver && (
                            <button
                                type="button"
                                onClick={() => setPeekWordOpen(true)}
                                className="pop-border pop-shadow-sm pop-press bg-pop-yellow text-ink rounded-full px-3 py-1 text-xs font-extrabold flex items-center gap-1.5"
                            >
                                <FiEye />
                                <span>My word</span>
                            </button>
                        )}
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
                    ) : isMultiPhone && !isGuessing && tiedPlayers ? (
                        <div
                            key={isTie ? "tie" : "revote"}
                            className="pop-card bg-pop-yellow text-ink px-4 py-3 flex items-center gap-3 animate-slide-in-down"
                        >
                            <span className="text-2xl">⚖️</span>
                            <span className="font-bold">
                                {isTie
                                    ? "It's a tie between "
                                    : "It's a tie! Vote again between "}
                                <b className="font-extrabold">
                                    {formatNames(tiedPlayers)}
                                </b>
                            </span>
                        </div>
                    ) : (
                        !voteCandidates &&
                        starterName && (
                            <div
                                key={starterName + roundState.voteNuber}
                                className="pop-card bg-pop-pink text-ink px-4 py-3 flex items-center gap-3 animate-slide-in-down"
                            >
                                <span className="text-2xl">🎤</span>
                                <span className="font-bold">
                                    <b className="font-extrabold">{starterName}</b> starts
                                    describing their word
                                </span>
                            </div>
                        )
                    )}

                    {isMultiPhone && !isOver && (
                        <div className="pop-card bg-surface px-3.5 py-2.5 flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
                                    <FiUsers />
                                    <span>Votes cast</span>
                                </span>
                                <span
                                    className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border-2 border-ink tabular-nums ${
                                        waitingFor.length === 0
                                            ? "bg-pop-mint text-ink"
                                            : "bg-surface-muted text-fg"
                                    }`}
                                >
                                    {tally.votedPlayers.length} / {tally.aliveCount}
                                </span>
                            </div>
                            <PlayerStatusList
                                playerNames={alivePlayers.map(p => p.name)}
                                done={tally.votedPlayers}
                            />
                        </div>
                    )}

                    <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {roundState.players.map(player => (
                            <VotePlayer
                                key={player.name}
                                player={player}
                                selected={
                                    isMultiPhone
                                        ? myVote === player.name
                                        : player.name === selected
                                }
                                disabled={
                                    isOver ||
                                    (isMultiPhone &&
                                        !(canCastVote && canBeVotedFor(player.name)))
                                }
                                isSelf={isMultiPhone && player.name === myPlayerName}
                                voters={
                                    isMultiPhone && votesRevealed
                                        ? tally.byTarget[player.name]
                                        : []
                                }
                                onSelect={() => handleCardSelect(player.name)}
                            />
                        ))}
                    </ul>
                </div>
            </div>

            <BottomBar>
                {isOver ? (
                    session.isController ? (
                        <button
                            className="pop-border pop-shadow pop-press w-full h-14 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide animate-pop-in"
                            onClick={() => roundDispatch({ type: "NEXT_STEP" })}
                        >
                            <span>See results</span>
                            <FiArrowRight strokeWidth={3} />
                        </button>
                    ) : (
                        <div className="pop-border w-full h-14 rounded-2xl bg-surface text-muted flex items-center justify-center text-sm font-extrabold uppercase tracking-wide">
                            Waiting for {session.hostPlayerName ?? "host"} to show
                            results…
                        </div>
                    )
                ) : !isMultiPhone ? (
                    <button
                        className={`pop-border pop-shadow pop-press w-full h-14 rounded-2xl flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide ${
                            selectedPlayer ? "bg-pop-red text-ink" : "bg-surface text-fg"
                        }`}
                        disabled={!selectedPlayer}
                        onClick={() => selectedPlayer && ejectPlayer(selectedPlayer.name)}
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
                ) : session.mode === "host" && canReveal ? (
                    <button
                        type="button"
                        className="pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-2 text-base font-extrabold uppercase tracking-wide"
                        onClick={() => roundDispatch({ type: "REVEAL_VOTES" })}
                    >
                        <FiEye strokeWidth={3} className="flex-shrink-0" />
                        <span>Reveal the votes</span>
                    </button>
                ) : session.mode === "host" && isTie ? (
                    <div className="flex gap-3">
                        <button
                            type="button"
                            className="pop-border pop-shadow pop-press flex-1 h-14 px-3 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-2 text-base font-extrabold uppercase tracking-wide"
                            onClick={() => roundDispatch({ type: "START_REVOTE" })}
                        >
                            <FiRefreshCw strokeWidth={3} className="flex-shrink-0" />
                            <span>Vote again</span>
                        </button>
                        {/* Voting again did not help: the group can decide out loud */}
                        {voteCandidates && (
                            <button
                                type="button"
                                className="pop-border pop-shadow pop-press flex-1 h-14 px-3 rounded-2xl bg-pop-yellow text-ink flex items-center justify-center text-base font-extrabold uppercase tracking-wide"
                                onClick={() => setEjectPickerOpen(true)}
                            >
                                Pick
                            </button>
                        )}
                    </div>
                ) : session.mode === "host" && ejectable.length === 1 ? (
                    <button
                        type="button"
                        className="pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl bg-pop-red text-ink flex items-center justify-center gap-2 text-base font-extrabold uppercase tracking-wide"
                        onClick={() => ejectPlayer(ejectable[0])}
                    >
                        <FiX strokeWidth={3} className="flex-shrink-0" />
                        <span className="truncate">
                            Eject {ejectable[0]}
                            {votesRevealed && ` (${tally.topVotes})`}
                        </span>
                    </button>
                ) : session.mode === "host" && ejectable.length > 1 ? (
                    <button
                        type="button"
                        onClick={() => setEjectPickerOpen(true)}
                        className="pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl bg-pop-yellow text-ink flex items-center justify-center text-base font-extrabold uppercase tracking-wide"
                    >
                        Pick who to eject
                    </button>
                ) : (
                    <div className="pop-border w-full h-14 px-4 rounded-2xl bg-surface text-fg flex items-center justify-center text-sm font-extrabold text-center">
                        {status}
                    </div>
                )}
            </BottomBar>
        </div>
    )
}
