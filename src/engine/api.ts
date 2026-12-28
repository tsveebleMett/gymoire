import { call } from './runtime';

export type MuscleGroup = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core';
export interface Exercise { id: string; name: string; muscleGroup: MuscleGroup }
export interface LoggedSet { id: string; exerciseId: string; weightKg: number; reps: number; at: string }
export interface BodyWeight { day: string; kg: number }
export interface Snapshot { version: number; customExercises: Exercise[]; sets: LoggedSet[]; bodyWeights: BodyWeight[]; customFoods: Food[]; foodEntries: FoodEntry[]; nutritionGoals: NutritionGoals }
export interface Nutrients { kcal: number; protein: number; carbs: number; fat: number }
export interface Food { id: string; name: string; brand: string | null; barcode: string | null; unit: 'g' | 'ml'; serving: number | null; per100: Nutrients; source: 'custom' | 'openfoodfacts' }
export interface ParsedProduct { food: Food; missing: string[] }
export interface KnownFood { food: Food; lastAmount: number | null }
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export interface FoodEntry { id: string; day: string; meal: Meal; amount: number; food: Food }
export interface NutritionGoals { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }
export interface NutritionDay { meals: { meal: Meal; entries: { entry: FoodEntry; nutrients: Nutrients }[]; totals: Nutrients }[]; totals: Nutrients; goals: NutritionGoals }
export interface ImportSummary { newSets: number; skippedSets: number; firstDay: string | null; lastDay: string | null; newExercises: string[]; newWeights: number; deletedSets: number; deletedExercises: number; deletedWeights: number; deletedFoodEntries: number; deletedFoods: number }
export interface Session { day: string; sets: LoggedSet[]; bestOneRepMax: number; topWeight: number; maxReps: number; volume: number; bodyweight: boolean; progressValue: number; record: boolean; bestSet: LoggedSet }
export interface RecordEntry { exerciseId: string; best: Session; first: Session; sessionCount: number; improvement: number }
export interface Totals { trainingDays: number; sets: number; volume: number }
export interface Week extends Totals { start: string }
export type TrainingBar = 'week' | 'month' | 'year';
export interface TrainingOverview { from: string; to: string; current: Totals; previous: Totals | null; barUnit: TrainingBar; bars: { start: string; perWeek: number }[]; muscles: Record<MuscleGroup, number> }

export const api = {
  snapshot: () => call<Snapshot>('snapshot'),
  exercises: () => call<Exercise[]>('exercises'),
  exerciseById: (id: string) => call<Exercise | null>('exercise_by_id', { id }),
  searchExercises: (query: string, group?: MuscleGroup) => call<Exercise[]>('search_exercises', { query, group }),
  setsOn: (day: string) => call<LoggedSet[]>('sets_on', { day }),
  dayBlocks: (day: string) => call<[string, LoggedSet[]][]>('day_blocks', { day }),
  trainedDays: () => call<string[]>('trained_days'),
  streak: (day?: string) => call<number>('streak', { day }),
  weekStart: (day: string) => call<string>('week_start', { day }),
  lastSetFor: (exerciseId: string) => call<LoggedSet | null>('last_set_for', { exerciseId }),
  recentExercises: () => call<Exercise[]>('recent_exercises'),
  addSet: (exerciseId: string, weightKg: number, reps: number, day?: string) => call<LoggedSet>('add_set', { exerciseId, weightKg, reps, day }),
  updateSet: (set: LoggedSet) => call<void>('update_set', { set }),
  deleteSet: (id: string) => call<void>('delete_set', { id }),
  restoreSet: (set: LoggedSet) => call<void>('restore_set', { set }),
  addExercise: (name: string, muscleGroup: MuscleGroup) => call<Exercise>('add_exercise', { name, muscleGroup }),
  bodyWeights: () => call<BodyWeight[]>('body_weights'),
  bodyWeightOn: (day: string) => call<BodyWeight | null>('body_weight_on', { day }),
  setWeight: (day: string, kg: number) => call<void>('set_weight', { day, kg }),
  deleteWeight: (day: string) => call<void>('delete_weight', { day }),
  restoreWeight: (weight: BodyWeight) => call<void>('restore_weight', { weight }),
  exerciseSessions: (exerciseId: string) => call<Session[]>('exercise_sessions', { exerciseId }),
  exerciseRecords: () => call<RecordEntry[]>('exercise_records'),
  recordsOn: (day: string) => call<string[]>('records_on', { day }),
  weeklySummaries: (weeks: number, day?: string) => call<Week[]>('weekly_summaries', { weeks, day }),
  trainingOverview: (from: string | null, to: string) => call<TrainingOverview>('training_overview', { from, to }),
  normalizeBarcode: (value: string) => call<string | null>('normalize_barcode', { value }),
  parseProduct: (barcode: string, body: string) => call<ParsedProduct | null>('parse_product', { barcode, body }),
  findFood: (barcode: string) => call<KnownFood | null>('find_food', { barcode }),
  searchFoods: (query: string) => call<KnownFood[]>('search_foods', { query }),
  saveFood: (food: Food) => call<Food>('save_food', { food }),
  deleteFood: (id: string) => call<void>('delete_food', { id }),
  addFoodEntry: (food: Food, amount: number, meal: Meal, day: string) => call<FoodEntry>('add_food_entry', { food, amount, meal, day }),
  updateFoodEntry: (entry: FoodEntry) => call<void>('update_food_entry', { entry }),
  deleteFoodEntry: (id: string) => call<void>('delete_food_entry', { id }),
  restoreFoodEntry: (entry: FoodEntry) => call<void>('restore_food_entry', { entry }),
  nutritionDay: (day: string) => call<NutritionDay>('nutrition_day', { day }),
  previewFitnotes: (files: string[], clearNutrition: boolean) => call<ImportSummary>('preview_fitnotes', { files, clearNutrition }),
  importFitnotes: (files: string[], clearNutrition: boolean) => call<ImportSummary>('import_fitnotes', { files, clearNutrition }),
  restoreSnapshot: (snapshot: Snapshot) => call<void>('restore_snapshot', { snapshot }),
  setNutritionGoals: (goals: NutritionGoals) => call<void>('set_nutrition_goals', { goals }),
};
