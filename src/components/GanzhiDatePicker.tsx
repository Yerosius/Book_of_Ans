import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, X } from 'lucide-react';
import {
  formatDateOnlyByCalendar,
  formatGanzhiDayLabel,
  formatGanzhiMonthLabel,
  formatGanzhiYearLabel,
  formatIsoDateTooltip,
  getDaysInMonth,
  type CalendarDateFormat,
} from '../utils/oracle';

interface GanzhiDatePickerProps {
  value: string;
  onChange: (nextIsoDate: string) => void;
  placeholder: string;
  ariaLabel: string;
  calendarFormat?: CalendarDateFormat;
  testId?: string;
  align?: 'left' | 'right';
}

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const maxDay = getDaysInMonth(year, month);
  return { year, month, day: Math.min(day, maxDay) };
}

function toIsoDate(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

type OpenPart = 'year' | 'month' | 'day' | null;

/**
 * Custom archival Year / Month / Day dropdown picker displaying Ganzhi stem-branch
 * labels paired with parenthesized uppercase Chinese Gregorian numerals.
 * Replaces native OS `<input type="date">` calendars to keep the book aesthetic cohesive.
 */
export function GanzhiDatePicker({
  value,
  onChange,
  placeholder,
  ariaLabel,
  calendarFormat = 'ganzhi',
  testId,
  align = 'left',
}: GanzhiDatePickerProps) {
  const today = useMemo(() => {
    const now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
    };
  }, []);

  const parsed = useMemo(() => parseIsoDate(value), [value]);
  const [isOpen, setIsOpen] = useState(false);
  const [openPart, setOpenPart] = useState<OpenPart>(null);
  const [draftYear, setDraftYear] = useState<number>(parsed?.year ?? today.year);
  const [draftMonth, setDraftMonth] = useState<number>(parsed?.month ?? today.month);
  const [draftDay, setDraftDay] = useState<number>(parsed?.day ?? today.day);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (parsed) {
      setDraftYear(parsed.year);
      setDraftMonth(parsed.month);
      setDraftDay(parsed.day);
    }
  }, [parsed]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
        setOpenPart(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (openPart) {
          setOpenPart(null);
        } else {
          setIsOpen(false);
        }
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, openPart]);

  const yearOptions = useMemo(() => {
    const currentYear = today.year;
    const minYear = Math.min(2020, draftYear - 2, currentYear - 10);
    const maxYear = Math.max(currentYear + 1, draftYear + 1);
    const list: Array<{ value: number; label: string }> = [];
    for (let y = maxYear; y >= minYear; y -= 1) {
      list.push({ value: y, label: formatGanzhiYearLabel(y, draftMonth, draftDay) });
    }
    return list;
  }, [draftDay, draftMonth, draftYear, today.year]);

  const monthOptions = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      return { value: m, label: formatGanzhiMonthLabel(draftYear, m, draftDay) };
    });
  }, [draftDay, draftYear]);

  const dayOptions = useMemo(() => {
    const count = getDaysInMonth(draftYear, draftMonth);
    return Array.from({ length: count }, (_, idx) => {
      const d = idx + 1;
      return { value: d, label: formatGanzhiDayLabel(draftYear, draftMonth, d) };
    });
  }, [draftYear, draftMonth]);

  const commitDate = (year: number, month: number, day: number) => {
    const safeDay = Math.max(1, Math.min(day, getDaysInMonth(year, month)));
    setDraftYear(year);
    setDraftMonth(month);
    setDraftDay(safeDay);
    onChange(toIsoDate(year, month, safeDay));
  };

  const triggerText = useMemo(() => {
    if (!parsed) return placeholder;
    const midday = new Date(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0).getTime();
    return formatDateOnlyByCalendar(midday, calendarFormat);
  }, [calendarFormat, parsed, placeholder]);

  const triggerTooltip = useMemo(() => {
    if (!parsed) return ariaLabel;
    return formatIsoDateTooltip(value, calendarFormat);
  }, [ariaLabel, calendarFormat, parsed, value]);

  const partLabelClass =
    'flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg border border-[#231d17]/16 bg-[#fbf8f1] px-2 py-1 text-left text-[11px] text-[#231d17] transition-colors hover:border-[#8d6833]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:border-[#d7b982]/22 dark:bg-[#10151f] dark:text-[#f2ede2] dark:hover:border-[#d7b982]/55 dark:focus-visible:ring-[#d7b982]';

  const dropdownListClass =
    'paper-scroll archival-popover-surface absolute top-full right-0 left-0 z-50 mt-1 max-h-40 overflow-y-auto rounded-lg border p-1 shadow-lg';

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          data-testid={testId}
          aria-label={ariaLabel}
          aria-expanded={isOpen}
          data-tooltip={triggerTooltip}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setIsOpen((prev) => {
              const next = !prev;
              if (!next) setOpenPart(null);
              return next;
            });
          }}
          className={`flex h-7 min-w-0 flex-1 cursor-pointer items-center justify-between gap-1 rounded-lg border px-2 text-[10.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] ${
            parsed
              ? 'border-[#8d6833]/40 bg-[#fbf8f1] text-[#231d17] dark:border-[#d7b982]/36 dark:bg-[#10151f] dark:text-[#f2ede2]'
              : 'border-[#231d17]/18 bg-[#fbf8f1] text-[#7c7060] dark:border-[#d7b982]/22 dark:bg-[#10151f] dark:text-[#98a2b4]'
          }`}
        >
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <Calendar className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
            <span className="truncate">{triggerText}</span>
          </span>
          <ChevronDown
            className={`h-3 w-3 shrink-0 opacity-65 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {parsed ? (
          <button
            type="button"
            aria-label={`清除${ariaLabel}`}
            data-tooltip="清除"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('');
              setOpenPart(null);
            }}
            className="inline-flex h-6 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#7c7060] transition-colors hover:bg-[#8d6833]/12 hover:text-[#231d17] dark:text-[#98a2b4] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {isOpen ? (
        <div
          role="dialog"
          aria-label={`选择${ariaLabel}`}
          data-testid={testId ? `${testId}-popover` : undefined}
          className={`archival-popover-surface absolute top-full z-50 mt-1.5 flex w-[238px] flex-col gap-2 rounded-xl border p-2.5 shadow-xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {/* Year custom dropdown */}
          <div className="relative">
            <span className="mb-0.5 block text-[10px] tracking-widest text-[#7c7060] dark:text-[#98a2b4]">
              年
            </span>
            <button
              type="button"
              data-testid={testId ? `${testId}-year` : undefined}
              aria-expanded={openPart === 'year'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setOpenPart((p) => (p === 'year' ? null : 'year'))}
              className={partLabelClass}
            >
              <span className="truncate">{formatGanzhiYearLabel(draftYear, draftMonth, draftDay)}</span>
              <ChevronDown
                className={`h-3 w-3 shrink-0 opacity-65 transition-transform ${openPart === 'year' ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {openPart === 'year' ? (
              <div role="listbox" aria-label="选择年份" className={dropdownListClass}>
                {yearOptions.map((opt) => {
                  const selected = opt.value === draftYear;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        commitDate(opt.value, draftMonth, draftDay);
                        setOpenPart(null);
                      }}
                      className={`w-full cursor-pointer rounded-md px-2 py-1 text-left text-[11px] transition-colors ${
                        selected
                          ? 'archival-chip-active font-medium'
                          : 'text-[#3b2f23] hover:bg-[#8d6833]/10 dark:text-[#e6dcc8] dark:hover:bg-[#d7b982]/12'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Month custom dropdown */}
          <div className="relative">
            <span className="mb-0.5 block text-[10px] tracking-widest text-[#7c7060] dark:text-[#98a2b4]">
              月
            </span>
            <button
              type="button"
              data-testid={testId ? `${testId}-month` : undefined}
              aria-expanded={openPart === 'month'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setOpenPart((p) => (p === 'month' ? null : 'month'))}
              className={partLabelClass}
            >
              <span className="truncate">{formatGanzhiMonthLabel(draftYear, draftMonth, draftDay)}</span>
              <ChevronDown
                className={`h-3 w-3 shrink-0 opacity-65 transition-transform ${openPart === 'month' ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {openPart === 'month' ? (
              <div role="listbox" aria-label="选择月份" className={dropdownListClass}>
                {monthOptions.map((opt) => {
                  const selected = opt.value === draftMonth;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        commitDate(draftYear, opt.value, draftDay);
                        setOpenPart(null);
                      }}
                      className={`w-full cursor-pointer rounded-md px-2 py-1 text-left text-[11px] transition-colors ${
                        selected
                          ? 'archival-chip-active font-medium'
                          : 'text-[#3b2f23] hover:bg-[#8d6833]/10 dark:text-[#e6dcc8] dark:hover:bg-[#d7b982]/12'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Day custom dropdown */}
          <div className="relative">
            <span className="mb-0.5 block text-[10px] tracking-widest text-[#7c7060] dark:text-[#98a2b4]">
              日
            </span>
            <button
              type="button"
              data-testid={testId ? `${testId}-day` : undefined}
              aria-expanded={openPart === 'day'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setOpenPart((p) => (p === 'day' ? null : 'day'))}
              className={partLabelClass}
            >
              <span className="truncate">{formatGanzhiDayLabel(draftYear, draftMonth, draftDay)}</span>
              <ChevronDown
                className={`h-3 w-3 shrink-0 opacity-65 transition-transform ${openPart === 'day' ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {openPart === 'day' ? (
              <div role="listbox" aria-label="选择日期" className={dropdownListClass}>
                {dayOptions.map((opt) => {
                  const selected = opt.value === draftDay;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        commitDate(draftYear, draftMonth, opt.value);
                        setOpenPart(null);
                      }}
                      className={`w-full cursor-pointer rounded-md px-2 py-1 text-left text-[11px] transition-colors ${
                        selected
                          ? 'archival-chip-active font-medium'
                          : 'text-[#3b2f23] hover:bg-[#8d6833]/10 dark:text-[#e6dcc8] dark:hover:bg-[#d7b982]/12'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[#231d17]/10 pt-2 dark:border-[#d7b982]/14">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                commitDate(today.year, today.month, today.day);
                setOpenPart(null);
              }}
              className="cursor-pointer rounded-md px-2 py-0.5 text-[10.5px] text-[#785624] transition-colors hover:bg-[#8d6833]/12 dark:text-[#d7b982] dark:hover:bg-[#d7b982]/14"
            >
              今日
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                commitDate(draftYear, draftMonth, draftDay);
                setOpenPart(null);
                setIsOpen(false);
              }}
              className="archival-btn-active cursor-pointer rounded-md px-2.5 py-0.5 text-[10.5px] font-medium"
            >
              确定
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
