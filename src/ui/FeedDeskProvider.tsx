import { useEffect, useMemo, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  I18nManager,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native';
import type { FeedDeskClient } from '../core/client';
import type { Route } from '../core/navigator';
import { FeedDesk } from '../FeedDesk';
import { InboxBanner } from './InboxBanner';
import { direction, FeedDeskUiContext, useObservable, useUi, type FeedDeskUi, type ScreenshotTarget } from './context';
import { IconButton, Txt } from './primitives';
import { BoardDetail } from './screens/Board';
import { ChatThread } from './screens/Chat';
import { FeedbackForm } from './screens/FeedbackForm';
import { MyFeedbackList, MyFeedbackView } from './screens/MyFeedback';
import { HomeContent, Tabs } from './screens/Home';
import { SurveyScreen } from './screens/Survey';
import { OfferScreen } from './screens/Offer';
import { clientTheme } from './theme';

export interface FeedDeskProviderProps {
  children?: ReactNode;
  client?: FeedDeskClient;
}

export function FeedDeskProvider(props: FeedDeskProviderProps) {
  useObservable(FeedDesk.current);
  const client = props.client ?? FeedDesk.current.value;
  const root = useRef<ComponentRef<typeof View>>(null);
  return (
    <View style={styles.fill}>
      <View ref={root} collapsable={false} style={styles.fill}>
        {props.children}
      </View>
      {client ? <Host client={client} root={root} /> : null}
    </View>
  );
}

function useScreenshot(client: FeedDeskClient, root: RefObject<ComponentRef<typeof View> | null>): ScreenshotTarget {
  return useMemo(
    () => ({
      capture: async () => {
        const shot = client.config.viewShot;
        if (!shot || !root.current) return null;
        const uri = await shot.captureRef(root.current, { format: 'jpg', quality: 0.8, result: 'tmpfile' });
        const size = await new Promise<{ width: number; height: number }>((resolve) =>
          Image.getSize(
            uri,
            (width, height) => resolve({ width, height }),
            () => resolve({ width: 0, height: 0 }),
          ),
        );
        return { uri, ...size };
      },
    }),
    [client, root],
  );
}

function Host({ client, root }: { client: FeedDeskClient; root: RefObject<ComponentRef<typeof View> | null> }) {
  useObservable(client.navigator);
  useObservable(client.session.config);
  useObservable(client.translator);
  const scheme = useColorScheme();
  const screenshot = useScreenshot(client, root);
  const mode = client.themeMode;
  const dark = mode === 'dark' || (mode === 'auto' && scheme === 'dark');
  const translator = client.translator.value;
  const remote = client.remoteConfig;
  const ui: FeedDeskUi = useMemo(
    () => ({ client, t: translator.t, theme: clientTheme(dark, client), dir: direction(translator.rtl, I18nManager.isRTL), screenshot }),
    [client, translator, dark, remote, screenshot],
  );

  useEffect(() => client.attachPresenter(), [client]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') client.onForeground();
      else if (state === 'background') client.onBackground();
    });
    return () => sub.remove();
  }, [client]);

  const shakeOn = client.shakeEnabled && Boolean(client.config.shake);
  useEffect(() => {
    if (!shakeOn || !client.config.shake) return;
    return client.config.shake.subscribe(() => {
      if (!client.navigator.visible) client.show();
    });
  }, [client, shakeOn]);

  useEffect(() => {
    if (!client.navigator.visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeOrBack(client, false);
      return true;
    });
    return () => sub.remove();
  }, [client, client.navigator.visible]);

  return (
    <FeedDeskUiContext.Provider value={ui}>
      {client.navigator.visible ? <Sheet /> : client.config.inboxBanner === false ? null : <InboxBanner />}
    </FeedDeskUiContext.Provider>
  );
}

function closeOrBack(client: FeedDeskClient, close: boolean): void {
  const top = client.navigator.top;
  if (top?.name === 'survey') return client.survey.close();
  if (top?.name === 'offer') {
    void client.offers.dismissed(top.offer);
    return client.navigator.close();
  }
  if (close) client.navigator.close();
  else client.navigator.back();
}

function titleFor(client: FeedDeskClient, route: Route, t: (k: string) => string): string {
  switch (route.name) {
    case 'home':
      return t(`tab.${client.chromeFor(route.tab).title}`);
    case 'feedback':
      return t('tab.feedback');
    case 'boardItem':
      return t('board.title');
    case 'myFeedback':
    case 'feedbackDetail':
      return t('myFeedback.title');
    case 'thread':
      return t('chat.title');
    case 'survey':
    case 'offer':
      return '';
  }
}

function Sheet() {
  const { client, t, theme, dir } = useUi();
  const slide = useRef(new Animated.Value(0)).current;
  const route = client.navigator.top;

  useEffect(() => {
    Animated.timing(slide, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [slide]);

  if (!route) return null;
  const canGoBack = client.navigator.stack.length > 1 && route.name !== 'survey' && route.name !== 'offer';
  const fixed = route.name === 'thread';
  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [600, 0] });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.backdrop, opacity: slide }]}>
        <Pressable style={styles.fill} accessibilityRole="button" accessibilityLabel={t('action.close')} onPress={() => closeOrBack(client, true)} />
      </Animated.View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.kav} pointerEvents="box-none">
        <Animated.View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: theme.background, borderTopLeftRadius: theme.radius(22), borderTopRightRadius: theme.radius(22), transform: [{ translateY }] }]}>
          <View style={[styles.grabber, { backgroundColor: theme.border }]} />
          <View style={[styles.header, { flexDirection: dir.row }]}>
            {canGoBack ? <IconButton glyph={dir.rtl ? '›' : '‹'} size={30} label={t('action.back')} onPress={() => client.navigator.back()} /> : <View style={styles.headerSide} />}
            <View style={styles.headerTitle}>
              <Txt variant="heading" center numberOfLines={1}>
                {titleFor(client, route, t)}
              </Txt>
            </View>
            <IconButton glyph="✕" size={18} label={t('action.close')} onPress={() => closeOrBack(client, true)} color={theme.textMuted} />
          </View>
          {route.name === 'home' ? <Tabs tab={route.tab} /> : null}
          {fixed ? (
            <View style={styles.fixed}>
              <RouteView route={route} />
            </View>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
              <RouteView route={route} />
              <Txt variant="caption" muted center style={styles.powered}>
                {t('poweredBy')}
              </Txt>
            </ScrollView>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

function RouteView({ route }: { route: Route }) {
  const { client } = useUi();
  switch (route.name) {
    case 'home':
      return <HomeContent tab={route.tab} />;
    case 'feedback':
      return <FeedbackForm key={route.type} type={route.type} onDone={() => client.navigator.close()} />;
    case 'boardItem':
      return <BoardDetail id={route.id} />;
    case 'myFeedback':
      return <MyFeedbackList onOpen={(id) => client.navigator.push({ name: 'feedbackDetail', id })} />;
    case 'feedbackDetail':
      return <MyFeedbackView id={route.id} />;
    case 'thread':
      return (
        <ChatThread
          key={route.conversationId ?? 'new'}
          conversationId={route.conversationId}
          onCreated={(id) => client.navigator.replaceTop({ name: 'thread', conversationId: id })}
        />
      );
    case 'survey':
      return <SurveyScreen />;
    case 'offer':
      return <OfferScreen offer={route.offer} />;
  }
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  kav: { flex: 1, justifyContent: 'flex-end' },
  sheet: { height: '92%', overflow: 'hidden', paddingBottom: Platform.OS === 'ios' ? 24 : 8 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 8 },
  header: { alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6 },
  headerSide: { width: 36 },
  headerTitle: { flex: 1 },
  scroll: { padding: 16, gap: 12 },
  fixed: { flex: 1, paddingHorizontal: 16, paddingBottom: 8 },
  powered: { marginTop: 12 },
});
