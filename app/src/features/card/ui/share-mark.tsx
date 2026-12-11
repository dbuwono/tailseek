import Svg, { Circle, Path } from 'react-native-svg'

export function ShareMark({ size = 28 }: { size?: number }) {
  return (
    <Svg accessibilityLabel="Tailseek" accessibilityRole="image" height={size} viewBox="0 0 32 32" width={size}>
      <Path
        d="M16 3.75 A12.25 12.25 0 1 0 28.25 16M16 21.75 A5.75 5.75 0 1 0 10.25 16"
        fill="none"
        stroke="#F6F7F6"
        strokeLinecap="round"
        strokeWidth={3.5}
      />
      <Circle cx={24.66} cy={7.34} fill="#5FE0C2" r={2.5} />
    </Svg>
  )
}
