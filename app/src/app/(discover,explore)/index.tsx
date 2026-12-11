import { DiscoverFeature } from '@/features/discover/discover-feature'
import { RestoredNotice } from '@/features/rooms/ui/restored-notice'
import { RoomLinkSheet } from '@/features/rooms/ui/room-link-sheet'

export default function Discover() {
  return (
    <>
      <DiscoverFeature />
      <RestoredNotice />
      <RoomLinkSheet />
    </>
  )
}
