import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { useStore } from './store';

const native = Capacitor.isNativePlatform();

function enabled() {
  return native && useStore.getState().prefs.haptics;
}

export const haptic = {
  tap: () => enabled() && Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}),
  select: () => enabled() && Haptics.selectionChanged().catch(() => {}),
  success: () => enabled() && Haptics.notification({ type: NotificationType.Success }).catch(() => {}),
  error: () => enabled() && Haptics.notification({ type: NotificationType.Error }).catch(() => {}),
};

/** Dark system-bar icons on light theme and vice-versa. */
export function applySystemBars(dark: boolean) {
  if (!native) return;
  SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}
