import type { AppState, GoalPrefill, ToastTone } from '../types';

export interface AppActions {
  navigate: (path: string) => void;
  openGoal: (prefill?: GoalPrefill) => void;
  toast: (message: string, tone?: ToastTone) => void;
  updateState: (state: AppState) => void;
}
