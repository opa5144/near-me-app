import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useNavigation, useRoute, useScrollToTop } from '@react-navigation/native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useAccessibility } from '../context/AccessibilityContext';

// Use the standard tab event while keeping the app's reduced-motion choice.
export function useTabScrollToTop<T extends { scrollTo: (options: { y: number; animated: boolean }) => void }>(ref: RefObject<T | null>) {
  const { reduceMotion } = useAccessibility();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route = useRoute();
  const target = useRef({ scrollToTop: () => {} });
  target.current.scrollToTop = () => ref.current?.scrollTo({ y: 0, animated: !reduceMotion });
  useScrollToTop(target);
  useEffect(() => {
    let parent = navigation.getParent<NavigationProp<ParamListBase> | undefined>();
    while (parent && parent.getState().type !== 'tab') parent = parent.getParent();
    if (!parent) return;
    const tabs = parent as BottomTabNavigationProp<ParamListBase>;
    return tabs.addListener('tabPress', event => {
      const stack = navigation.getState();
      const tabState = tabs.getState();
      // Also reset the retained root scroll position when a nested settings or
      // host screen will be popped by this same tab press.
      if (navigation.isFocused() || stack.type !== 'stack' || stack.routes[0]?.key !== route.key ||
          !tabs.isFocused() || event.target !== tabState.routes[tabState.index].key) return;
      requestAnimationFrame(() => {
        if (!event.defaultPrevented) ref.current?.scrollTo({ y: 0, animated: false });
      });
    });
  }, [navigation, route.key, ref]);
}
