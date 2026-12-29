import { PropsWithChildren, ReactNode, useEffect, useId } from "react"
import { FiX } from "react-icons/fi"

interface props {
    title: string
    subtitle?: ReactNode
    icon?: ReactNode
    iconClassName?: string
    onClose: () => void
    /** Blocks every way of closing the dialog */
    closeDisabled?: boolean
}

/** Modal that slides up from the bottom on phones and is centered on larger screens */
export const SheetDialog: React.FC<PropsWithChildren<props>> = ({
    title,
    subtitle,
    icon,
    iconClassName = "bg-pop-purple text-white",
    onClose,
    closeDisabled = false,
    children,
}) => {
    const titleId = useId()

    useEffect(() => {
        if (closeDisabled) return
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose()
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [closeDisabled, onClose])

    return (
        <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 animate-fade-in sm:p-4"
            onClick={() => !closeDisabled && onClose()}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="w-full sm:max-w-md max-h-[90dvh] flex flex-col bg-paper text-fg border-ink border-t-[2.5px] sm:border-[2.5px] rounded-t-3xl sm:rounded-3xl sm:pop-shadow animate-slide-in-up sm:animate-pop-in"
                onClick={e => e.stopPropagation()}
            >
                <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
                    <div className="h-1.5 w-12 rounded-full bg-ink/30 dark:bg-fg/30" />
                </div>

                <div className="flex items-center gap-3 px-4 pt-3 pb-2">
                    {icon && (
                        <div
                            className={`pop-border h-9 w-9 flex-shrink-0 rounded-xl flex items-center justify-center -rotate-6 ${iconClassName}`}
                        >
                            {icon}
                        </div>
                    )}
                    <div className="flex-grow min-w-0">
                        <h2
                            id={titleId}
                            className="text-2xl font-extrabold tracking-tight leading-none"
                        >
                            {title}
                        </h2>
                        {subtitle && (
                            <span className="text-xs font-bold text-muted">
                                {subtitle}
                            </span>
                        )}
                    </div>
                    <button
                        type="button"
                        className="pop-border pop-shadow-sm pop-press h-10 w-10 flex-shrink-0 flex items-center justify-center rounded-xl bg-surface text-xl"
                        onClick={onClose}
                        disabled={closeDisabled}
                        aria-label="Close"
                    >
                        <FiX />
                    </button>
                </div>

                <div className="flex-grow overflow-y-auto px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-4">
                    {children}
                </div>
            </div>
        </div>
    )
}
