import { useStoreDispatch, useStoreState } from "helpers/redux"

interface props {
    readOnly?: boolean
}

export const MrWhiteToggle: React.FC<props> = ({ readOnly = false }) => {
    const { mrWhite } = useStoreState()
    const dispatch = useStoreDispatch()

    return (
        <button
            role="switch"
            aria-checked={mrWhite}
            disabled={readOnly}
            className={`pop-card ${readOnly ? "" : "pop-press"} p-3 flex flex-col gap-2 text-left disabled:opacity-100 ${
                mrWhite ? "bg-pop-yellow text-ink" : "bg-surface text-fg"
            }`}
            onClick={() => {
                if (readOnly) return
                dispatch({
                    type: "SET_MR_WHITE",
                    enabled: !mrWhite,
                })
            }}
        >
            <span className="text-xs font-extrabold uppercase tracking-wider">
                Mr. White
            </span>
            <span
                key={String(mrWhite)}
                className="text-4xl font-extrabold leading-none animate-pop-in"
            >
                {mrWhite ? "ON" : "OFF"}
            </span>
            <span className={`text-xs font-bold mt-auto ${mrWhite ? "" : "text-muted"}`}>
                No word at all. Pure bluff!
            </span>
        </button>
    )
}
