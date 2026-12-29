import { ProtocolPreference } from "helpers/session"

interface props {
    value: ProtocolPreference
    onChange: (value: ProtocolPreference) => void
    disabled?: boolean
}

const OPTIONS: { id: ProtocolPreference; label: string; description: string }[] = [
    {
        id: "auto",
        label: "Auto (Recommended)",
        description: "Uses Trystero online, falls back to Offline QR if unreachable.",
    },
    {
        id: "trystero",
        label: "Trystero (Online)",
        description: "1-scan QR or 4-letter code over public WebRTC relays.",
    },
    {
        id: "qr",
        label: "QR Code (Offline WebRTC)",
        description: "Direct 2-way QR pairing on local Wi-Fi / hotspot. No internet.",
    },
]

export const ProtocolSelector: React.FC<props> = ({ value, onChange, disabled }) => (
    <div
        className="flex flex-col gap-2"
        role="radiogroup"
        aria-label="Connection protocol"
    >
        {OPTIONS.map(opt => {
            const active = value === opt.id
            return (
                <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={disabled}
                    onClick={() => onChange(opt.id)}
                    className={`pop-border rounded-xl p-2.5 text-left transition-colors ${
                        active
                            ? "bg-pop-yellow text-ink"
                            : "bg-surface text-fg hover:bg-surface-muted"
                    }`}
                >
                    <div className="text-sm font-extrabold">{opt.label}</div>
                    <div
                        className={`text-xs font-semibold ${
                            active ? "opacity-80" : "text-muted"
                        }`}
                    >
                        {opt.description}
                    </div>
                </button>
            )
        })}
    </div>
)
