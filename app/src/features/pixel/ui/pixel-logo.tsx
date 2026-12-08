import Svg, { Path } from 'react-native-svg'

// The fox coin (spec C11). K ink, y gold rim, Y gold, O fox orange, W muzzle.
const GRID = [
  '.....KKKKKK.....',
  '....KyyyyyyK....',
  '...KyyYYYYyyK...',
  '..KyYYYYYYYYyK..',
  '.KyYOYYYYYYOYyK.',
  'KyyYOOYYYYOOYyyK',
  'KyYYOOOOOOOOYYyK',
  'KyYYOKOOOOKOYYyK',
  'KyYYWWOOOOWWYYyK',
  'KyYYYWWKKWWYYYyK',
  'KyyYYYWWWWYYYyyK',
  '.KyYYYYYYYYYYyK.',
  '..KyYYYYYYYYyK..',
  '...KyyYYYYyyK...',
  '....KyyyyyyK....',
  '.....KKKKKK.....',
]
const FILL: Record<string, string> = { K: '#14213D', O: '#F28C28', W: '#FFF6E5', Y: '#FFC94A', y: '#C98A1A' }
// One path per colour: neighbouring cells of a path merge, so no hairline seams show between them.
const PATHS = Object.entries(FILL).map(([c, fill]) => ({
  d: GRID.flatMap((row, y) => [...row].flatMap((ch, x) => (ch === c ? [`M${x} ${y}h1v1h-1z`] : []))).join(''),
  fill,
}))

/** The Tailseek mark. SVG, so keep it out of list rows (see mobile conventions). */
export function PixelLogo({ size = 32 }: { size?: number }) {
  return (
    <Svg accessibilityLabel="Tailseek" height={size} viewBox="0 0 16 16" width={size}>
      {PATHS.map(({ d, fill }) => (
        <Path d={d} fill={fill} key={fill} />
      ))}
    </Svg>
  )
}
