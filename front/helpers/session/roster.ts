/**
 * Host-side record of which phone (peer) plays as which player.
 *
 * A phone that reloads or drops comes back with a new peer ID, often before the old
 * connection times out. Its token proves it is the same phone, so it can take its
 * seat back from its own stale connection, but not from somebody else's.
 */
export class PlayerRoster {
    private peers = new Map<string, string>()
    private tokens = new Map<string, string>()

    /** Binds a peer to a player. False when another phone is playing as them */
    claim(peerId: string, playerName: string, token: string): boolean {
        const others = this.peersOf(playerName).filter(other => other !== peerId)
        if (others.length > 0 && this.tokens.get(playerName) !== token) {
            return false
        }

        others.forEach(other => this.peers.delete(other))
        this.peers.set(peerId, playerName)
        this.tokens.set(playerName, token)
        return true
    }

    /** Forgets a disconnected peer. False when it wasn't playing */
    release(peerId: string): boolean {
        return this.peers.delete(peerId)
    }

    /** Forgets a player removed from the game, returning the peers that played as them */
    removePlayer(playerName: string): string[] {
        const removed = this.peersOf(playerName)
        removed.forEach(peerId => this.peers.delete(peerId))
        this.tokens.delete(playerName)
        return removed
    }

    playerOf(peerId: string): string | undefined {
        return this.peers.get(peerId)
    }

    entries(): [peerId: string, playerName: string][] {
        return Array.from(this.peers.entries())
    }

    playerNames(): string[] {
        return Array.from(new Set(this.peers.values()))
    }

    /** Player name -> token, to save the seats */
    getTokens(): Record<string, string> {
        return Object.fromEntries(this.tokens)
    }

    /** Gives every saved seat back to its phone, once it reconnects */
    restoreTokens(tokens: Record<string, string>) {
        this.tokens = new Map(Object.entries(tokens))
    }

    /** Forgets every connection but keeps the tokens, so phones can come back */
    clearPeers() {
        this.peers.clear()
    }

    clear() {
        this.peers.clear()
        this.tokens.clear()
    }

    private peersOf(playerName: string): string[] {
        return this.entries()
            .filter(([, name]) => name === playerName)
            .map(([peerId]) => peerId)
    }
}
