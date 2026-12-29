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
 * Draws a word pair that has not been played yet, or any pair once they all have been
 */
export const pickWordPairIndex = (
    playedPairs: number[],
    random: () => number = Math.random,
): number => {
    const played = new Set(playedPairs)
    const all = WORDS.map((_, index) => index)
    const unplayed = all.filter(index => !played.has(index))
    const pool = unplayed.length > 0 ? unplayed : all
    return pool[Math.trunc(random() * pool.length)]
}

/** Remembers a played pair, and starts over once every pair has been played */
export const recordPlayedPair = (playedPairs: number[], pairIndex: number): number[] => {
    if (playedPairs.includes(pairIndex)) {
        return playedPairs.length >= WORDS.length ? [pairIndex] : playedPairs
    }
    return [...playedPairs, pairIndex]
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
    playedPairs: number[] = [],
    random: () => number = Math.random,
): RoundSetup => {
    const wordPairIndex = pickWordPairIndex(playedPairs, random)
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

/**
 * Keeps only what matters to recognize a word: "Pâte à  tartiner" and "pate-a-tartiner"
 * are the same guess
 */
export const normalizeGuess = (text: string): string =>
    text
        .toLowerCase()
        .replace(/œ/g, "oe")
        .replace(/æ/g, "ae")
        .replace(/ß/g, "ss")
        .normalize("NFD")
        .replace(/[^\p{L}\p{N}]/gu, "")

/** Matches Mr. White's guess against the civilians' word in any supported language */
export const checkMrWhiteGuess = (
    guess: string,
    wordPairIndex: number,
    validWordIndex: 0 | 1,
): boolean => {
    const normalized = normalizeGuess(guess)
    if (!normalized) return false

    const pair = WORDS[wordPairIndex]
    if (!pair) return false

    return LANGUAGES.some(
        lang => normalized === normalizeGuess(pair[lang][validWordIndex]),
    )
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

/**
 * Replaces the target of a vote on child phones until the votes are revealed: they can
 * tell who has voted, but not for whom
 */
export const HIDDEN_VOTE = ""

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

/**
 * Summarizes live player votes, ignoring eliminated voters or targets. Hidden votes only
 * count as cast.
 */
export const getVoteTally = (
    votes: Record<string, string>,
    players: PlayerRound[],
): VoteTally => {
    const aliveNames = new Set(players.filter(p => p.alive).map(p => p.name))
    const byTarget: Record<string, string[]> = {}
    const votedSet = new Set<string>()

    for (const [voter, target] of Object.entries(votes)) {
        if (!aliveNames.has(voter)) {
            continue
        }
        if (target === HIDDEN_VOTE) {
            votedSet.add(voter)
            continue
        }
        if (!aliveNames.has(target)) {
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

/** The votes can be shown once every connected player has voted */
export const canRevealVotes = (tally: VoteTally, connected: string[]): boolean =>
    tally.votedPlayers.length > 0 &&
    splitMissing(tally.missingVoters, connected).waitingFor.length === 0

/**
 * Who the host may eject: nobody until the votes are revealed, then the most voted
 * player, or one of them on a tie. When every voter is offline, there is nothing to
 * reveal: anyone the vote was about.
 */
export const getEjectable = (
    tally: VoteTally,
    round: {
        players: PlayerRound[]
        votesRevealed: boolean
        voteCandidates: string[] | null
    },
    connected: string[],
): string[] => {
    if (round.votesRevealed) return tally.leaders
    if (tally.votedPlayers.length > 0) return []
    if (splitMissing(tally.missingVoters, connected).waitingFor.length > 0) return []
    return round.players
        .filter(p => p.alive && (round.voteCandidates?.includes(p.name) ?? true))
        .map(p => p.name)
}
