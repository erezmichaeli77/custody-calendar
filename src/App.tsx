import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect } from 'react';
import { BottomNav, Toasts } from './components/Chrome';
import { SheetHost } from './components/Sheets';
import * as api from './lib/api';
import { todayKey } from './lib/dates';
import { applySystemBars } from './lib/native';
import { useStore } from './lib/store';
import { reconcileCustody } from './lib/googleSync';
import { invalidateDeviceEvents } from './lib/useDeviceEvents';
import { AgendaScreen } from './screens/AgendaScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LogScreen } from './screens/LogScreen';
import { MonthScreen } from './screens/MonthScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { YearScreen } from './screens/YearScreen';

function useTheme() {
  const theme = useStore((s) => s.prefs.theme);
  const homeOpen = useStore((s) => s.homeOpen);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      // the home page is always navy: light status-bar icons while it shows
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', homeOpen ? '#0E1734' : dark ? '#0B1024' : '#F4F6FB');
      applySystemBars(homeOpen || dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme, homeOpen]);
}

/** Marks the page as scrolled so the solid top bar can show its divider. */
function useScrolledFlag() {
  useEffect(() => {
    let on = false;
    const update = () => {
      const next = window.scrollY > 4;
      if (next !== on) {
        on = next;
        document.documentElement.dataset.scrolled = next ? '1' : '0';
      }
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
}

/** Data loading, realtime, resume/online handling, midnight roll-over. */
function useLifecycle() {
  useEffect(() => {
    const s = useStore.getState;
    let debounce: number | undefined;
    const soon = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => s().refresh(true), 350);
    };

    s().refresh();
    api.subscribe(soon, (ok) => useStore.setState({ live: ok }));

    // Restore the editor session (if the checkbox is on)
    (async () => {
      const session = await api.currentSession();
      if (!session) {
        if (s().prefs.editorMode) s().setPrefs({ editorMode: false });
        return;
      }
      try {
        const who = await api.whoAmI();
        s().setEditor(who.email, who.is_editor);
        if (who.is_editor) s().refresh(true); // editor-only events need the session
        if (!who.is_editor) s().setPrefs({ editorMode: false });
      } catch {
        // Offline: trust the stored session until we can verify.
        s().setEditor(session.user.email ?? null, s().prefs.editorMode);
      }
    })();

    const tick = window.setInterval(() => {
      const t = todayKey();
      if (t !== s().today) s().setToday(t);
    }, 30_000);

    const subs: Promise<{ remove: () => Promise<void> }>[] = [];
    subs.push(
      CapApp.addListener('resume', () => {
        s().setToday(todayKey());
        s().refresh(true);
        api.subscribe(soon, (ok) => useStore.setState({ live: ok }));
        invalidateDeviceEvents();
      }),
    );
    subs.push(
      CapApp.addListener('backButton', () => {
        const st = s();
        if (st.sheets.length) st.closeSheet();
        else if (st.homeOpen) CapApp.minimizeApp();
        else if (st.selecting) st.setSelecting(false);
        else if (st.tab !== 'month') st.setTab('month');
        // back from the month returns to the home page (when it's on)
        else if (st.prefs.homePage) st.setHomeOpen(true);
        else CapApp.minimizeApp();
      }),
    );
    subs.push(
      Network.addListener('networkStatusChange', (n) => {
        if (n.connected) {
          s().refresh(true);
          api.subscribe(soon, (ok) => useStore.setState({ live: ok }));
        } else useStore.setState({ status: 'offline', statusText: 'לא מחובר — מוצג מידע שמור', live: false });
      }),
    );

    // Keep the custody stretches in Google in step with every change
    // (made here, from the log's revert, or arriving via realtime).
    let custodyTimer: number | undefined;
    let lastOverrides = s().overrides;
    const unsubOverrides = useStore.subscribe((st) => {
      if (st.overrides === lastOverrides) return;
      lastOverrides = st.overrides;
      window.clearTimeout(custodyTimer);
      custodyTimer = window.setTimeout(() => {
        const g = s().prefs.googleSync;
        if (s().isEditor && s().prefs.editorMode && g.enabled && g.custody) reconcileCustody().catch(() => {});
      }, 3000);
    });

    SplashScreen.hide().catch(() => {});

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(custodyTimer);
      unsubOverrides();
      api.unsubscribe();
      subs.forEach((p) => p.then((h) => h.remove()));
    };
  }, []);
}

export default function App() {
  useTheme();
  useLifecycle();
  useScrolledFlag();
  const tab = useStore((s) => s.tab);
  const homeOpen = useStore((s) => s.homeOpen);
  const canEdit = useStore((s) => s.prefs.editorMode && s.isEditor);

  useEffect(() => {
    if (tab === 'log' && !canEdit) useStore.getState().setTab('settings');
  }, [tab, canEdit]);

  return (
    <MotionConfig reducedMotion="user">
      <div className={`app ${canEdit ? 'is-editor' : ''}`}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.main key={tab} className="main" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
            {tab === 'month' && <MonthScreen />}
            {tab === 'agenda' && <AgendaScreen />}
            {tab === 'year' && <YearScreen />}
            {tab === 'log' && <LogScreen />}
            {tab === 'settings' && <SettingsScreen />}
          </motion.main>
        </AnimatePresence>
        <BottomNav />
        {/* no fade-in when the app opens on it (the calendar must not show through); fades only when coming back */}
        <AnimatePresence initial={false}>{homeOpen && <HomeScreen key="home" />}</AnimatePresence>
        <SheetHost />
        <Toasts />
      </div>
    </MotionConfig>
  );
}
