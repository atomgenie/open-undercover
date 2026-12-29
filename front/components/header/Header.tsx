import { useStoreState, GAME_STEPS, useStoreDispatch } from "helpers/redux"
import { useSession } from "helpers/session"
import { FiLogOut, FiMoon, FiRadio, FiRefreshCw, FiSettings, FiSun } from "react-icons/fi"
import Image from "next/image"
import { useState } from "react"
import { GameSettings } from "components/game-settings/GameSettings"
import { ConfirmDialog } from "components/ui/ConfirmDialog"
import { RoomDialog } from "components/session/RoomDialog"
import { SessionNotice } from "components/session/SessionNotice"

const headerButtonClass =
    "pop-border pop-shadow-sm pop-press h-11 min-w-11 px-3 rounded-xl bg-surface text-fg flex items-center justify-center gap-2 text-lg"

export const Header: React.FC = () => {
    const state = useStoreState()
    const dispatch = useStoreDispatch()
    const session = useSession()
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [resetOpen, setResetOpen] = useState(false)
    const [roomOpen, setRoomOpen] = useState(false)

    const isLinkDown = session.connectionStatus !== "connected"

    const triggerDarkMode = () => {
        dispatch({
            type: "DARK_MODE",
        })
    }

    const confirmExit = () => {
        setResetOpen(false)
        session.leaveRoom()
        // A child phone gets its own local game back
        if (session.mode !== "client") {
            dispatch({ type: "CLEAR" })
        }
    }

    return (
        <header className="flex-shrink-0 pt-[env(safe-area-inset-top)]">
            <div className="mx-auto w-full max-w-xl px-4 pt-3 pb-1 flex items-center gap-2">
                <div className="pop-border pop-shadow-sm bg-pop-purple text-white rounded-xl px-1.5 py-1 flex items-center gap-1.5 -rotate-2 flex-shrink-0">
                    <Image src="/icons/LogoWhite.png" alt="" width={24} height={24} />
                    {/* The room code needs the space on phones */}
                    <span
                        className={`font-extrabold tracking-tight uppercase text-[15px] pr-1.5 ${
                            session.isOnline ? "hidden sm:inline" : ""
                        }`}
                    >
                        Undercover
                    </span>
                </div>
                <div className="flex-grow" />
                {session.mode === "host" && session.roomCode && (
                    <button
                        className="pop-border pop-shadow-sm pop-press h-11 px-2.5 rounded-xl bg-pop-mint text-ink flex items-center justify-center gap-1.5 text-sm font-extrabold"
                        onClick={() => setRoomOpen(true)}
                        aria-label={`Room ${session.roomCode} invite`}
                    >
                        <FiRadio className="text-base" />
                        <span className="tracking-wider">{session.roomCode}</span>
                    </button>
                )}
                {session.mode === "client" && session.roomCode && (
                    <span
                        className={`pop-border h-11 px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-extrabold ${
                            isLinkDown ? "bg-pop-yellow text-ink" : "bg-surface text-fg"
                        }`}
                        title={
                            isLinkDown
                                ? "Not connected to the host"
                                : `Connected to room ${session.roomCode}`
                        }
                    >
                        <span
                            className={`h-2.5 w-2.5 rounded-full ${
                                isLinkDown ? "bg-pop-red animate-pulse" : "bg-pop-mint"
                            }`}
                        />
                        <span className="tracking-wider">{session.roomCode}</span>
                    </span>
                )}
                {session.isController && state.gameStep === GAME_STEPS.STARTED && (
                    <button
                        className={headerButtonClass}
                        onClick={() => setSettingsOpen(true)}
                        aria-label="Game settings"
                    >
                        <FiSettings />
                        <span className="hidden sm:inline text-sm font-bold">
                            Settings
                        </span>
                    </button>
                )}
                {(state.gameStep !== GAME_STEPS.EMPTY || session.isOnline) && (
                    <button
                        className={headerButtonClass}
                        onClick={() => setResetOpen(true)}
                        aria-label={
                            session.mode === "client" ? "Leave room" : "Reset game"
                        }
                    >
                        {session.mode === "client" ? <FiLogOut /> : <FiRefreshCw />}
                        <span className="hidden sm:inline text-sm font-bold">
                            {session.mode === "client" ? "Leave" : "Reset"}
                        </span>
                    </button>
                )}
                <button
                    className={headerButtonClass}
                    onClick={triggerDarkMode}
                    aria-label={state.darkMode ? "Light mode" : "Dark mode"}
                >
                    {state.darkMode ? <FiSun /> : <FiMoon />}
                </button>
            </div>
            {session.statusNotice && (
                <div className="mx-auto w-full max-w-xl px-4 pt-2">
                    <SessionNotice />
                </div>
            )}
            <GameSettings
                open={
                    settingsOpen &&
                    session.isController &&
                    state.gameStep === GAME_STEPS.STARTED
                }
                onClose={() => setSettingsOpen(false)}
            />
            <RoomDialog
                open={roomOpen && session.mode === "host"}
                onClose={() => setRoomOpen(false)}
            />
            <ConfirmDialog
                open={resetOpen}
                title={
                    session.mode === "client"
                        ? "Leave the room?"
                        : session.mode === "host"
                          ? "Close room & restart?"
                          : "Restart the game?"
                }
                message={
                    session.mode === "client"
                        ? "You will be removed from the game and lose your points."
                        : session.mode === "host"
                          ? "All connected phones will be disconnected and scores cleared."
                          : "All players and scores will be cleared."
                }
                confirmLabel={session.mode === "client" ? "Yes, leave" : "Yes, restart"}
                cancelLabel="Keep playing"
                onConfirm={confirmExit}
                onCancel={() => setResetOpen(false)}
            />
        </header>
    )
}
