import React, { useEffect, useRef, useState } from 'react';

interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  integer?: boolean;
}

export const NumberInput: React.FC<NumberInputProps> = ({
  value,
  onChange,
  min,
  max,
  integer = false,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);
  // blur() срабатывает до перерисовки, поэтому об отмене сообщаем через ref.
  const cancelled = useRef(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  const commit = () => {
    const normalized = text.trim().replace(',', '.');
    if (normalized === '' || normalized === '-' || normalized === '.') {
      setText(String(value));
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    let next = integer ? Math.round(parsed) : parsed;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    setText(String(next));
    if (next !== value) {
      onChange(next);
    }
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => {
        setFocused(false);
        if (cancelled.current) {
          cancelled.current = false;
          setText(String(value));
        } else {
          commit();
        }
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          cancelled.current = true;
          (e.currentTarget as HTMLInputElement).blur();
        }
        onKeyDown?.(e);
      }}
    />
  );
};
