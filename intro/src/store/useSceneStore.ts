import { create } from 'zustand'

export type RoofProfile = 'profnastil' | 'metallocherepitsa' | 'falts'

interface SceneState {
  color: string
  thicknessMm: number
  profile: RoofProfile
  setColor: (color: string) => void
  setThicknessMm: (thicknessMm: number) => void
  setProfile: (profile: RoofProfile) => void
}

export const useSceneStore = create<SceneState>((set) => ({
  color: '#f97316',
  thicknessMm: 0.45,
  profile: 'metallocherepitsa',
  setColor: (color) => set({ color }),
  setThicknessMm: (thicknessMm) => set({ thicknessMm }),
  setProfile: (profile) => set({ profile }),
}))
