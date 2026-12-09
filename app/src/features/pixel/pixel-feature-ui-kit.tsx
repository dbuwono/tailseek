import { type ReactNode, useState } from 'react'
import { ScrollView, View } from 'react-native'

import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelIcon, PixelLogo, PixelWordmark, TaliIcon } from '@/features/pixel/ui/pixel-art'
import { PixelButton, type PixelButtonVariant } from '@/features/pixel/ui/pixel-button'
import { PixelBadge, PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelCheckbox, PixelSegmented, PixelToggle } from '@/features/pixel/ui/pixel-controls'
import { PixelField } from '@/features/pixel/ui/pixel-field'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelTicker } from '@/features/pixel/ui/pixel-ticker'
import { PixelToast, TaliSays } from '@/features/pixel/ui/pixel-toast'
import { PIXEL_ICONS, type PixelIconName } from '@/features/pixel/util/pixel-art'
import { PX } from '@/features/pixel/util/pixel-colors'

const VARIANTS: PixelButtonVariant[] = ['primary', 'secondary', 'success', 'danger', 'ghost']
const FILTERS = [
  { label: 'NEARBY', value: 'nearby' },
  { label: 'SAME BAG', value: 'same' },
  { label: 'ALL', value: 'all' },
] as const

function Section({ children, title }: { children: ReactNode; title: string }) {
  return (
    <View className="gap-3">
      <PixelText style={{ color: PX.gold }} variant="label">
        {title}
      </PixelText>
      {children}
    </View>
  )
}

/** Every night-theme component on one screen, to check the theme on a device. Not part of the product flow. */
export function PixelFeatureUiKit() {
  const [taps, setTaps] = useState(0)
  const [onRadar, setOnRadar] = useState(true)
  const [bonk, setBonk] = useState(true)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('nearby')
  const [name, setName] = useState('rara')

  return (
    <NightSky>
      <ScrollView contentContainerClassName="gap-7 px-4 pb-10 pt-5">
        <View className="items-center gap-4">
          <View style={{ filter: `drop-shadow(0 0 12px ${PX.orange}99)` }}>
            <PixelLogo size={96} />
          </View>
          <PixelWordmark scale={4} />
          <PixelText style={{ color: PX.gold }} variant="label">
            SPOT YOUR PEOPLE AT ANY EVENT
          </PixelText>
        </View>

        <Section title="BUTTONS">
          {VARIANTS.map((v) => (
            <View className="flex-row gap-3" key={v}>
              <View className="flex-1">
                <PixelButton label={v.toUpperCase()} onPress={() => setTaps((n) => n + 1)} variant={v} />
              </View>
              <PixelButton accessibilityLabel={`${v} loading`} loading variant={v} />
              <PixelButton accessibilityLabel={`${v} disabled`} disabled icon="close" variant={v} />
            </View>
          ))}
          <PixelText variant="small">Tapped {taps} times</PixelText>
          <View className="flex-row flex-wrap items-center gap-3">
            <PixelButton label="SMALL" size="sm" />
            <PixelButton label="LARGE" size="lg" />
            <PixelButton icon="wave" label="WAVE" />
            <PixelButton accessibilityLabel="Scan QR" icon="qr" variant="secondary" />
          </View>
        </Section>

        <Section title="TEXT FIELDS">
          <PixelField icon="search" placeholder="Search rooms" />
          <PixelField
            error={name === 'rara' ? 'Name is taken. Try rara.skr' : undefined}
            label="YOUR .SKR NAME"
            onChangeText={setName}
            value={name}
          />
        </Section>

        <Section title="CONTROLS">
          <PixelToggle label="Show me on radar" onChange={setOnRadar} value={onRadar} />
          <PixelCheckbox label="BONK" onChange={setBonk} value={bonk} />
          <PixelSegmented onChange={setFilter} options={FILTERS} value={filter} />
        </Section>

        <Section title="CHIPS AND BADGES">
          <View className="flex-row flex-wrap items-center gap-2.5">
            <PixelChip label="★ OFFICIAL" tone="gold" />
            <PixelChip label="23 IN" />
            <PixelChip label="■ LIVE" tone="green" />
            <PixelChip label="-1.1%" tone="coral" />
            <PixelChip label="NEW FACE" tone="violet" />
            <PixelChip label="✓ VERIFIED" tone="check" />
            <PixelBadge count={3} />
          </View>
        </Section>

        <Section title="ROOM CARD">
          <PixelPanel>
            <View className="gap-2.5 p-3.5">
              <View className="flex-row justify-between">
                <PixelChip label="★ OFFICIAL" tone="gold" />
                <PixelChip label="■ LIVE" tone="green" />
              </View>
              <PixelText className="text-base" variant="title">
                SEEKER MEETUP JKT
              </PixelText>
              <PixelText variant="small">Senayan Park · until 22:00 · 1.2 km</PixelText>
              <PixelText className="text-sm">23 in · 12 hold BONK</PixelText>
              <PixelButton label="JOIN ROOM" />
            </View>
          </PixelPanel>
        </Section>

        <Section title="TOASTS AND TALI">
          <PixelToast text="You and rara.skr shook hands." title="MET" tone="success" />
          <PixelToast text="andi.skr waved at you." title="WAVE" tone="info" />
          <PixelToast text="This room needs a Genesis token." title="CAN'T JOIN" tone="danger" />
          <TaliSays text="Rara holds BONK, JUP and WIF like you." />
          <PixelTicker text="ANDI.SKR WAVED AT YOU ■ ROOM BAG +2.4% TODAY ■ 2 QUESTS LEFT" />
        </Section>

        <Section title="EMPTY STATE">
          <PixelPanel>
            <View className="items-center gap-3 p-5">
              <TaliIcon size={72} />
              <PixelText className="text-center">
                No one on the radar yet. Rooms fill up when the event starts.
              </PixelText>
              <PixelButton label="FIND A ROOM" size="sm" variant="secondary" />
            </View>
          </PixelPanel>
        </Section>

        <Section title="ICONS">
          <View className="flex-row flex-wrap gap-4">
            {(Object.keys(PIXEL_ICONS) as PixelIconName[]).map((n) => (
              <View className="w-[60px] items-center gap-1.5" key={n}>
                <PixelIcon name={n} scale={3} />
                <PixelText style={{ fontSize: 8 }} variant="label">
                  {n.toUpperCase()}
                </PixelText>
              </View>
            ))}
          </View>
        </Section>
      </ScrollView>
    </NightSky>
  )
}
