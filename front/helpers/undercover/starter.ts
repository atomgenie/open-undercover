import { Player, PlayerRound } from "types/player"

/** Players who never started yet rank just above the one who started last */
const DEFAULT_TURNS_SINCE_START = 1

const getTurnsSinceStart = (player: Player | undefined): number =>
    player?.turnsSinceStart ?? DEFAULT_TURNS_SINCE_START

/**
 * Picks who describes their word first, among living players. Mr. White never starts.
 * The draw is weighted: the longer a player has not started, the better their chances.
 * The last starter can still be picked again, but is the least likely to be.
 */
export const pickStarter = (
    roundPlayers: PlayerRound[],
    players: Player[],
    random: () => number = Math.random,
): PlayerRound | undefined => {
    const pool = roundPlayers.filter(p => p.alive && !p.isMrWhite)

    const weights = pool.map(
        ({ name }) => 1 + getTurnsSinceStart(players.find(p => p.name === name)),
    )
    let draw = random() * weights.reduce((sum, weight) => sum + weight, 0)

    const index = weights.findIndex(weight => {
        draw -= weight
        return draw < 0
    })

    return pool[index]
}

/** Resets the starter's counter and improves everyone else's chances for the next pick */
export const recordStarter = (players: Player[], starterName: string): Player[] =>
    players.map(player => ({
        ...player,
        turnsSinceStart: player.name === starterName ? 0 : getTurnsSinceStart(player) + 1,
    }))
