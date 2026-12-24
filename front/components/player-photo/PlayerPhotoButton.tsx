import { useStoreDispatch } from "helpers/redux"
import { useState } from "react"
import { FiCamera } from "react-icons/fi"
import { Player } from "types/player"
import { Avatar } from "components/ui/Avatar"
import { PhotoDialog } from "./PhotoDialog"

interface props {
    player: Player
}

/** Player avatar that opens the camera to take, replace or remove the player's photo */
export const PlayerPhotoButton: React.FC<props> = ({ player }) => {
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
                <Avatar name={player.name} size="sm" />
                {!player.photo && (
                    <span className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full border-2 border-ink bg-pop-yellow text-ink text-[10px] flex items-center justify-center">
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
