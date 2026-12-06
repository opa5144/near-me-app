import { DatePickerField } from './DatePickerField';

type Props = {
  label: string;
  date: string;
  onDateChange: (date: string) => void;
  allowedDates?: string[];
  minimumDate?: string;
  error?: string | null;
  disabled?: boolean;
  emptyLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideField?: boolean;
};

// Shared calendar behavior for the user's day view and a friend's schedule.
// The underlying picker owns a temporary selection until Done is pressed.
export function EventDayPicker(props: Props) {
  return <DatePickerField {...props} />;
}
