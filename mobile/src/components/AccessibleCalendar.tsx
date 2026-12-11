import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { ActivityIndicator, PanResponder, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Calendar } from 'react-native-calendars';
import type { CalendarProps } from 'react-native-calendars';
import type { CalendarHeaderProps } from 'react-native-calendars/src/calendar/header';
import type { DayProps } from 'react-native-calendars/src/calendar/day';
import { Ionicons } from '@expo/vector-icons';
import { useAccessibility } from '../context/AccessibilityContext';
import { useTheme } from '../context/ThemeContext';
import { localTodayKey } from '../utils/eventDay';
import { AccessibleText } from './AccessibleText';

type DayDate = { year: number; month: number; day: number; timestamp: number; dateString: string };
type DayComponentProps = Omit<DayProps, 'date'> & { date?: DayDate };
type CalendarControls = { previous: () => void; next: () => void };
const CalendarContext = createContext<{
  props: CalendarProps;
  controls: RefObject<CalendarControls | null>;
} | null>(null);
const WEEK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function AccessibleCalendarHeader({ month, addMonth, onPressArrowLeft, onPressArrowRight,
  disableArrowLeft, disableArrowRight, firstDay = 0, hideArrows, hideDayNames,
  displayLoadingIndicator, monthFormat = 'MMMM yyyy', style, onHeaderLayout }: CalendarHeaderProps) {
  const { colors } = useTheme();
  const context = useContext(CalendarContext);
  const previous = () => {
    if (disableArrowLeft) return;
    const move = () => addMonth?.(-1);
    if (onPressArrowLeft) onPressArrowLeft(move, month);
    else move();
  };
  const next = () => {
    if (disableArrowRight) return;
    const move = () => addMonth?.(1);
    if (onPressArrowRight) onPressArrowRight(move, month);
    else move();
  };
  useEffect(() => {
    if (!context) return;
    context.controls.current = { previous, next };
    return () => { context.controls.current = null; };
  });
  const names = Array.from({ length: 7 }, (_, index) => WEEK_DAYS[(index + firstDay) % 7]);
  return <View style={style} onLayout={onHeaderLayout}>
    <View style={styles.monthRow}>
      {!hideArrows && <Pressable accessibilityRole="button" accessibilityLabel="Previous month"
        accessibilityState={{ disabled: disableArrowLeft }} disabled={disableArrowLeft} onPress={previous}
        style={styles.arrow}>
        <Ionicons name="chevron-back" size={24} color={disableArrowLeft ? colors.muted : colors.primary} />
      </Pressable>}
      <AccessibleText accessibilityRole="header" accessibilityLiveRegion="polite"
        style={[styles.monthTitle, { color: colors.text }]}>{month?.toString(monthFormat)}</AccessibleText>
      {displayLoadingIndicator && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading calendar" />}
      {!hideArrows && <Pressable accessibilityRole="button" accessibilityLabel="Next month"
        accessibilityState={{ disabled: disableArrowRight }} disabled={disableArrowRight} onPress={next}
        style={styles.arrow}>
        <Ionicons name="chevron-forward" size={24} color={disableArrowRight ? colors.muted : colors.primary} />
      </Pressable>}
    </View>
    {!hideDayNames && <View style={styles.weekNames} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {names.map(name => <AccessibleText key={name} style={[styles.weekName, { color: colors.muted }]}>{name.slice(0, 2)}</AccessibleText>)}
    </View>}
  </View>;
}

function AccessibleCalendarDay({ date, marking, state, onPress, onLongPress, testID }: DayComponentProps) {
  const { colors } = useTheme();
  const { textScale } = useAccessibility();
  const { fontScale } = useWindowDimensions();
  const calendar = useContext(CalendarContext)?.props;
  if (!date) return null;
  const key = date.dateString;
  const outsideBounds = Boolean((calendar?.minDate && key < calendar.minDate) || (calendar?.maxDate && key > calendar.maxDate));
  const weekday = new Date(date.year, date.month - 1, date.day, 12).getDay();
  // An explicit allowed-day marking can override disabledByDefault, but cannot
  // override bounds. In particular, the library's "today" state is not permission.
  const disabledByDefault = calendar?.disabledByDefault && marking?.disabled !== false;
  const disabledState = typeof marking?.disabled === 'boolean' ? marking.disabled : state === 'disabled';
  const disabled = Boolean(outsideBounds || disabledByDefault || disabledState || marking?.disableTouchEvent ||
    calendar?.disabledByWeekDays?.includes(weekday));
  const selected = !disabled && Boolean(marking?.selected || state === 'selected');
  const today = key === localTodayKey();
  const label = new Date(date.year, date.month - 1, date.day, 12).toLocaleDateString(undefined,
    { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const rowHeight = Math.max(44, Math.ceil(23 * textScale * fontScale + 18));
  return <Pressable testID={testID} accessibilityRole="button"
    accessibilityLabel={`${label}${today ? ', today' : ''}${disabled ? ', unavailable' : ''}`}
    accessibilityState={{ disabled, selected }} disabled={disabled}
    onPress={() => onPress?.(date)} onLongPress={() => onLongPress?.(date)}
    style={[styles.day, { minHeight: rowHeight, backgroundColor: selected ? colors.primary : 'transparent',
      borderColor: selected ? colors.primary : today ? colors.controlBorder : 'transparent' }]}>
    <AccessibleText style={[styles.dayText, { color: selected ? colors.onPrimary : disabled ? colors.muted : colors.text,
      textDecorationLine: disabled ? 'line-through' : 'none', fontWeight: selected ? '800' : '600' }]}>{date.day}</AccessibleText>
    {marking?.marked && <View style={[styles.dot, { backgroundColor: selected ? colors.onPrimary : colors.primary }]} />}
  </Pressable>;
}

// The library fixes its text scale and caches theme styles. Our header/day renderers
// preserve native scaling, app preferences, explicit button paths, and date bounds.
// Swipe navigation is handled here because a custom library header loses its ref.
export function AccessibleCalendar(props: CalendarProps) {
  const { colors } = useTheme();
  const { textScale } = useAccessibility();
  const { fontScale, width } = useWindowDimensions();
  const [availableWidth, setAvailableWidth] = useState(Math.max(0, width - 64));
  const [visibleMonth, setVisibleMonth] = useState(props.current || props.initialDate || localTodayKey());
  const visibleMonthRef = useRef(visibleMonth);
  const [monthVersion, setMonthVersion] = useState(0);
  visibleMonthRef.current = visibleMonth;
  useEffect(() => {
    // Calendar's `current` is only read on mount. Remount for an external month
    // change (such as an advancing minimum), but not for its own navigation.
    if (props.current && props.current.slice(0, 7) !== visibleMonthRef.current.slice(0, 7)) {
      visibleMonthRef.current = props.current;
      setVisibleMonth(props.current);
      setMonthVersion(version => version + 1);
    }
  }, [props.current]);
  const controls = useRef<CalendarControls | null>(null);
  const calendarWidth = Math.max(availableWidth, 7 * Math.max(44, Math.ceil(22 * textScale * fontScale + 12)));
  const overflowing = calendarWidth > availableWidth;
  const gesture = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, value) => Boolean(props.enableSwipeMonths && !overflowing && Math.abs(value.dx) > 40 && Math.abs(value.dx) > Math.abs(value.dy) * 1.5),
    onPanResponderRelease: (_, value) => {
      if (!props.enableSwipeMonths || Math.abs(value.dx) < 50) return;
      if (value.dx > 0) controls.current?.previous();
      else controls.current?.next();
    },
  }), [props.enableSwipeMonths, overflowing]);
  return <CalendarContext.Provider value={{ props, controls }}>
    <View {...gesture.panHandlers} onLayout={event => setAvailableWidth(event.nativeEvent.layout.width)}>
      <ScrollView horizontal nestedScrollEnabled scrollEnabled={overflowing} showsHorizontalScrollIndicator={overflowing}
        contentContainerStyle={{ width: calendarWidth }}>
      <Calendar {...props} key={`${colors.background}-${colors.primary}-${monthVersion}`} current={visibleMonth} style={[props.style, { width: calendarWidth }]}
        enableSwipeMonths={false} customHeader={AccessibleCalendarHeader} dayComponent={AccessibleCalendarDay}
        onMonthChange={date => { setVisibleMonth(date.dateString); props.onMonthChange?.(date); }}
        theme={{ ...props.theme, calendarBackground: colors.surface, textDisabledColor: colors.muted,
          selectedDayTextColor: colors.onPrimary, selectedDayBackgroundColor: colors.primary }} />
      </ScrollView>
    </View>
  </CalendarContext.Provider>;
}

const styles = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 },
  monthTitle: { flex: 1, fontSize: 18, fontWeight: '800', textAlign: 'center', paddingVertical: 6, flexShrink: 1 },
  arrow: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  weekNames: { flexDirection: 'row', marginTop: 6, marginBottom: 4 },
  weekName: { flex: 1, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  day: { width: '100%', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 9, paddingVertical: 7 },
  dayText: { fontSize: 16, textAlign: 'center' },
  dot: { height: 4, width: 4, borderRadius: 2, marginTop: 2 },
});
