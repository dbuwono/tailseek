import { useOpenEventRoom } from '@/features/token/data-access/use-open-event-room'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

type EventRoomRowProps = { last: boolean; room: { demo?: boolean; id: string; name: string }; subtitle: string }

/**
 * A room a token is held in, as a row: the poster, the name and one line of numbers. It opens the room if you are in
 * it, and its numbers if not. A demo room has the DEMO tag, so its name drops the "DEMO ·" in front.
 */
export function EventRoomRow({ last, room, subtitle }: EventRoomRowProps) {
  const open = useOpenEventRoom(room.id)
  const title = room.demo ? withoutDemoPrefix(room.name) : room.name
  return (
    <TsPressScale accessibilityLabel={`${title}. ${subtitle}`} accessibilityRole="button" onPress={open} scale={0.98}>
      <TsRow
        chevron
        last={last}
        leading={<TsRoomPoster name={room.name} roomId={room.id} size={48} />}
        subtitle={subtitle}
        title={title}
        trailing={room.demo ? <TsTag label="DEMO" tone="outline" /> : null}
      />
    </TsPressScale>
  )
}
