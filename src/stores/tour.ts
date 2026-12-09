import { create } from 'zustand';

/** The app tour while it's on screen. Whether it has been seen lives on the profile (`toured_at`). */
type TourState = {
  active: boolean;
  step: number;
  start: () => void;
  setStep: (step: number) => void;
  end: () => void;
};

export const useTourStore = create<TourState>()((set) => ({
  active: false,
  step: 0,
  start: () => set({ active: true, step: 0 }),
  setStep: (step) => set({ step }),
  end: () => set({ active: false, step: 0 }),
}));
