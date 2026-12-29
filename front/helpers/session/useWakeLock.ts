import { useEffect } from "react"

/** Keeps the screen on while `active`. Does nothing on browsers that can't */
export const useWakeLock = (active: boolean) => {
    useEffect(() => {
        if (!active || !("wakeLock" in navigator)) return

        let lock: WakeLockSentinel | null = null
        let isStopped = false

        // The browser drops the lock whenever the page is hidden
        const acquire = async () => {
            if (document.visibilityState !== "visible" || (lock && !lock.released)) return
            try {
                const acquired = await navigator.wakeLock.request("screen")
                if (isStopped) {
                    void acquired.release()
                } else {
                    lock = acquired
                }
            } catch {
                // Refused, usually to save battery: the screen turns off as usual
            }
        }

        void acquire()
        document.addEventListener("visibilitychange", acquire)
        return () => {
            isStopped = true
            document.removeEventListener("visibilitychange", acquire)
            void lock?.release()
        }
    }, [active])
}
