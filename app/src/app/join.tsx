import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DemoBar } from '../screens/DemoBar';
import { Flow } from '../screens/Flow';
import { colors } from '../ui/kit';

/** Opened from an invite link: bothways://join?code=ABC234 */
export default function JoinFromLink() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <DemoBar />
      <Flow inviteCode={typeof code === 'string' ? code.toUpperCase().slice(0, 6) : undefined} />
    </SafeAreaView>
  );
}
