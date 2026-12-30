import { type ReactNode, useId } from 'react';

export const INPUT = 'min-h-10 w-full rounded-card border border-control bg-sheet px-3 py-1.5';
export const RADIO = 'size-4.5 shrink-0 accent-accent-strong';

/** A label, an optional hint and the control they belong to. */
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="mb-4">
      <label htmlFor={id} className="block">
        {label}
      </label>
      {hint && <p className="mb-1 text-sm text-soft">{hint}</p>}
      {children(id)}
    </div>
  );
}

interface TextProps {
  label: string;
  hint?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  rows?: number;
  minLength?: number;
  autoComplete?: string;
  required?: boolean;
}

/** One line, or several when `rows` is given. */
export const TextField = ({
  label,
  hint,
  onChange,
  rows,
  type,
  required = true,
  ...rest
}: TextProps) => (
  <Field label={label} hint={hint}>
    {(id) =>
      rows ? (
        <textarea
          id={id}
          className={INPUT}
          rows={rows}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          {...rest}
        />
      ) : (
        <input
          id={id}
          className={INPUT}
          type={type}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          {...rest}
        />
      )
    }
  </Field>
);
