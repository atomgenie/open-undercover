import { useStoreDispatch, useStoreState } from "helpers/redux"
import { useRoundDispatcher, useRoundState } from "helpers/redux/round"
import { useSession } from "helpers/session"
import { Language, WORDS } from "helpers/words"
import { useMemo, useRef, useState } from "react"
import { FiArrowRight, FiCheck, FiClock, FiEye } from "react-icons/fi"
import { BottomBar } from "components/ui/BottomBar"
import { PlayerRound } from "types/player"
import { CardStep, WordCard } from "./WordCard"

/** Taps this close to the last card change are double taps. Matches the flip duration */
const DOUBLE_TAP_MS = 600

export const Distribution: React.FC = () => {
    const { players } = useStoreState()
    const roundState = useRoundState()
    const roundDispatch = useRoundDispatcher()
    const storeDispatch = useStoreDispatch()
    const session = useSession()

    const [playerIndex, setPlayerIndex] = useState(0)
    const [hostViewingLocalPlayer, setHostViewingLocalPlayer] = useState<string | null>(
        null,
    )
    const [cardStep, setCardStep] = useState<CardStep>("cover")
    const lastChange = useRef(0)

    const isMultiPhone = session.isOnline

    // Which player's card is shown right now
    const activePlayerName = isMultiPhone
        ? (hostViewingLocalPlayer ?? session.myPlayerName ?? undefined)
        : roundState.players[playerIndex]?.name

    const currentPlayer: PlayerRound | undefined = useMemo(
        () => roundState.players.find(p => p.name === activePlayerName),
        [roundState.players, activePlayerName],
    )
    const nextPlayer: PlayerRound | undefined = !isMultiPhone
        ? roundState.players[playerIndex + 1]
        : undefined

    const currentPlayerGlobal = useMemo(() => {
        if (!activePlayerName) return undefined
        return players.find(p => p.name === activePlayerName)
    }, [activePlayerName, players])

    const currentLanguage: Language = currentPlayerGlobal?.language ?? "fr"

    const isMrWhite = useMemo(() => {
        if (session.mode === "client") {
            return session.mySecret?.isMrWhite ?? false
        }
        return currentPlayer?.isMrWhite ?? false
    }, [session.mode, session.mySecret, currentPlayer])

    const secretWord = useMemo(() => {
        if (isMrWhite) return ""
        if (session.mode === "client") {
            return session.mySecret?.words?.[currentLanguage] ?? ""
        }
        if (!currentPlayer) return ""
        const pair = WORDS[roundState.wordPairIndex]
        if (!pair) return ""
        const idx = currentPlayer.isUndercover
            ? 1 - roundState.validWordIndex
            : roundState.validWordIndex
        return pair[currentLanguage][idx]
    }, [
        isMrWhite,
        session.mode,
        session.mySecret,
        currentPlayer,
        currentLanguage,
        roundState.wordPairIndex,
        roundState.validWordIndex,
    ])

    const handleLanguageChange = (lang: Language) => {
        if (!activePlayerName) return
        storeDispatch({
            type: "SET_PLAYER_LANGUAGE",
            playerName: activePlayerName,
            language: lang,
        })
    }

    const showStep = (step: CardStep) => {
        lastChange.current = performance.now()
        setCardStep(step)
    }

    const isDoubleTap = () => performance.now() - lastChange.current < DOUBLE_TAP_MS

    const handleReveal = () => {
        // A double tap on "next" must not reveal the next player's word
        if (!isDoubleTap()) {
            showStep("word")
        }
    }

    // Never delayed: hiding the word is always safe
    const handleHide = () => {
        if (cardStep === "word") {
            showStep("seen")
            if (isMultiPhone && activePlayerName) {
                roundDispatch({ type: "MARK_WORD_SEEN", playerName: activePlayerName })
            }
        }
    }

    const handleLocalNext = () => {
        // A double tap on "show" or "hide" must not skip the player's word
        if (isDoubleTap()) {
            return
        }

        if (!nextPlayer) {
            roundDispatch({ type: "NEXT_STEP" })
            return
        }

        setPlayerIndex(playerIndex + 1)
        showStep("cover")
    }

    const handleSelectLocalPlayerOnHost = (playerName: string) => {
        if (session.mode !== "host") return
        setHostViewingLocalPlayer(playerName === session.myPlayerName ? null : playerName)
        showStep("cover")
    }

    const waitingForSecret =
        session.mode === "client" &&
        (!session.mySecret || session.mySecret.playerName !== session.myPlayerName)

    if (!currentPlayer || waitingForSecret) {
        return (
            <div className="flex-grow flex items-center justify-center text-muted font-bold">
                Shuffling roles…
            </div>
        )
    }

    const seenCount = roundState.wordSeenBy.length
    const totalCount = roundState.players.length
    const allSeen = totalCount > 0 && seenCount >= totalCount
    const myWordSeen =
        !!session.myPlayerName && roundState.wordSeenBy.includes(session.myPlayerName)

    return (
        <div className="flex-grow flex flex-col overflow-hidden">
            <div className="flex-grow overflow-y-auto flex flex-col">
                <div className="mx-auto w-full max-w-xl px-4 pt-4 pb-2 flex-grow flex flex-col gap-4">
                    {isMultiPhone ? (
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold uppercase tracking-wider text-muted">
                                    Players ready
                                </span>
                                <span className="bg-ink text-paper dark:bg-fg dark:text-ink rounded-full px-3 py-0.5 text-xs font-extrabold tabular-nums">
                                    {seenCount} / {totalCount}
                                </span>
                            </div>
                            <ul className="flex flex-wrap gap-1.5">
                                {roundState.players.map(player => {
                                    const seen = roundState.wordSeenBy.includes(
                                        player.name,
                                    )
                                    const isConnected = session.connectedPlayers.includes(
                                        player.name,
                                    )
                                    const isViewing = player.name === activePlayerName
                                    const canSwitchOnHost =
                                        session.mode === "host" &&
                                        (!isConnected ||
                                            player.name === session.myPlayerName)

                                    const chipClass = `border-2 border-ink rounded-full px-2.5 py-1 text-xs font-extrabold flex items-center gap-1.5 transition-colors ${
                                        seen
                                            ? "bg-pop-mint text-ink"
                                            : isViewing
                                              ? "bg-pop-yellow text-ink"
                                              : "bg-surface text-muted border-dashed"
                                    }`

                                    return (
                                        <li key={player.name}>
                                            {canSwitchOnHost ? (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleSelectLocalPlayerOnHost(
                                                            player.name,
                                                        )
                                                    }
                                                    className={`${chipClass} pop-press`}
                                                    title={
                                                        player.name ===
                                                        session.myPlayerName
                                                            ? "View your card"
                                                            : `Pass phone to ${player.name}`
                                                    }
                                                >
                                                    {seen ? (
                                                        <FiCheck strokeWidth={3} />
                                                    ) : (
                                                        <FiClock />
                                                    )}
                                                    <span>{player.name}</span>
                                                </button>
                                            ) : (
                                                <span className={chipClass}>
                                                    {seen ? (
                                                        <FiCheck strokeWidth={3} />
                                                    ) : (
                                                        <FiClock />
                                                    )}
                                                    <span>{player.name}</span>
                                                </span>
                                            )}
                                        </li>
                                    )
                                })}
                            </ul>
                        </div>
                    ) : (
                        <div className="flex items-center gap-3">
                            <span className="bg-ink text-paper dark:bg-fg dark:text-ink rounded-full px-3 py-0.5 text-sm font-extrabold flex-shrink-0">
                                {playerIndex + 1} / {roundState.players.length}
                            </span>
                            <div className="flex-grow flex gap-1" aria-hidden="true">
                                {roundState.players.map((player, index) => (
                                    <div
                                        key={player.name}
                                        className={`h-2 flex-1 rounded-full border-2 border-ink transition-colors ${
                                            index < playerIndex
                                                ? "bg-pop-mint"
                                                : index === playerIndex
                                                  ? "bg-pop-yellow"
                                                  : "bg-surface"
                                        }`}
                                    />
                                ))}
                            </div>
                        </div>
                    )}

                    <WordCard
                        key={activePlayerName}
                        playerName={currentPlayer.name}
                        playerGlobal={currentPlayerGlobal}
                        isMrWhite={isMrWhite}
                        word={secretWord}
                        language={currentLanguage}
                        onLanguageChange={handleLanguageChange}
                        cardStep={cardStep}
                        onReveal={handleReveal}
                        onHide={handleHide}
                        onSeenTap={isMultiPhone ? handleReveal : handleLocalNext}
                        coverEyebrow={
                            isMultiPhone && currentPlayer.name === session.myPlayerName
                                ? "Your secret card"
                                : "Pass the phone to"
                        }
                        seenSubtitle={
                            isMultiPhone
                                ? allSeen
                                    ? "Everyone has their word!"
                                    : "Your word is hidden · waiting for others"
                                : nextPlayer
                                  ? "Your word is hidden"
                                  : "Everyone has their word"
                        }
                        coverAriaLabel={`Reveal ${currentPlayer.name}'s word`}
                        seenAriaLabel={
                            isMultiPhone
                                ? `See ${currentPlayer.name}'s word again`
                                : nextPlayer
                                  ? `Go to ${nextPlayer.name}'s card`
                                  : "Go to the vote"
                        }
                        allowPhotoEdit={
                            !isMultiPhone ||
                            session.isController ||
                            currentPlayer.name === session.myPlayerName
                        }
                    />
                </div>
            </div>

            <BottomBar>
                {!isMultiPhone ? (
                    <button
                        className={`pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide ${
                            cardStep === "cover"
                                ? "bg-pop-purple text-white"
                                : "bg-pop-mint text-ink"
                        }`}
                        onClick={cardStep === "cover" ? handleReveal : handleLocalNext}
                    >
                        {cardStep === "cover" && (
                            <>
                                <FiEye className="flex-shrink-0" />
                                <span>Show my word</span>
                            </>
                        )}
                        {cardStep === "word" && (
                            <>
                                <FiCheck className="flex-shrink-0" strokeWidth={3} />
                                <span className="truncate">
                                    {nextPlayer
                                        ? `Hide & pass to ${nextPlayer.name}`
                                        : "Hide & start the vote"}
                                </span>
                            </>
                        )}
                        {cardStep === "seen" && (
                            <>
                                <span className="truncate">
                                    {nextPlayer
                                        ? `Next: ${nextPlayer.name}`
                                        : "Start the vote"}
                                </span>
                                <FiArrowRight className="flex-shrink-0" strokeWidth={3} />
                            </>
                        )}
                    </button>
                ) : session.mode === "host" ? (
                    <div className="flex flex-col gap-2">
                        {cardStep === "word" && (
                            <button
                                type="button"
                                onClick={handleHide}
                                className="pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl bg-pop-mint text-ink flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide"
                            >
                                <FiCheck strokeWidth={3} />
                                <span>Got it, hide my word</span>
                            </button>
                        )}
                        {cardStep === "cover" &&
                        !myWordSeen &&
                        !hostViewingLocalPlayer ? (
                            <button
                                type="button"
                                onClick={handleReveal}
                                className="pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide"
                            >
                                <FiEye />
                                <span>Show my word</span>
                            </button>
                        ) : (
                            cardStep !== "word" && (
                                <button
                                    type="button"
                                    onClick={() => roundDispatch({ type: "NEXT_STEP" })}
                                    className={`pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide ${
                                        allSeen
                                            ? "bg-pop-purple text-white"
                                            : "bg-surface text-fg"
                                    }`}
                                >
                                    <span>
                                        {allSeen
                                            ? "Start the vote"
                                            : `Start vote (${seenCount}/${totalCount} ready)`}
                                    </span>
                                    <FiArrowRight strokeWidth={3} />
                                </button>
                            )
                        )}
                    </div>
                ) : cardStep === "cover" ? (
                    <button
                        type="button"
                        onClick={handleReveal}
                        className="pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide"
                    >
                        <FiEye />
                        <span>Show my word</span>
                    </button>
                ) : cardStep === "word" ? (
                    <button
                        type="button"
                        onClick={handleHide}
                        className="pop-border pop-shadow pop-press w-full h-14 px-4 rounded-2xl bg-pop-mint text-ink flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide"
                    >
                        <FiCheck strokeWidth={3} />
                        <span>Got it, hide my word</span>
                    </button>
                ) : (
                    <div className="pop-border w-full h-14 px-4 rounded-2xl bg-surface text-muted flex items-center justify-center gap-2 text-sm font-extrabold uppercase tracking-wide">
                        <span>
                            Waiting for {session.hostPlayerName ?? "host"} ({seenCount}/
                            {totalCount} ready)
                        </span>
                    </div>
                )}
            </BottomBar>
        </div>
    )
}
