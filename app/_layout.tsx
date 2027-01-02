import { PEOPLE_ENABLED, PROFILES_ENABLED } from '../src/config';
import '../src/backup/androidAutoBackup';
import { useFonts } from 'expo-font';
import { Stack, usePathname, useRouter } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { ReactNode, useEffect, useRef } from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { useLaunchLinks } from '../src/app/useLaunchLinks';
import { handleAndroidBack } from '../src/app/androidBack';
import { AppProvider, useApp, useBoot } from '../src/app/AppProvider';
import { removeModelFiles } from '../src/app/removeModelFiles';
import { AppLockGate } from '../src/security/AppLockGate';
import { ShareInReceiver } from '../src/share/ShareInReceiver';
import { BootScreen } from '../src/app/BootScreen';
import { DialogHost, NoticeHost } from '../src/ui/dialog';
import { ScreenHeader } from '../src/ui/ScreenHeader';
import { CrashPrompt } from '../src/diagnostics/CrashPrompt';
import { ErrorBoundary } from '../src/diagnostics/ErrorBoundary';
import { installDiagnostics } from '../src/diagnostics/install';
import { setupNotifications } from '../src/reminders/scheduler';
import { strings } from '../src/strings';
import { FONTS } from '../src/ui/fonts';
import { PrivacyShield } from '../src/ui/PrivacyShield';
import { useTheme } from '../src/ui/theme';

// Before the first render, so a crash anywhere after this is recorded (src/diagnostics/).
installDiagnostics();

// A link can start the app on any screen: the home screen widget opens New document or a document.
// Home goes underneath, so that saving, Close and Back always have a screen to return to.
export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  const [fontsLoaded] = useFonts(FONTS);
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    setupNotifications().catch((e) => console.warn('Notification setup failed', e));
    removeModelFiles();
  }, []);

  // Fonts are bundled, so this resolves in milliseconds; the native splash screen covers it.
  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <AppProvider>
          <RootNavigator />
        </AppProvider>
      </ErrorBoundary>
      <DialogHost />
      <NoticeHost />
      <PrivacyShield />
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const { phase } = useBoot();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  if (phase.status !== 'ready') return <BootScreen />;
  return (
    <LockedApp>
      <AndroidBack />
      <StatusBar style={theme.blurTint === 'dark' ? 'light' : 'dark'} />
      <CrashPrompt />
      <Stack
        screenOptions={{
          animation: reduceMotion ? 'none' : 'default',
          // One header for every pushed screen: the app's own, not the native top bar (audit UX-15).
          header: ({ options, back, navigation }) => (
            <ScreenHeader title={typeof options.title === 'string' ? options.title : ''} insetTop
              onBack={back ? () => navigation.goBack() : undefined} />
          ),
          contentStyle: { backgroundColor: theme.bg },
        }}
      >
         <Stack.Screen name="index" options={{ title: strings.tabs.home, headerShown: false }} />
         <Stack.Screen name="documents" options={{ title: strings.tabs.documents, headerShown: false }} />
         <Stack.Screen name="spaces" options={{ title: strings.tabs.spaces, headerShown: false }} />
         <Stack.Screen name="edit/[id]" options={{ gestureEnabled: false }} />
         <Stack.Screen name="batch-add" options={{ title: strings.batchAdd.title, gestureEnabled: false }} />
         <Stack.Screen name="card/[id]" options={{ headerShown: false }} />
         <Stack.Protected guard={PROFILES_ENABLED}>
           <Stack.Screen name="profile/[id]" options={{ gestureEnabled: false }} />
           <Stack.Screen name="profile/qr" />
           <Stack.Screen name="emergency-info" options={{ title: strings.emergency.title }} />
         </Stack.Protected>
         <Stack.Screen name="notes" options={{ title: strings.notes.title, headerShown: false }} />
         <Stack.Screen name="note/[id]" options={{ title: strings.notes.editTitle }} />
         <Stack.Screen name="auto-backup" options={{ title: strings.autoBackup.title }} />
         <Stack.Screen name="search" options={{ title: strings.librarySearch.title }} />
         <Stack.Screen name="drive-backup" options={{ title: strings.driveBackup.title }} />
         <Stack.Screen name="settings" options={{ title: strings.settings.title, headerShown: false }} />
         <Stack.Screen name="feedback" options={{ title: strings.feedback.title }} />
         <Stack.Screen name="tip" options={{ title: strings.tip.title, presentation: 'modal' }} />
         <Stack.Screen name="tags" options={{ title: strings.tagsScreen.title }} />
         <Stack.Protected guard={PEOPLE_ENABLED}>
           <Stack.Screen name="people" options={{ title: strings.people.title }} />
         </Stack.Protected>
         <Stack.Screen name="recently-deleted" options={{ title: strings.recentlyDeleted.title }} />
         <Stack.Screen name="export" options={{ title: strings.export.title, presentation: 'modal' }} />
         <Stack.Screen name="import" options={{ title: strings.import.title, presentation: 'modal' }} />
         <Stack.Screen name="verify-backup" options={{ title: strings.verify.title, presentation: 'modal' }} />
         <Stack.Screen name="privacy" options={{ title: strings.privacy.title }} />
       </Stack>
    </LockedApp>
  );
}

function AndroidBack() {
  const pathname = usePathname();
  const router = useRouter();
  const lastHomeBack = useRef(0);
  const current = useRef({ pathname, router });
  current.current = { pathname, router };
  // Registered once, before any screen's own handler: Android asks the newest handler first, so a
  // screen's handler (Documents selection, a document's Show view) always runs before this one.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const { pathname: path, router: nav } = current.current;
      return handleAndroidBack(path, nav.canGoBack(), Date.now(), lastHomeBack, {
        home: () => nav.replace('/'),
        hint: () => ToastAndroid.show(strings.navigation.pressBackAgain, ToastAndroid.SHORT),
        exit: () => BackHandler.exitApp(),
      });
    });
    return () => sub.remove();
  }, []);
  return null;
}

// useApp is only available once boot is ready, so the gate reads it here rather than in RootNavigator.
function LockedApp({ children }: { children: ReactNode }) {
  const { appLock } = useApp();
  return (
    <AppLockGate enabled={appLock}>
      {children}
      <LaunchLinks />
      <ShareInReceiver />
    </AppLockGate>
  );
}

function LaunchLinks() {
  useLaunchLinks();
  return null;
}
