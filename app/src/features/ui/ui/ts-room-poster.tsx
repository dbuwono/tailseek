import { Text, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'

import { POSTER_PAD, posterFontSize, posterLines, posterLook, type PosterMotif } from '@/features/ui/util/poster-look'

/** The motifs sit in the top right corner of a 56 unit square, clear of the name at the bottom left. */
function Motif({ color, motif }: { color: string; motif: PosterMotif }) {
  if (motif === 'circle') return <Circle cx={44} cy={12} fill={color} r={16} />
  if (motif === 'stripes') return <Path d="M30 7h26v3H30zM30 12h26v3H30zM30 17h26v3H30z" fill={color} />
  if (motif === 'arcs')
    return [10, 18, 26].map((r) => <Circle cx={56} cy={0} fill="none" key={r} r={r} stroke={color} strokeWidth={3} />)
  return [8, 16, 24].flatMap((y) =>
    [32, 40, 48].map((x) => <Circle cx={x} cy={y} fill={color} key={`${x}-${y}`} r={2} />),
  )
}

type TsRoomPosterProps = {
  /** The room name: it picks the poster of a cast room; its first word is set on the poster from 40 dp, up to three words above 56 dp. */
  name?: string
  radius?: number
  roomId: string
  size: number
}

/**
 * A room as a typographic poster: a flat colour block with one geometric motif, always the same for the same room.
 * Below 40 dp it is colour and motif only; from 40 dp it carries the first word of the room's short name, and above 56 dp
 * up to three, in Plus Jakarta Sans ExtraBold, so a map pin and the sheet it opens show the same poster. It is decoration:
 * the room name next to it speaks for screen readers.
 */
export function TsRoomPoster({ name, radius = 12, roomId, size }: TsRoomPosterProps) {
  const { bg, ink, mark, motif } = posterLook(roomId, name)
  const lines = name && size >= 40 ? posterLines(name).slice(0, size > 56 ? 3 : 1) : []
  const pad = size * POSTER_PAD
  const fontSize = posterFontSize(lines, size)
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ backgroundColor: bg, borderRadius: radius, height: size, overflow: 'hidden', width: size }}
    >
      <Svg height={size} viewBox="0 0 56 56" width={size}>
        <Motif color={mark} motif={motif} />
      </Svg>
      {lines.length > 0 ? (
        <Text
          // The size is an estimate of the word widths; the system shrinks it further if a word would still wrap.
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          numberOfLines={lines.length}
          style={{
            bottom: pad,
            color: ink,
            fontFamily: 'PlusJakartaSans-ExtraBold',
            fontSize,
            includeFontPadding: false,
            left: pad,
            letterSpacing: -0.03 * fontSize,
            lineHeight: fontSize,
            position: 'absolute',
            width: size - 2 * pad,
          }}
        >
          {lines.join('\n')}
        </Text>
      ) : null}
    </View>
  )
}
