import { useState } from "react"
import { useStoreDispatch } from "helpers/redux"
import { useSession } from "helpers/session"
import { FiLogIn, FiPlay, FiRadio, FiX } from "react-icons/fi"
import { InstallButton } from "components/header/InstallButton"
import { BottomBar } from "components/ui/BottomBar"
import { HostDialog } from "components/session/HostDialog"
import { JoinDialog } from "components/session/JoinDialog"

const STEPS = [
    {
        emoji: "🤫",
        title: "Get a secret word",
        text: "Everyone gets the same word… almost.",
    },
    { emoji: "🗣️", title: "Describe it", text: "One clue each. Don't give it away!" },
    {
        emoji: "🗳️",
        title: "Vote someone out",
        text: "Unmask the undercovers before it's too late.",
    },
]

const STEP_COLORS = ["bg-pop-yellow", "bg-pop-pink", "bg-pop-mint"]

export const Starter: React.FC = () => {
    const dispatch = useStoreDispatch()
    const session = useSession()
    const [hostOpen, setHostOpen] = useState(false)
    const [joinOpen, setJoinOpen] = useState(false)

    return (
        <div className="flex-grow flex flex-col overflow-hidden">
            <div className="flex-grow overflow-y-auto">
                <div className="mx-auto w-full max-w-xl px-4 py-6 flex flex-col gap-8">
                    {session.statusNotice && (
                        <div className="pop-border bg-pop-yellow text-ink rounded-2xl px-3.5 py-2.5 text-sm font-bold flex items-center gap-2">
                            <span className="flex-grow">{session.statusNotice}</span>
                            <button
                                type="button"
                                onClick={session.clearNotice}
                                aria-label="Dismiss notice"
                                className="h-7 w-7 flex items-center justify-center rounded-lg hover:bg-ink/10"
                            >
                                <FiX />
                            </button>
                        </div>
                    )}

                    <div className="relative h-44 mt-2 animate-pop-in" aria-hidden="true">
                        <div className="pop-card absolute left-1/2 top-4 -translate-x-[92%] -rotate-8 w-40 h-32 bg-pop-pink flex items-center justify-start pl-3">
                            <span className="text-xl font-extrabold text-ink">
                                Croissant
                            </span>
                        </div>
                        <div className="pop-card absolute left-1/2 top-2 -translate-x-[8%] rotate-6 w-40 h-32 bg-pop-yellow flex items-center justify-center">
                            <span className="text-xl font-extrabold text-ink">
                                Brioche
                            </span>
                        </div>
                        <div className="pop-border pop-shadow-sm absolute left-1/2 bottom-0 -translate-x-1/2 bg-surface rounded-full h-16 w-16 flex items-center justify-center text-3xl animate-float">
                            🕵️
                        </div>
                    </div>

                    <div className="text-center flex flex-col gap-3 animate-fade-in-up">
                        <h1 className="text-5xl font-extrabold tracking-tighter leading-[0.95]">
                            Who's the{" "}
                            <span className="inline-block bg-pop-yellow text-ink px-2 rounded-xl pop-border -rotate-2">
                                spy
                            </span>
                            ?
                        </h1>
                        <p className="text-muted text-lg">
                            <strong className="text-fg">Undercover</strong> is the party
                            game of words, bluff and betrayal. One phone or everyone on
                            their own, 3+ friends.
                        </p>
                    </div>

                    <ol className="flex flex-col gap-3">
                        {STEPS.map((step, index) => (
                            <li
                                key={step.title}
                                className="pop-card bg-surface flex items-center gap-4 p-3 animate-fade-in-up"
                                style={{ animationDelay: `${0.1 + index * 0.08}s` }}
                            >
                                <div
                                    className={`${STEP_COLORS[index]} pop-border rounded-xl h-12 w-12 flex-shrink-0 flex items-center justify-center text-2xl`}
                                >
                                    {step.emoji}
                                </div>
                                <div className="min-w-0">
                                    <div className="font-extrabold">{step.title}</div>
                                    <div className="text-sm text-muted">{step.text}</div>
                                </div>
                            </li>
                        ))}
                    </ol>
                </div>
            </div>
            <BottomBar>
                <button
                    className="pop-border pop-shadow pop-press w-full h-14 rounded-2xl bg-pop-purple text-white flex items-center justify-center gap-3 text-lg font-extrabold uppercase tracking-wide"
                    onClick={() => {
                        dispatch({
                            type: "INIT",
                        })
                    }}
                >
                    <FiPlay className="fill-current" />
                    <span>Play on one phone</span>
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                    <button
                        type="button"
                        className="pop-border pop-shadow-sm pop-press h-12 rounded-2xl bg-pop-yellow text-ink flex items-center justify-center gap-2 text-sm font-extrabold uppercase tracking-wide"
                        onClick={() => setHostOpen(true)}
                    >
                        <FiRadio className="text-base" />
                        <span>Host room</span>
                    </button>
                    <button
                        type="button"
                        className="pop-border pop-shadow-sm pop-press h-12 rounded-2xl bg-pop-mint text-ink flex items-center justify-center gap-2 text-sm font-extrabold uppercase tracking-wide"
                        onClick={() => setJoinOpen(true)}
                    >
                        <FiLogIn className="text-base" />
                        <span>Join room</span>
                    </button>
                </div>
                <InstallButton />
            </BottomBar>

            <HostDialog open={hostOpen} onClose={() => setHostOpen(false)} />
            <JoinDialog open={joinOpen} onClose={() => setJoinOpen(false)} />
        </div>
    )
}
