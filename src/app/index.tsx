import { useMutation } from '@tanstack/react-query';
import { useMobileWallet } from '@wallet-ui/react-native-kit';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { cluster } from '@/core/cluster';
import { AppButton } from '@/presentation/components/app-button';
import { useBalance } from '@/presentation/hooks/use-balance';
import { formatSol, shortAddress } from '@/presentation/lib/sol';

export default function HomeScreen() {
  const { account, connect, disconnect } = useMobileWallet();
  const connecting = useMutation({ mutationFn: connect });
  const balance = useBalance(account?.address);

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>Tailseek</Text>
      <Text style={styles.caption}>{cluster.id}</Text>

      {account ? (
        <View style={styles.card}>
          <Text style={styles.caption}>{shortAddress(account.address)}</Text>
          {balance.isPending ? (
            <ActivityIndicator color={Colors.text} />
          ) : balance.isError ? (
            <>
              <Text style={styles.error}>Could not load the balance.</Text>
              <AppButton title="Try again" variant="secondary" onPress={() => balance.refetch()} />
            </>
          ) : (
            <Text style={styles.figure}>{formatSol(balance.data)}</Text>
          )}
          <AppButton title="Disconnect" variant="secondary" onPress={disconnect} />
        </View>
      ) : (
        <View style={styles.card}>
          {connecting.isError ? <Text style={styles.error}>The wallet did not connect.</Text> : null}
          <AppButton
            title={connecting.isPending ? 'Connecting…' : 'Connect wallet'}
            disabled={connecting.isPending}
            onPress={() => connecting.mutate()}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: Spacing.four, gap: Spacing.two, backgroundColor: Colors.background },
  title: { color: Colors.text, fontSize: 32, fontWeight: '700' },
  caption: { color: Colors.textSecondary, fontSize: 14 },
  card: {
    marginTop: Spacing.four,
    padding: Spacing.four,
    gap: Spacing.three,
    borderRadius: Radius.card,
    backgroundColor: Colors.surface,
  },
  figure: { color: Colors.text, fontSize: 28, fontWeight: '600' },
  error: { color: Colors.negative, fontSize: 14 },
});
