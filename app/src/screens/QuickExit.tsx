/* Quick exit: one tap hides Bothways behind something ordinary.
 *
 * - Web: the tab goes to a weather search with location.replace, so Back
 *   doesn't return to this page.
 * - App: a plain weather screen covers everything and is remembered, so the
 *   app reopens to it. It never mentions Bothways. To get back, press and hold
 *   the temperature for 3 seconds.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { colors } from '../ui/kit';

const KEY = 'bw.cover';
export const EXIT_URL = 'https://www.google.com/search?q=weather+today';

export function useCover() {
  const [cover, setCover] = useState<boolean | null>(Platform.OS === 'web' ? false : null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    AsyncStorage.getItem(KEY).then((v) => setCover(v === '1')).catch(() => setCover(false));
  }, []);
  const exit = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.replace(EXIT_URL);
      return;
    }
    setCover(true);
    AsyncStorage.setItem(KEY, '1').catch(() => undefined);
  };
  const reopen = () => {
    setCover(false);
    AsyncStorage.removeItem(KEY).catch(() => undefined);
  };
  return { cover, exit, reopen };
}

export function Cover({ onReopen }: { onReopen: () => void }) {
  const day = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <View style={{ flex: 1, backgroundColor: '#eaf2fb', alignItems: 'center', paddingTop: 110, paddingHorizontal: 24 }}>
      <Text style={{ fontSize: 18, color: '#334155' }}>{day}</Text>
      <Pressable onLongPress={onReopen} delayLongPress={3000} accessibilityLabel="Temperature">
        <Text style={{ fontSize: 88, fontWeight: '200', color: '#0f172a' }}>22{'\u00b0'}</Text>
      </Pressable>
      <Text style={{ fontSize: 18, color: '#334155' }}>Partly cloudy</Text>
      <View style={{ flexDirection: 'row', gap: 22, marginTop: 36 }}>
        {[['Now', '22\u00b0'], ['3pm', '24\u00b0'], ['6pm', '21\u00b0'], ['9pm', '17\u00b0']].map(([t, v]) => (
          <View key={t} style={{ alignItems: 'center' }}>
            <Text style={{ color: '#475569' }}>{t}</Text>
            <Text style={{ fontSize: 18, color: '#0f172a', marginTop: 4 }}>{v}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Small exit button that sits on every screen. */
export function ExitTab({ onExit }: { onExit: () => void }) {
  return (
    <Pressable
      onPress={onExit}
      accessibilityRole="button"
      accessibilityLabel="Quick exit"
      style={{ position: 'absolute', top: 10, right: 10, backgroundColor: colors.danger, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, zIndex: 10 }}
    >
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Exit</Text>
    </Pressable>
  );
}
