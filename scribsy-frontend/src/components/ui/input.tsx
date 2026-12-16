import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  className = '',
  id,
  ...props
}) => {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  return (
    <div className="space-y-2">
      {label && (
        <label htmlFor={fieldId} className="block text-sm font-medium" style={{ color: 'var(--foreground)' }}>
          {label}
        </label>
      )}
      <input
        className={`input w-full px-3 py-2 shadow-sm ${
          error ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''
        } ${className}`}
        id={fieldId}
        aria-invalid={!!error}
        aria-describedby={error ? fieldId + '-error' : undefined}
        {...props}
      />
      {error && (
        <p role="alert" id={fieldId + "-error"} className="text-sm text-destructive">{error}</p>
      )}
    </div>
  );
};

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea: React.FC<TextareaProps> = ({
  label,
  error,
  className = '',
  id,
  ...props
}) => {
  const generatedId = React.useId();
  const fieldId = id ?? generatedId;
  return (
    <div className="space-y-2">
      {label && (
        <label htmlFor={fieldId} className="block text-sm font-medium" style={{ color: 'var(--foreground)' }}>
          {label}
        </label>
      )}
      <textarea
        className={`input w-full px-3 py-2 shadow-sm resize-none ${
          error ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''
        } ${className}`}
        id={fieldId}
        aria-invalid={!!error}
        aria-describedby={error ? fieldId + '-error' : undefined}
        {...props}
      />
      {error && (
        <p role="alert" id={fieldId + "-error"} className="text-sm text-destructive">{error}</p>
      )}
    </div>
  );
};