import { useStoreDispatch, useStoreState } from "helpers/redux"
import { ROUND_STEP, useRoundDispatcher, useRoundState } from "helpers/redux/round"
import { useSession } from "helpers/session"
import { createRoundSetup } from "helpers/undercover"
import { useEffect } from "react"
import { Vote } from "./components/Vote"
import { Distribution } from "./components/Distribution"
import { Conclusion } from "./components/Conclusion"

export const Round: React.FC = () => {
    const { players, undercovers, mrWhite, continueAfterMrWhiteGuess, playedPairs } =
        useStoreState()
    const storeDispatch = useStoreDispatch()
    const roundState = useRoundState()
    const roundDispatch = useRoundDispatcher()
    const session = useSession()

    useEffect(() => {
        if (!session.isController) {
            return
        }
        if (roundState.roundStep !== ROUND_STEP.INITIALISATION) {
            return
        }

        const setup = createRoundSetup(
            players,
            undercovers,
            mrWhite,
            continueAfterMrWhiteGuess,
            playedPairs,
        )

        roundDispatch({
            type: "INIT_ROUND",
            ...setup,
        })
        storeDispatch({ type: "RECORD_PAIR", wordPairIndex: setup.wordPairIndex })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [roundState.roundStep, session.isController])

    switch (roundState.roundStep) {
        case ROUND_STEP.INITIALISATION:
            return (
                <div className="flex-grow flex items-center justify-center text-muted font-bold">
                    Shuffling roles…
                </div>
            )
        case ROUND_STEP.DISTRIBUTION:
            return <Distribution />
        case ROUND_STEP.VOTE:
            return <Vote />
        case ROUND_STEP.CONCLUSION:
            return <Conclusion />
    }
}
