import React from 'react';
import { mmToUnit, UnitSystem, unitToMm } from '../utils/units';
import { NumberInput } from './NumberInput';

interface DimInputProps
  extends Omit<React.ComponentProps<typeof NumberInput>, 'value' | 'onChange' | 'min' | 'max' | 'integer'> {
  mm: number;
  onChangeMm: (mm: number) => void;
  unit: UnitSystem;
  minMm: number;
  maxMm: number;
  /** Целые числа, но только в миллиметрах. */
  integerMm?: boolean;
  /** Для толщины и пропила: 1/8" = 0.125". */
  fine?: boolean;
}

/** Хранит миллиметры, показывает и принимает выбранную единицу. */
export const DimInput: React.FC<DimInputProps> = ({
  mm,
  onChangeMm,
  unit,
  minMm,
  maxMm,
  integerMm = false,
  fine = false,
  ...rest
}) => (
  <NumberInput
    {...rest}
    integer={integerMm && unit === 'mm'}
    min={mmToUnit(minMm, unit, fine)}
    max={mmToUnit(maxMm, unit, fine)}
    value={mmToUnit(mm, unit, fine)}
    onChange={(v) => onChangeMm(Math.min(maxMm, Math.max(minMm, unitToMm(v, unit, fine))))}
  />
);
