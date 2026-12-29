import { LANGUAGES, WORDS } from "helpers/words"
import { Player, PlayerRound } from "types/player"
import { pickStarter } from "./starter"

export interface RoundSetup {
    players: PlayerRound[]
    validWord: string
    undercoverWord: string
    wordPairIndex: number
    validWordIndex: 0 | 1
    continueAfterMrWhiteGuess: boolean
    starterName: string | null
}

/**
 * Picks a word pair, assigns Undercover / Mr. White roles, and chooses the
 * first speaker. Pure and deterministic when given a custom `random` function.
 */
export const createRoundSetup = (
    players: Player[],
    undercovers: number,
    mrWhite: boolean,
    continueAfterMrWhiteGuess: boolean,
    random: () => number = Math.random,
): RoundSetup => {
    const wordPairIndex = Math.trunc(random() * WORDS.length)
    const validWordIndex = Math.trunc(random() * 2) as 0 | 1

    const validWord = WORDS[wordPairIndex].fr[validWordIndex]
    const undercoverWord = WORDS[wordPairIndex].fr[1 - validWordIndex]

    const mrWhitePlayer =
        mrWhite && players.length > 0
            ? players[Math.trunc(random() * players.length)].name
            : null

    let remaining = players.map(p => p.name).filter(name => name !== mrWhitePlayer)
    const undercoverNames = new Set<string>()

    for (let i = 0; i < undercovers; i++) {
        if (remaining.length === 0) break
        const idx = Math.trunc(random() * remaining.length)
        const name = remaining[idx]
        undercoverNames.add(name)
        remaining = remaining.filter(n => n !== name)
    }

    const roundPlayers: PlayerRound[] = players.map(player => ({
        name: player.name,
        isUndercover: undercoverNames.has(player.name),
        isMrWhite: player.name === mrWhitePlayer,
        alive: true,
        eliminatedAtVote: null,
    }))

    const starterName = pickStarter(roundPlayers, players, random)?.name ?? null

    return {
        players: roundPlayers,
        validWord,
        undercoverWord,
        wordPairIndex,
        validWordIndex,
        continueAfterMrWhiteGuess,
        starterName,
    }
}

/** Matches Mr. White's guess against the civilians' word in any supported language */
export const checkMrWhiteGuess = (
    guess: string,
    wordPairIndex: number,
    validWordIndex: 0 | 1,
): boolean => {
    const trimmed = guess.trim().toLowerCase()
    if (!trimmed) return false

    const pair = WORDS[wordPairIndex]
    if (!pair) return false

    return LANGUAGES.some(lang => trimmed === pair[lang][validWordIndex].toLowerCase())
}

/** Checks Mr. White's guess and builds the round action that announces the result */
export const resolveMrWhiteGuess = (
    guess: string,
    round: { players: PlayerRound[]; wordPairIndex: number; validWordIndex: 0 | 1 },
    players: Player[],
    random: () => number = Math.random,
) => ({
    type: checkMrWhiteGuess(guess, round.wordPairIndex, round.validWordIndex)
        ? ("MW_GUESS_CORRECT" as const)
        : ("MW_GUESS_WRONG" as const),
    nextStarterName: pickStarter(round.players, players, random)?.name ?? null,
})

export interface VoteTally {
    /** Map from target player name to list of voters who picked them */
    byTarget: Record<string, string[]>
    /** Alive players who have cast a valid vote */
    votedPlayers: string[]
    /** Alive players who have not voted yet */
    missingVoters: string[]
    /** Total number of living players eligible to vote */
    aliveCount: number
    /** Target(s) with the highest number of votes (empty if nobody voted) */
    leaders: string[]
    /** Highest vote count on a single target */
    topVotes: number
}

/** Summarizes live player votes, ignoring eliminated voters or targets */
export const getVoteTally = (
    votes: Record<string, string>,
    players: PlayerRound[],
): VoteTally => {
    const aliveNames = new Set(players.filter(p => p.alive).map(p => p.name))
    const byTarget: Record<string, string[]> = {}
    const votedSet = new Set<string>()

    for (const [voter, target] of Object.entries(votes)) {
        if (!aliveNames.has(voter) || !aliveNames.has(target)) {
            continue
        }
        votedSet.add(voter)
        if (!byTarget[target]) {
            byTarget[target] = []
        }
        byTarget[target].push(voter)
    }

    let topVotes = 0
    for (const voters of Object.values(byTarget)) {
        if (voters.length > topVotes) {
            topVotes = voters.length
        }
    }

    const leaders =
        topVotes > 0
            ? Object.entries(byTarget)
                  .filter(([, voters]) => voters.length === topVotes)
                  .map(([target]) => target)
            : []

    const aliveList = players.filter(p => p.alive).map(p => p.name)
    const votedPlayers = aliveList.filter(name => votedSet.has(name))
    const missingVoters = aliveList.filter(name => !votedSet.has(name))

    return {
        byTarget,
        votedPlayers,
        missingVoters,
        aliveCount: aliveList.length,
        leaders,
        topVotes,
    }
}

/**
 * Splits the players who have not acted yet: the game waits for connected phones, but
 * an offline one must not block everybody.
 */
export const splitMissing = (
    missing: string[],
    connected: string[],
): { waitingFor: string[]; offline: string[] } => ({
    waitingFor: missing.filter(name => connected.includes(name)),
    offline: missing.filter(name => !connected.includes(name)),
})

/**
 * Who the host may eject: nobody until every connected player has voted, then the most
 * voted player, or one of them on a tie. Anyone alive if nobody was able to vote.
 */
export const getEjectable = (
    tally: VoteTally,
    players: PlayerRound[],
    connected: string[],
): string[] => {
    if (splitMissing(tally.missingVoters, connected).waitingFor.length > 0) return []
    return tally.leaders.length > 0
        ? tally.leaders
        : players.filter(p => p.alive).map(p => p.name)
}
