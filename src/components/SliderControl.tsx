interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function SliderControl({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue = 0,
  unit = '',
  disabled = false,
  onChange,
}: SliderControlProps) {
  const isModified = value !== defaultValue;

  return (
    <div className={`space-y-1 ${disabled ? 'opacity-40 pointer-events-none' : ''}`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={() => onChange(defaultValue)}
          title={isModified ? 'Clique para redefinir' : undefined}
          className={`text-left transition-colors ${
            isModified ? 'text-[#F0F1F3] hover:text-white' : 'text-[#C4C8CE]'
          }`}
        >
          {label}
        </button>
        <span
          className={`font-mono text-[11px] tabular-nums ${
            isModified ? 'text-[#F0F1F3]' : 'text-[#858B94]'
          }`}
        >
          {value > 0 && min < 0 ? `+${value}` : value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        className="vibe-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
