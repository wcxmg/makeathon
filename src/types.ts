export type LocationId = 'park' | 'mountain' | 'city';

export interface LocationConfig {
  id: LocationId;
  nameKz: string;
  nameEn: string;
  skyColor: string;
  roadColor: string;
  grassColor: string;
  bgElementColor: string;
  sideElementCount: number;
}

export interface WorkoutStats {
  pedalRotations: number;
  cadence: number; // RPM
  calories: number; // kcal
  time: number; // seconds
  speed: number; // km/h
  distance: number; // km
  heartRate: number; // bpm
  levelCoins: number; // current level (0-10)
  totalCoins: number; // cumulative
  resistance: number; // 1 to 10 difficulty level
  watts: number; // current effort in watts
}

export interface SavedWorkout {
  id: string;
  date: string;
  time: number; // in seconds
  calories: number; // kcal
  distance: number; // km
  pedalRotations: number;
  totalCoins: number;
  watts: number;
  resistance: number;
  locationName: string;
}

export interface GameCoin {
  id: string;
  z: number; // depth progress (0 to 1, where 1 is close to screen, 0 is far horizon)
  x: number; // lane offset (-1 to 1)
  collected: boolean;
  angle: number; // spinning angle
}

export interface SideDecor {
  id: string;
  z: number; // depth
  x: number; // negative is left side, positive is right side of the road
  type: 'tree' | 'rock' | 'building' | 'cactus' | 'flower' | 'shrub';
  scale: number;
}
