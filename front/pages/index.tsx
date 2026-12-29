import { useEffect, useState } from "react"
import { useRouter } from "next/router"
import { GAME_STEPS, useStoreState } from "helpers/redux"
import { normalizeRoomCode, useSession } from "helpers/session"
import { Starter } from "components/starter/Starter"
import { GameInit } from "components/game-init/GameInit"
import { Round } from "components/round/Round"
import { JoinDialog } from "components/session/JoinDialog"
import { StoreRoundProvider } from "helpers/redux/round/store"

const Home: React.FC = () => {
    const router = useRouter()
    const { gameStep, roundId } = useStoreState()
    const session = useSession()
    const [inviteRoomCode, setInviteRoomCode] = useState<string>("")

    useEffect(() => {
        if (typeof window === "undefined") return
        const queryRoom =
            typeof router.query.room === "string"
                ? router.query.room
                : new URLSearchParams(window.location.search).get("room")
        if (queryRoom) {
            setInviteRoomCode(normalizeRoomCode(queryRoom))
        }
    }, [router.isReady, router.query.room])

    const clearInviteRoom = () => {
        setInviteRoomCode("")
        if (
            typeof window !== "undefined" &&
            new URLSearchParams(window.location.search).has("room")
        ) {
            window.history.replaceState(
                window.history.state,
                "",
                window.location.pathname,
            )
        }
    }

    // Joined: don't ask again after leaving the room
    useEffect(() => {
        if (session.mode === "client") {
            clearInviteRoom()
        }
    }, [session.mode])

    if (session.mode === "client" && !session.syncedGameState) {
        return (
            <div className="flex-grow flex flex-col items-center justify-center gap-3 px-6 text-center">
                <span className="text-4xl animate-float" aria-hidden="true">
                    📡
                </span>
                <p className="font-extrabold text-lg">
                    Connecting to room {session.roomCode}…
                </p>
                <p className="text-sm font-semibold text-muted">
                    Syncing game state from the host phone.
                </p>
            </div>
        )
    }

    const content = (() => {
        switch (gameStep) {
            case GAME_STEPS.EMPTY:
                return <Starter />
            case GAME_STEPS.INIT:
                return <GameInit />
            case GAME_STEPS.STARTED:
                return (
                    <StoreRoundProvider key={roundId}>
                        <Round />
                    </StoreRoundProvider>
                )
        }
    })()

    return (
        <div
            key={gameStep}
            className="flex-grow flex flex-col animate-fade-in overflow-hidden"
        >
            {content}
            <JoinDialog
                open={!!inviteRoomCode && !session.isOnline}
                initialRoomCode={inviteRoomCode}
                onClose={clearInviteRoom}
            />
        </div>
    )
}

export default Home
