import { PlayerRound } from "types/player"

export const getUndercoverAlive = (players: PlayerRound[]) => {
    return players.reduce((prev, curr) => {
        if ((curr.isUndercover || curr.isMrWhite) && curr.alive) {
            return prev + 1
        }

        return prev
    }, 0)
}

export const getCivilsAlive = (players: PlayerRound[]) => {
    return players.reduce((prev, curr) => {
        if (!curr.isUndercover && !curr.isMrWhite && curr.alive) {
            return prev + 1
        }

        return prev
    }, 0)
}

export const isCivilsWin = (undercoverAlives: number): boolean => {
    return undercoverAlives === 0
}

export const isUndercoversWin = (
    undercoverAlives: number,
    civilsAlives: number,
): boolean => {
    return civilsAlives <= undercoverAlives
}

export const isEnd = (undercoverAlives: number, civilsAlives: number): boolean => {
    return (
        isCivilsWin(undercoverAlives) || isUndercoversWin(undercoverAlives, civilsAlives)
    )
}

export const getMaxUndercovers = (playerCount: number, mrWhite: boolean): number => {
    return Math.floor((playerCount - 1) / 2) - (mrWhite ? 1 : 0)
}

/** Smallest group that can play */
export const MIN_PLAYERS = 3

export const canStartGame = (
    playerCount: number,
    undercovers: number,
    mrWhite: boolean,
): boolean => {
    const enemies = undercovers + (mrWhite ? 1 : 0)
    const civils = playerCount - enemies
    return playerCount >= MIN_PLAYERS && civils > enemies
}

/** Human readable reason why the current setup can't be played, or null if it can */
export const getSetupError = (
    playerCount: number,
    undercovers: number,
    mrWhite: boolean,
    /** In a multi-phone room, players join by themselves */
    isRoom = false,
): string | null => {
    if (canStartGame(playerCount, undercovers, mrWhite)) {
        return null
    }

    if (playerCount < MIN_PLAYERS) {
        const missing = MIN_PLAYERS - playerCount
        const players = `${missing} more player${missing > 1 ? "s" : ""}`
        return isRoom ? `Waiting for ${players} to join.` : `Add ${players} to start.`
    }

    return "Not enough civilians: add a player, remove an undercover or turn off Mr. White."
}
