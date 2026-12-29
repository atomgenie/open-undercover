import { useEffect, useState } from "react"
import QRCode from "qrcode"

interface props {
    value: string
    label: string
    size?: number
}

/** Crisp QR code rendered on a white neo-brutalist card so cameras read it in dark mode too */
export const QrCode: React.FC<props> = ({ value, label, size = 240 }) => {
    const [dataUrl, setDataUrl] = useState<string | null>(null)

    useEffect(() => {
        let active = true
        QRCode.toDataURL(value, {
            width: size * 2,
            margin: 1,
            errorCorrectionLevel: "L",
            color: { dark: "#141414", light: "#ffffff" },
        })
            .then(url => {
                if (active) setDataUrl(url)
            })
            .catch(() => {
                if (active) setDataUrl(null)
            })

        return () => {
            active = false
        }
    }, [value, size])

    return (
        <div
            className="pop-border pop-shadow-sm bg-white p-3 rounded-2xl inline-flex items-center justify-center"
            style={{ width: size + 24, height: size + 24 }}
        >
            {dataUrl ? (
                <img
                    src={dataUrl}
                    alt={label}
                    width={size}
                    height={size}
                    className="w-full h-full object-contain rounded-lg"
                />
            ) : (
                <span className="text-xs font-bold text-ink/60">Generating QR…</span>
            )}
        </div>
    )
}
