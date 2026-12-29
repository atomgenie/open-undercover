import { useMemo } from "react"
import { useStoreState } from "helpers/redux"
import { useRoundState } from "helpers/redux/round"
import { getPlayerSecret, PlayerSecret, useSession } from "helpers/session"

/**
 * What a player is allowed to know this round. Child phones only have their own
 * secret, sent by the host; other phones read it from the round.
 */
export const usePlayerSecret = (
    playerName: string | null | undefined,
): PlayerSecret | null => {
    const { mode, mySecret } = useSession()
    const { roundId } = useStoreState()
    const roundState = useRoundState()

    return useMemo(() => {
        if (!playerName) return null
        if (mode !== "client") return getPlayerSecret(roundState, roundId, playerName)
        // A secret from another round can linger while the new one is on its way
        return mySecret?.playerName === playerName && mySecret.roundId === roundId
            ? mySecret
            : null
    }, [playerName, mode, mySecret, roundId, roundState])
}
