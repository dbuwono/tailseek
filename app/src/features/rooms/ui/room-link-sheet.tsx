import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { $roomLink, roomName } from '@/features/rooms/data-access/found-room'

/** The room of a link that opened the app, offered on the map as a scanned QR offers it: join, or close. */
export function RoomLinkSheet() {
  const id = useStore($roomLink)
  const [found, setFound] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!id) return
    let live = true
    void roomName(id).then((name) => live && setFound({ id, name }))
    return () => {
      live = false
    }
  }, [id])
  if (!found || found.id !== id) return null
  const done = () => $roomLink.set(null)
  return <PresetSheet key={found.id} onBusy={setBusy} onClose={() => !busy && done()} onJoined={done} room={found} />
}
