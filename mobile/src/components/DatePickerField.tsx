import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, TouchableOpacity, useWindowDimensions } from 'react-native';
import { AccessibleText as Text } from './AccessibleText';
import { AccessibleCalendar } from './AccessibleCalendar';
import { useAccessibility } from '../context/AccessibilityContext';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { AppText } from './AppText';
import { FieldError } from './FieldError';
import { SelectionOverlay } from './SelectionOverlay';
import { formatCalendarDate, parseDisplayDate } from '../utils/dateFormat';
import { localTodayKey } from '../utils/eventDay';

interface DatePickerFieldProps {
  label: string;
  date: string;
  onDateChange: (date: string) => void;
  minimumDate?: string;
  maximumDate?: string;
  // When provided, every other calendar day is disabled, including touch input.
  allowedDates?: string[];
  clearable?: boolean;
  emptyLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  error?: string | null;
  onBlur?: (date: string) => void;
  disabled?: boolean;
  hideField?: boolean;
}

export function DatePickerField({ label, date, onDateChange, minimumDate, maximumDate, allowedDates, clearable = false, emptyLabel = 'Select a date', open, onOpenChange, error, onBlur, disabled = false, hideField = false }: DatePickerFieldProps) {
  const { colors } = useTheme();
  const { textScale } = useAccessibility();
  const { fontScale } = useWindowDimensions();
  const [internalOpen, setInternalOpen] = useState(false);
  const visible = open ?? internalOpen;
  const [draft, setDraft] = useState(date);
  const [calendarMonth, setCalendarMonth] = useState(date || maximumDate || minimumDate || localTodayKey());
  const [choosingYear, setChoosingYear] = useState(false);
  const [calendarVersion, setCalendarVersion] = useState(0);
  const withinBounds = (day: string) => parseDisplayDate(formatCalendarDate(day)) === day &&
    (!minimumDate || day >= minimumDate) && (!maximumDate || day <= maximumDate);
  // A marked allowed date must never re-enable a day outside the field's range.
  const allowed = allowedDates === undefined ? null : new Set(allowedDates.filter(withinBounds));
  const dayAllowed = (day: string) => withinBounds(day) && (!allowed || allowed.has(day));
  const wasOpen = useRef(false);
  useEffect(() => {
    if (visible && !wasOpen.current) {
      let initial = date;
      if (allowedDates !== undefined) {
        const validDays = allowedDates.filter(withinBounds).sort();
        initial = validDays.includes(date) ? date : validDays[0] || '';
      } else if (date) {
        // Existing form values can age out of a moving minimum or maximum.
        // Clamp the temporary selection; Cancel still retains the saved value.
        if (minimumDate && initial < minimumDate) initial = minimumDate;
        if (maximumDate && initial > maximumDate) initial = maximumDate;
        if (!withinBounds(initial)) initial = '';
      }
      setDraft(initial);
      setCalendarMonth(initial || maximumDate || minimumDate || localTodayKey());
      setChoosingYear(false);
      setCalendarVersion(version => version + 1);
    } else if (visible && minimumDate && calendarMonth.slice(0, 7) < minimumDate.slice(0, 7)) {
      // A moving minimum can advance to a new month while the picker is open.
      setCalendarMonth(minimumDate);
      setCalendarVersion(version => version + 1);
    }
    wasOpen.current = visible;
  }, [visible, date, maximumDate, minimumDate, allowedDates]);

  const setVisible = (value: boolean) => { setInternalOpen(value); onOpenChange?.(value); };
  const cancel = () => { setVisible(false); onBlur?.(date); };
  // Optional form dates (such as DOB) may be cleared. Event-day pickers require
  // a real allowed day, even when their current list of allowed dates is empty.
  const canConfirm = draft ? dayAllowed(draft) : clearable && allowed === null;
  const done = () => {
    if (disabled || choosingYear || !canConfirm) return;
    setVisible(false); onDateChange(draft); onBlur?.(draft);
  };
  const markedDates: Record<string, { disabled?: boolean; disableTouchEvent?: boolean; selected?: boolean; selectedColor?: string }> =
    Object.fromEntries([...(allowed || [])].map(day => [day, { disabled: false, disableTouchEvent: false }]));
  if (draft && dayAllowed(draft)) markedDates[draft] = { ...markedDates[draft], selected: true, selectedColor: colors.primary };
  const firstYear = minimumDate ? Number(minimumDate.slice(0, 4)) : new Date().getFullYear() - 120;
  const lastYear = maximumDate ? Number(maximumDate.slice(0, 4)) : Math.max(new Date().getFullYear() + 20, Number(calendarMonth.slice(0, 4)));
  const years = Array.from({ length: Math.max(0, lastYear - firstYear + 1) }, (_, index) => lastYear - index);

  return (
    <View style={hideField ? undefined : styles.formGroup}>
      {!hideField && <><AppText style={[styles.fieldLabel, { color: colors.text }]}>{label}</AppText>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label}: ${date ? formatCalendarDate(date) : emptyLabel}`} accessibilityState={{ expanded: visible, disabled }}
        style={[styles.fieldInputButton, { backgroundColor: colors.surface, borderColor: colors.border }, disabled && styles.disabled]}
        onPress={() => { setDraft(date); setVisible(true); }} disabled={disabled} activeOpacity={0.8}>
        <Ionicons name="calendar-outline" size={17} color={colors.primary} />
        <AppText style={[styles.fieldInputText, { color: date ? colors.text : colors.muted }]}>{date ? formatCalendarDate(date) : emptyLabel}</AppText>
        <Ionicons name="chevron-down" size={15} color={colors.muted} />
      </TouchableOpacity>
      <FieldError message={error} />
      </>}
      <SelectionOverlay visible={visible && !disabled} title={label.replace(/\*$/, '')} onCancel={cancel} onDone={done} doneDisabled={choosingYear || !canConfirm}>
        <TouchableOpacity accessibilityRole="button" onPress={() => setChoosingYear(value => !value)} style={styles.yearButton}>
          <AppText style={{ color: colors.primary, fontWeight: '700' }}>{choosingYear ? 'Back to calendar' : `Choose year (${calendarMonth.slice(0, 4)})`}</AppText>
        </TouchableOpacity>
        {choosingYear ? <View style={styles.yearGrid}>
          {years.map(year => <TouchableOpacity key={year} accessibilityRole="button" accessibilityLabel={`Year ${year}`}
            accessibilityState={{ selected: Number(calendarMonth.slice(0, 4)) === year }}
            onPress={() => {
              let month = `${year}-${calendarMonth.slice(5, 7)}-01`;
              if (minimumDate && month < minimumDate) month = minimumDate;
              if (maximumDate && month > maximumDate) month = maximumDate;
              setCalendarMonth(month);
              setCalendarVersion(version => version + 1);
              setChoosingYear(false);
            }} style={[styles.yearChoice, { borderColor: colors.controlBorder, minWidth: 62 * textScale * fontScale }]}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>{year}</Text>
          </TouchableOpacity>)}
        </View> : <AccessibleCalendar key={calendarVersion} current={calendarMonth} minDate={minimumDate} maxDate={maximumDate}
          hideExtraDays enableSwipeMonths
          disableArrowLeft={Boolean(minimumDate && calendarMonth.slice(0, 7) <= minimumDate.slice(0, 7))}
          disableArrowRight={Boolean(maximumDate && calendarMonth.slice(0, 7) >= maximumDate.slice(0, 7))}
          onPressArrowLeft={(previousMonth, visibleMonth) => {
            const month = visibleMonth?.toString('yyyy-MM') || calendarMonth.slice(0, 7);
            // Swipe and accessibility navigation use this callback directly,
            // so disabling the arrow alone would not enforce the boundary.
            if (!disabled && (!minimumDate || month > minimumDate.slice(0, 7))) previousMonth();
          }}
          disabledByDefault={allowed !== null} disableAllTouchEventsForDisabledDays
          onMonthChange={(month: { dateString: string }) => setCalendarMonth(month.dateString)}
          onDayPress={(day: { dateString: string }) => { if (!disabled && dayAllowed(day.dateString)) setDraft(day.dateString); }}
          markedDates={markedDates} />}
        {clearable && <TouchableOpacity accessibilityRole="button" onPress={() => setDraft('')} style={styles.clearButton}>
          <AppText style={{ color: colors.primary, fontWeight: '700' }}>Clear date</AppText>
        </TouchableOpacity>}
        <FieldError message={error} />
      </SelectionOverlay>
    </View>
  );
}

const styles = StyleSheet.create({
  formGroup: { marginBottom: 14 },
  fieldLabel: { fontSize: 11, fontWeight: '800', marginBottom: 6 },
  fieldInputButton: { minHeight: 46, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  fieldInputText: { flex: 1, fontSize: 12, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  clearButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  yearButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  yearGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  yearChoice: { flexGrow: 1, flexBasis: '22%', minHeight: 44, padding: 8, borderWidth: 1, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
});
