import { Language, LANGUAGE_LABELS } from "helpers/words"
import { Player } from "types/player"
import { PlayerPhotoButton } from "components/player-photo/PlayerPhotoButton"
import { Avatar } from "components/ui/Avatar"

export type CardStep = "cover" | "word" | "seen"

interface props {
    playerName: string
    playerGlobal?: Player
    isMrWhite: boolean
    word: string
    language: Language
    onLanguageChange: (lang: Language) => void
    cardStep: CardStep
    onReveal: () => void
    onHide: () => void
    onSeenTap: () => void
    coverEyebrow: string
    seenSubtitle: string
    coverAriaLabel: string
    seenAriaLabel: string
    allowPhotoEdit?: boolean
}

/** Shared flip-card used in both single-phone pass-and-play and multi-phone modes */
export const WordCard: React.FC<props> = ({
    playerName,
    playerGlobal,
    isMrWhite,
    word,
    language,
    onLanguageChange,
    cardStep,
    onReveal,
    onHide,
    onSeenTap,
    coverEyebrow,
    seenSubtitle,
    coverAriaLabel,
    seenAriaLabel,
    allowPhotoEdit = true,
}) => {
    const isFlipped = cardStep === "word"
    const isSeen = cardStep === "seen"

    return (
        <div
            className={`flip-card flex-grow min-h-[22rem] animate-pop-in ${
                isFlipped ? "is-flipped" : ""
            }`}
        >
            <div className="flip-card-inner">
                <div
                    className={`flip-card-face pop-card flex flex-col items-center justify-center gap-4 p-6 text-center w-full ${
                        isSeen ? "bg-pop-mint text-ink" : "bg-surface text-fg"
                    }`}
                    inert={isFlipped}
                >
                    {/* Covers the card. A sibling of the other buttons, as buttons can't be nested */}
                    <button
                        className="absolute inset-0 rounded-[inherit]"
                        onClick={isSeen ? onSeenTap : onReveal}
                        aria-label={isSeen ? seenAriaLabel : coverAriaLabel}
                    />
                    {isSeen ? (
                        <>
                            <Avatar name={playerName} size="xl" className="pop-shadow" />
                            <span className="text-4xl font-extrabold tracking-tight break-words max-w-full">
                                All set, {playerName}!
                            </span>
                            <span className="font-semibold">{seenSubtitle}</span>
                            <button
                                className="relative mt-4 min-h-11 max-w-full px-4 break-words text-sm font-bold underline underline-offset-4"
                                onClick={onReveal}
                            >
                                See {playerName}'s word again
                            </button>
                        </>
                    ) : (
                        <>
                            <span className="text-xs font-extrabold uppercase tracking-widest text-muted">
                                {coverEyebrow}
                            </span>
                            {allowPhotoEdit && playerGlobal ? (
                                <PlayerPhotoButton
                                    player={playerGlobal}
                                    size="xl"
                                    className="pop-shadow"
                                />
                            ) : (
                                <Avatar
                                    name={playerName}
                                    size="xl"
                                    className="pop-shadow"
                                />
                            )}
                            <span className="text-4xl font-extrabold tracking-tight break-words max-w-full">
                                {playerName}
                            </span>
                            <span className="text-muted font-semibold">
                                Make sure nobody else is looking 👀
                            </span>
                            <span className="pointer-events-none mt-4 bg-pop-yellow text-ink border-2 border-ink rounded-full px-4 py-1.5 font-extrabold text-sm animate-wiggle">
                                Tap to flip the card
                            </span>
                        </>
                    )}
                </div>

                <div
                    className="flip-card-face flip-card-back pop-card bg-pop-yellow text-ink flex flex-col items-center justify-center gap-5 p-6 text-center cursor-pointer"
                    onClick={onHide}
                    aria-hidden={!isFlipped}
                >
                    {isFlipped && isMrWhite && (
                        <>
                            <span className="text-xs font-extrabold uppercase tracking-widest">
                                {playerName}, you are
                            </span>
                            <span className="bg-surface text-fg pop-border pop-shadow rounded-2xl px-5 py-2 text-4xl font-extrabold tracking-tight rotate-2">
                                Mr. White
                            </span>
                            <span className="font-bold max-w-64">
                                You have no word. Listen closely and blend in!
                            </span>
                        </>
                    )}
                    {isFlipped && !isMrWhite && (
                        <>
                            <span className="text-xs font-extrabold uppercase tracking-widest">
                                {playerName}, your secret word
                            </span>
                            <span className="bg-surface text-fg pop-border pop-shadow rounded-2xl px-5 py-2 text-4xl font-extrabold tracking-tight rotate-2 break-words max-w-full">
                                {word}
                            </span>
                            <div
                                className="flex gap-2"
                                role="group"
                                aria-label="Word language"
                                onClick={e => e.stopPropagation()}
                            >
                                {(["fr", "en", "es"] as Language[]).map(lang => (
                                    <button
                                        key={lang}
                                        className={`h-9 min-w-12 px-3 rounded-full border-2 border-ink text-sm font-extrabold pop-press ${
                                            language === lang
                                                ? "bg-ink text-pop-yellow"
                                                : "bg-surface text-fg"
                                        }`}
                                        aria-pressed={language === lang}
                                        onClick={() => onLanguageChange(lang)}
                                    >
                                        {LANGUAGE_LABELS[lang]}
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                    <span className="text-sm font-bold opacity-70">
                        Got it? Tap to hide
                    </span>
                </div>
            </div>
        </div>
    )
}
