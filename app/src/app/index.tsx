import { SafeAreaView } from 'react-native-safe-area-context';
import { DemoBar } from '../screens/DemoBar';
import { Flow } from '../screens/Flow';
import { colors } from '../ui/kit';

export default function Home() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <DemoBar />
      <Flow />
    </SafeAreaView>
  );
}
