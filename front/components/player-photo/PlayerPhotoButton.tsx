import { useStoreDispatch } from "helpers/redux"
import { useState } from "react"
import { FiCamera } from "react-icons/fi"
import { Player } from "types/player"
import { Avatar } from "components/ui/Avatar"
import { PhotoDialog } from "./PhotoDialog"

const BADGE_SIZES = {
    sm: "-bottom-1 -right-1 h-5 w-5 text-[10px]",
    xl: "bottom-0 right-0 h-9 w-9 text-base",
}

interface props {
    player: Player
    size?: keyof typeof BADGE_SIZES
    /** Extra classes for the avatar */
    className?: string
}

/** Player avatar that opens the camera to take, replace or remove the player's photo */
export const PlayerPhotoButton: React.FC<props> = ({
    player,
    size = "sm",
    className,
}) => {
    const dispatch = useStoreDispatch()
    const [open, setOpen] = useState(false)

    const handleSave = (photo?: string) => {
        dispatch({ type: "SET_PLAYER_PHOTO", playerName: player.name, photo })
        setOpen(false)
    }

    return (
        <>
            <button
                type="button"
                className="relative flex-shrink-0 rounded-full"
                onClick={() => setOpen(true)}
                aria-label={
                    player.photo
                        ? `Change ${player.name}'s photo`
                        : `Add a photo of ${player.name}`
                }
            >
                <Avatar name={player.name} size={size} className={className} />
                {!player.photo && (
                    <span
                        className={`absolute ${BADGE_SIZES[size]} rounded-full border-2 border-ink bg-pop-yellow text-ink flex items-center justify-center`}
                    >
                        <FiCamera strokeWidth={3} />
                    </span>
                )}
            </button>
            {open && (
                <PhotoDialog
                    player={player}
                    onSave={handleSave}
                    onClose={() => setOpen(false)}
                />
            )}
        </>
    )
}
