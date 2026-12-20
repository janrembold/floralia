import { useEffect, useId, useState } from 'react';

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  start: number;
  help?: string;
  disabled?: boolean;
  /** laufender Zug – keine Verlaufseinträge */
  onPreview: (v: number) => void;
  /** abgeschlossener Zug bzw. Direkteingabe – genau ein Verlaufseintrag */
  onCommit: (v?: number) => void;
  testId?: string;
}

const fmtNum = (v: number, step: number) => (step < 1 ? v.toFixed(1).replace('.', ',') : String(Math.round(v)));

export function Slider(p: SliderProps) {
  const id = useId();
  const [text, setText] = useState(fmtNum(p.value, p.step));
  useEffect(() => setText(fmtNum(p.value, p.step)), [p.value, p.step]);

  const clampSnap = (v: number) => {
    const c = Math.min(p.max, Math.max(p.min, v));
    return Math.round(c / p.step) * p.step;
  };
  const applyText = () => {
    const v = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(v)) {
      setText(fmtNum(p.value, p.step));
      return;
    }
    const c = clampSnap(v);
    setText(fmtNum(c, p.step));
    if (c !== p.value) p.onCommit(c);
  };
  const atStart = Math.abs(p.value - p.start) < 1e-9;

  return (
    <div className={'slider' + (p.disabled ? ' is-disabled' : '')} data-testid={p.testId}>
      <div className="slider-head">
        <label htmlFor={id}>{p.label}</label>
        <span className="slider-value" aria-hidden="true">
          {fmtNum(p.value, p.step)}
          {p.unit ? <small> {p.unit}</small> : null}
        </span>
      </div>
      <div className="slider-row">
        <input
          id={id}
          type="range"
          min={p.min}
          max={p.max}
          step={p.step}
          value={p.value}
          disabled={p.disabled}
          aria-valuetext={`${fmtNum(p.value, p.step)} ${p.unit}`}
          onChange={(e) => p.onPreview(parseFloat(e.target.value))}
          onPointerUp={() => p.onCommit()}
          onKeyUp={() => p.onCommit()}
          onBlur={() => p.onCommit()}
          onTouchEnd={() => p.onCommit()}
        />
        <input
          className="slider-number"
          type="text"
          inputMode="decimal"
          aria-label={`${p.label} als Zahl${p.unit ? ' in ' + p.unit : ''}`}
          value={text}
          disabled={p.disabled}
          onChange={(e) => setText(e.target.value)}
          onBlur={applyText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyText();
            if (e.key === 'Escape') setText(fmtNum(p.value, p.step));
          }}
        />
        <button
          type="button"
          className="icon-btn"
          title={`${p.label} auf ${fmtNum(p.start, p.step)} ${p.unit} zurücksetzen`}
          aria-label={`${p.label} zurücksetzen`}
          disabled={p.disabled || atStart}
          onClick={() => p.onCommit(p.start)}
        >
          ↺
        </button>
      </div>
      {p.help ? <p className="slider-help">{p.help}</p> : null}
    </div>
  );
}
