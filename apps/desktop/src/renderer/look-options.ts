import { type AppearanceView, LOOK_TITLES, type LookName } from '../shared/looks.ts';

/** One radio button of the Appearance section. */
export interface LookOption {
  value: LookName;
  label: string;
  checked: boolean;
}

/** The looks to offer, in list order: only the available ones, the shown one checked. */
export function lookOptions(view: AppearanceView): LookOption[] {
  return view.available.map((value) => ({
    value,
    label: LOOK_TITLES[value],
    checked: value === view.look,
  }));
}

/** The line under the choice. */
export function lookNote(view: AppearanceView): string {
  if (view.busy) return 'Mocha is flying. Try again in a moment.';
  if (view.available.length < 2) return 'More looks are on their way.';
  return 'Each look keeps its own hat and scarf. Change them in the Tower.';
}
