import type { VisibleMember } from '@tailseek/sdk'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useMyHoldings } from '@/features/auth/data-access/use-my-holdings'
import { useRoomLogos } from '@/features/rooms/data-access/use-room-logos'
import type { RoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { RadarTokenFilter } from '@/features/rooms/ui/radar-token-filter'
import { RoomIcon } from '@/features/rooms/ui/room-icon'
import { RoomRadar } from '@/features/rooms/ui/room-radar'
import { memberLine } from '@/features/rooms/util/member-line'
import { memberName } from '@/features/rooms/util/member-name'
import { holdersLine, tokenFilters } from '@/features/rooms/util/radar-tokens'
import { sharedTokens } from '@/features/rooms/util/shared-tokens'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsChip } from '@/features/ui/ui/ts-chip'
import { TsEmptyLine } from '@/features/ui/ui/ts-empty-line'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsSegmented } from '@/features/ui/ui/ts-segmented'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'In common', value: 'common' },
  { label: 'Verified', value: 'verified' },
] as const
type Filter = (typeof FILTERS)[number]['value']

const VIEWS = [
  { label: 'Radar', value: 'radar' },
  { label: 'List', value: 'list' },
] as const
type PeopleView = (typeof VIEWS)[number]['value']

const ROW = {
  alignItems: 'center',
  borderBottomColor: TS.line,
  borderBottomWidth: 1,
  flexDirection: 'row',
  gap: 12,
  marginHorizontal: TS_GUTTER,
  minHeight: 72,
} as const

type ActionProps = {
  /** What screen readers say: the label with who or what it acts on ("Wave at rina.skr"). */
  accessibilityLabel: string
  disabled?: boolean
  icon?: 'wave'
  label: string
  onPress: () => void
  primary?: boolean
}

/** The 34 dp pill at the right of a row (Wave, Wave back, Add); its tap area is 44 dp. */
function RowAction({ accessibilityLabel, disabled, icon, label, onPress, primary }: ActionProps) {
  return (
    <TsPressScale
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={{ bottom: 5, top: 5 }}
      onPress={() => {
        tapLight()
        onPress()
      }}
      style={{
        alignItems: 'center',
        backgroundColor: primary ? TS.primary : TS.fill,
        borderRadius: 17,
        flexDirection: 'row',
        gap: 6,
        height: 34,
        opacity: disabled ? 0.5 : 1,
        paddingHorizontal: 14,
      }}
    >
      {icon ? <RoomIcon color={primary ? TS.surface : TS.text} name={icon} /> : null}
      <TsText
        className={primary ? 'font-inter-semibold text-ts-surface' : 'font-inter-semibold'}
        style={{ fontSize: 14 }}
      >
        {label}
      </TsText>
    </TsPressScale>
  )
}

type PersonRowProps = {
  /** What stands at the right: the wave pill, or where the wave stands. */
  action?: ReactNode
  /** What screen readers say for the row. */
  label: string
  leading: ReactNode
  line?: string
  name: string
  /** After the name: the seal and the tags. */
  nameAfter?: ReactNode
  /** With it the avatar and the text are one button; the action at the right stays its own. */
  onPress?: () => void
}

function PersonRow({ action, label, leading, line, name, nameAfter, onPress }: PersonRowProps) {
  const body = (
    <>
      {leading}
      <View style={{ flex: 1 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
          <TsText numberOfLines={1} style={{ flexShrink: 1, lineHeight: 22 }} variant="rowTitle">
            {name}
          </TsText>
          {nameAfter}
        </View>
        {line ? (
          <TsText numberOfLines={1} style={{ lineHeight: 20, marginTop: 1 }} variant="meta">
            {line}
          </TsText>
        ) : null}
      </View>
    </>
  )
  const main = { alignItems: 'center', alignSelf: 'stretch', flex: 1, flexDirection: 'row', gap: 12 } as const
  return (
    <View style={ROW}>
      {onPress ? (
        <Pressable
          accessibilityHint="Opens the card"
          accessibilityLabel={label}
          accessibilityRole="button"
          onPress={() => {
            tapSelection()
            onPress()
          }}
          style={({ pressed }) => ({ ...main, opacity: pressed ? 0.7 : 1 })}
        >
          {body}
        </Pressable>
      ) : (
        <View accessibilityLabel={label} accessible style={main}>
          {body}
        </View>
      )}
      {action}
    </View>
  )
}

type Props = {
  /** The host's "Add demo crew" row: shown with `canAdd`, and a note once the crew is `added`. */
  crew: { added: boolean; busy: boolean; canAdd: boolean; failed: boolean; onAdd: () => void }
  ghostCount: number
  hosted: boolean
  memberCount: number
  members: VisibleMember[]
  onSelect: (address: string) => void
  roomId: string
  waves: RoomWaves
}

/**
 * The People tab, as a radar or a list. The radar comes first: who is worth a handshake, around you. The list is you
 * Rows show shared details and wave status. Ghosts are counted without showing locations; only one wave runs at a time.
 */
export function RoomPeople({ crew, ghostCount, hosted, memberCount, members, onSelect, roomId, waves }: Props) {
  const { profile } = useSession().session ?? {}
  // The same cache entry as the member card: the list only says how many tokens match.
  const holdings = useMyHoldings({ staleTime: 60_000 })
  const mine = holdings.data?.holdings
  const [filter, setFilter] = useState<Filter>('all')
  const [view, setView] = useState<PeopleView>('radar')
  const tokens = useMemo(() => tokenFilters(members), [members])
  const mints = useMemo(() => tokens.map((t) => t.mint), [tokens])
  const logos = useRoomLogos(roomId, mints)
  const [picked, setPicked] = useState<string | null>(null)
  // A token nobody here shows any more drops the filter.
  const focus = tokens.find((t) => t.mint === picked) ?? null
  const list = view === 'list'
  const ghost = profile?.preset === 'ghost'
  const { wave } = waves
  // The row a wave was sent from. The failure is read from the mutation itself, not from a callback given to `mutate`,
  // which is dropped when another call follows.
  const fromRow = useRef<string | null>(null)
  const failedFor = wave.isError ? wave.variables : undefined
  useEffect(() => {
    if (!failedFor || fromRow.current !== failedFor) return
    fromRow.current = null
    onSelect(failedFor)
  }, [failedFor, onSelect])
  const shown = members.filter((m) => {
    if (filter === 'common') return sharedTokens(mine ?? [], m.holdings).length > 0
    if (filter === 'verified') return m.verified
    return true
  })
  // Do not count the current profile as sharing a token with itself.
  const youShown = !!profile && (filter === 'all' || (filter === 'verified' && profile.verified))

  return (
    <View>
      <View style={{ paddingHorizontal: TS_GUTTER, paddingTop: 16, width: 168 + TS_GUTTER * 2 }}>
        <TsSegmented
          accessibilityLabel="People as"
          onChange={(v) => {
            tapSelection()
            setView(v)
          }}
          options={VIEWS}
          value={view}
        />
      </View>
      {list ? (
        <TsSectionHeader secondary={String(memberCount)} title="Here now" />
      ) : (
        <>
          {tokens.length > 0 ? (
            <RadarTokenFilter logos={logos} onChange={setPicked} tokens={tokens} value={focus?.mint ?? null} />
          ) : null}
          <View style={{ marginTop: tokens.length > 0 ? 12 : 28 }}>
            <RoomRadar
              focus={focus}
              logos={logos}
              me={profile?.address}
              members={members}
              // The radar waits for your tokens; when they cannot load it shows people without them.
              mine={mine ?? (holdings.isError ? [] : undefined)}
              onMore={() => setView('list')}
              onSelect={onSelect}
              waves={waves}
            />
          </View>
          {tokens.length > 0 ? (
            // The line keeps its space, so nothing below jumps when the filter changes.
            <View style={{ height: 18, marginBottom: 8 }}>
              {focus ? (
                <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} key={focus.mint}>
                  <TsText accessibilityLiveRegion="polite" className="text-center font-inter-medium" variant="meta">
                    {holdersLine(focus.holders, focus.symbol)}
                  </TsText>
                </Animated.View>
              ) : null}
            </View>
          ) : null}
        </>
      )}
      {list && members.length > 0 ? (
        <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 8, paddingHorizontal: TS_GUTTER }}>
          {FILTERS.map((f) => (
            <TsChip active={filter === f.value} key={f.value} label={f.label} onPress={() => setFilter(f.value)} />
          ))}
        </View>
      ) : null}
      {crew.added ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            backgroundColor: TS.fill,
            borderRadius: 16,
            marginBottom: 8,
            marginHorizontal: TS_GUTTER,
            paddingHorizontal: 16,
            paddingVertical: 14,
          }}
        >
          <TsText style={{ fontSize: 15 }} variant="rowTitle">
            Demo crew added
          </TsText>
          <TsText style={{ marginTop: 2 }} variant="meta">
            Wave at them; they answer in 2 s. Hidden from Explore.
          </TsText>
        </View>
      ) : null}
      {list && profile && youShown ? (
        <PersonRow
          label={`${memberName(profile)}, you`}
          leading={<TsAvatar address={profile.address} size={44} />}
          name={memberName(profile)}
          nameAfter={
            <>
              {profile.verified ? <TsSeal /> : null}
              <TsTag label="YOU" tone="neutral" />
              {hosted ? <TsTag label="HOST" tone="neutral" /> : null}
            </>
          }
        />
      ) : null}
      {(list ? shown : []).map((m, i) => {
        const state = waves.stateOf(m.address)
        return (
          // Fades in when the person first shows, a little later down the list; not again on an update.
          <Animated.View entering={FadeIn.duration(220).delay(Math.min(i, 8) * 30)} key={m.address}>
            <PersonRow
              action={
                state.kind === 'accepted' && !state.sealed ? (
                  // A completed handshake, not an accepted wave, marks a meeting.
                  <RowAction
                    accessibilityLabel={`Handshake with ${memberName(m)}`}
                    label="Handshake"
                    onPress={() => onSelect(m.address)}
                    primary
                  />
                ) : state.kind === 'accepted' ? (
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
                    <TsIcon color={TS.up} name="check" size={16} strokeWidth={2.25} />
                    <TsText className="font-inter-semibold" style={{ color: TS.up, fontSize: 14 }}>
                      Met
                    </TsText>
                  </View>
                ) : state.kind === 'waiting' ? (
                  <View
                    style={{
                      borderColor: TS.line,
                      borderRadius: 17,
                      borderWidth: 1,
                      height: 34,
                      justifyContent: 'center',
                      paddingHorizontal: 14,
                    }}
                  >
                    <TsText className="font-inter-medium text-ts-text-2" style={{ fontSize: 14 }}>
                      Waved
                    </TsText>
                  </View>
                ) : ghost ? null : (
                  <RowAction
                    accessibilityLabel={`${state.kind === 'incoming' ? 'Wave back at' : 'Wave at'} ${memberName(m)}`}
                    disabled={wave.isPending}
                    icon="wave"
                    label={state.kind === 'incoming' ? 'Wave back' : 'Wave'}
                    onPress={() => {
                      fromRow.current = m.address
                      wave.mutate(m.address)
                    }}
                    primary={state.kind === 'incoming'}
                  />
                )
              }
              label={`${memberName(m)}, ${m.preset}`}
              leading={<TsAvatar address={m.address} demo={m.demo} size={44} />}
              line={memberLine(m, mine)}
              name={memberName(m)}
              nameAfter={
                <>
                  {m.verified ? <TsSeal /> : null}
                  {m.demo ? <TsTag label="DEMO" tone="outline" /> : null}
                </>
              }
              onPress={() => onSelect(m.address)}
            />
          </Animated.View>
        )
      })}
      {list && shown.length === 0 ? (
        <TsEmptyLine
          style={{ paddingVertical: 16 }}
          text={members.length === 0 ? 'Nobody visible yet.' : youShown ? 'Nobody else matches.' : 'Nobody matches.'}
        />
      ) : null}
      {ghostCount > 0 ? (
        <View style={{ ...ROW, borderBottomWidth: crew.canAdd ? 1 : 0, minHeight: 56 }}>
          <View style={{ alignItems: 'center', width: 44 }}>
            <RoomIcon color={TS.text3} name="ghost" size={24} />
          </View>
          <TsText style={{ flex: 1 }} variant="meta">
            {`${ghostCount} ${ghostCount === 1 ? 'ghost is' : 'ghosts are'} here, hidden by choice`}
          </TsText>
        </View>
      ) : null}
      {crew.canAdd ? (
        <View style={{ ...ROW, borderBottomWidth: 0 }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: TS.fill,
              borderRadius: 22,
              height: 44,
              justifyContent: 'center',
              width: 44,
            }}
          >
            <RoomIcon name="plus" size={20} />
          </View>
          <View style={{ flex: 1 }}>
            <TsText style={{ lineHeight: 22 }} variant="rowTitle">
              Add demo crew
            </TsText>
            <TsText accessibilityLiveRegion="polite" style={{ lineHeight: 20, marginTop: 1 }} variant="meta">
              {crew.failed ? 'Could not add the crew. Try again.' : '3 demo people join to try waves'}
            </TsText>
          </View>
          <RowAction
            accessibilityLabel="Add demo crew"
            disabled={crew.busy}
            label={crew.busy ? 'Adding…' : 'Add'}
            onPress={crew.onAdd}
          />
        </View>
      ) : null}
    </View>
  )
}
