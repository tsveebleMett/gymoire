use crate::fitnotes::{self, ImportSummary};
use crate::nutrition::{valid_amount, Food, FoodEntry, Meal, NutritionGoals};
use crate::{catalog, BodyWeight, Exercise, LoggedSet, MuscleGroup, Snapshot};
use chrono::{Duration, NaiveDate, NaiveDateTime};
#[cfg(not(target_arch = "wasm32"))]
use std::{io::Write, path::PathBuf};

pub trait SaveStore {
    fn load(&self) -> Result<Option<String>, String>;
    fn save(&mut self, data: &str) -> Result<(), String>;
}

#[cfg(not(target_arch = "wasm32"))]
pub struct FsStore(pub PathBuf);

#[cfg(not(target_arch = "wasm32"))]
impl SaveStore for FsStore {
    fn load(&self) -> Result<Option<String>, String> {
        match std::fs::read_to_string(&self.0) {
            Ok(data) => Ok(Some(data)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }
    fn save(&mut self, data: &str) -> Result<(), String> {
        let file = atomicwrites::AtomicFile::new(&self.0, atomicwrites::AllowOverwrite);
        file.write(|f| f.write_all(data.as_bytes()))
            .map_err(|e| e.to_string())
    }
}

pub struct Repository<S, C> {
    store: S,
    clock: C,
    sequence: u64,
    pub snapshot: Snapshot,
}

impl<S: SaveStore, C: Fn() -> NaiveDateTime> Repository<S, C> {
    pub fn open(store: S, clock: C) -> Result<Self, String> {
        let snapshot: Snapshot = match store.load()? {
            Some(data) if !data.is_empty() => {
                serde_json::from_str(&data).map_err(|e| e.to_string())?
            }
            _ => Snapshot::default(),
        };
        if snapshot.version != 1 {
            return Err(format!("Unsupported version: {}", snapshot.version));
        }
        Ok(Self {
            store,
            clock,
            sequence: 0,
            snapshot,
        })
    }

    fn change<T>(&mut self, f: impl FnOnce(&mut Snapshot) -> T) -> Result<T, String> {
        let mut next = self.snapshot.clone();
        let result = f(&mut next);
        let json = serde_json::to_string(&next).map_err(|e| e.to_string())?;
        self.store.save(&json)?;
        self.snapshot = next;
        Ok(result)
    }

    fn id(&mut self, prefix: &str) -> String {
        // Check existing IDs as well as a per-process sequence when clocks are fixed.
        loop {
            let id = format!(
                "{prefix}-{}-{}",
                (self.clock)().and_utc().timestamp_micros(),
                self.sequence
            );
            self.sequence += 1;
            if !self.snapshot.sets.iter().any(|s| s.id == id)
                && !self.snapshot.custom_exercises.iter().any(|e| e.id == id)
                && !self.snapshot.custom_foods.iter().any(|f| f.id == id)
                && !self.snapshot.food_entries.iter().any(|e| e.id == id)
            {
                return id;
            }
        }
    }

    pub fn exercises(&self) -> Vec<Exercise> {
        let mut exercises = catalog::catalog();
        exercises.extend(self.snapshot.custom_exercises.clone());
        exercises
    }
    pub fn sets_on(&self, day: NaiveDate) -> Vec<LoggedSet> {
        let mut sets: Vec<_> = self
            .snapshot
            .sets
            .iter()
            .filter(|s| s.at.date() == day)
            .cloned()
            .collect();
        sets.sort_by_key(|s| s.at);
        sets
    }
    pub fn last_set_for(&self, id: &str) -> Option<LoggedSet> {
        self.snapshot
            .sets
            .iter()
            .filter(|s| s.exercise_id == id)
            .max_by_key(|s| s.at)
            .cloned()
    }
    pub fn recent_exercises(&self) -> Vec<Exercise> {
        let mut exercises = self.exercises();
        exercises.retain(|e| self.last_set_for(&e.id).is_some());
        exercises.sort_by_key(|e| std::cmp::Reverse(self.last_set_for(&e.id).unwrap().at));
        exercises
    }
    pub fn add_set(
        &mut self,
        exercise_id: String,
        weight_kg: f64,
        reps: u32,
        day: Option<NaiveDate>,
    ) -> Result<LoggedSet, String> {
        let now = (self.clock)();
        let at = match day {
            Some(day) if day != now.date() => self
                .sets_on(day)
                .last()
                .map(|s| {
                    // Never spill into the next day or sort before the last set.
                    let day_end = day.and_hms_opt(23, 59, 59).unwrap();
                    (s.at + Duration::minutes(3)).min(day_end).max(s.at)
                })
                .unwrap_or_else(|| day.and_hms_opt(18, 0, 0).unwrap()),
            _ => now,
        };
        let set = LoggedSet {
            id: self.id("set"),
            exercise_id,
            weight_kg,
            reps,
            at,
        };
        self.change(|s| s.sets.push(set.clone()))?;
        Ok(set)
    }
    pub fn update_set(&mut self, set: LoggedSet) -> Result<(), String> {
        self.change(|s| {
            if let Some(old) = s.sets.iter_mut().find(|old| old.id == set.id) {
                *old = set;
            }
        })
    }
    pub fn delete_set(&mut self, id: &str) -> Result<(), String> {
        self.change(|s| s.sets.retain(|set| set.id != id))
    }
    pub fn restore_set(&mut self, set: LoggedSet) -> Result<(), String> {
        self.change(|s| {
            if !s.sets.iter().any(|old| old.id == set.id) {
                s.sets.push(set);
            }
        })
    }
    pub fn add_exercise(
        &mut self,
        name: String,
        muscle_group: MuscleGroup,
    ) -> Result<Exercise, String> {
        let exercise = Exercise {
            id: self.id("custom"),
            name: name.trim().into(),
            muscle_group,
        };
        self.change(|s| s.custom_exercises.push(exercise.clone()))?;
        Ok(exercise)
    }
    pub fn set_weight(&mut self, day: NaiveDate, kg: f64) -> Result<(), String> {
        self.change(|s| {
            s.body_weights.retain(|w| w.day.date() != day);
            s.body_weights.push(BodyWeight {
                day: day.and_hms_opt(0, 0, 0).unwrap(),
                kg,
            });
        })
    }
    pub fn delete_weight(&mut self, day: NaiveDate) -> Result<(), String> {
        self.change(|s| s.body_weights.retain(|w| w.day.date() != day))
    }

    pub fn preview_fitnotes(
        &self,
        files: &[String],
        clear_nutrition: bool,
    ) -> Result<ImportSummary, String> {
        fitnotes::replace(&self.snapshot, files, clear_nutrition, (self.clock)())
            .map(|(_, summary)| summary)
    }
    pub fn import_fitnotes(
        &mut self,
        files: &[String],
        clear_nutrition: bool,
    ) -> Result<ImportSummary, String> {
        let (next, summary) =
            fitnotes::replace(&self.snapshot, files, clear_nutrition, (self.clock)())?;
        self.change(|s| *s = next)?;
        Ok(summary)
    }
    /// Undoes an import by writing back the snapshot read before it.
    pub fn restore_snapshot(&mut self, snapshot: Snapshot) -> Result<(), String> {
        if snapshot.version != 1 {
            return Err(format!("Unsupported version: {}", snapshot.version));
        }
        self.change(|s| *s = snapshot)
    }

    /// Creates a custom food, or updates or restores the one with the same ID. A
    /// corrected database product has no custom ID yet and becomes a new one.
    pub fn save_food(&mut self, mut food: Food) -> Result<Food, String> {
        food.name = food.name.trim().into();
        food.validate()?;
        if !food.id.starts_with("food-") {
            food.id = self.id("food");
        }
        self.change(|s| {
            // One custom food per barcode keeps scan results unambiguous.
            s.custom_foods.retain(|f| {
                f.id != food.id && (food.barcode.is_none() || f.barcode != food.barcode)
            });
            s.custom_foods.push(food.clone());
        })?;
        Ok(food)
    }
    pub fn delete_food(&mut self, id: &str) -> Result<(), String> {
        self.change(|s| s.custom_foods.retain(|f| f.id != id))
    }
    pub fn add_food_entry(
        &mut self,
        food: Food,
        amount: f64,
        meal: Meal,
        day: NaiveDate,
    ) -> Result<FoodEntry, String> {
        let entry = FoodEntry {
            id: self.id("meal"),
            day,
            meal,
            amount,
            food,
        };
        validate_entry(&entry)?;
        self.change(|s| s.food_entries.push(entry.clone()))?;
        Ok(entry)
    }
    pub fn update_food_entry(&mut self, entry: FoodEntry) -> Result<(), String> {
        validate_entry(&entry)?;
        self.change(|s| {
            if let Some(old) = s.food_entries.iter_mut().find(|old| old.id == entry.id) {
                *old = entry;
            }
        })
    }
    pub fn delete_food_entry(&mut self, id: &str) -> Result<(), String> {
        self.change(|s| s.food_entries.retain(|e| e.id != id))
    }
    pub fn restore_food_entry(&mut self, entry: FoodEntry) -> Result<(), String> {
        validate_entry(&entry)?;
        self.change(|s| {
            if !s.food_entries.iter().any(|old| old.id == entry.id) {
                s.food_entries.push(entry);
            }
        })
    }
    pub fn set_nutrition_goals(&mut self, goals: NutritionGoals) -> Result<(), String> {
        goals.validate()?;
        self.change(|s| s.nutrition_goals = goals)
    }
}

fn validate_entry(entry: &FoodEntry) -> Result<(), String> {
    if !valid_amount(entry.amount) {
        return Err("Amount is out of range".into());
    }
    entry.food.validate()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[derive(Default)]
    struct Memory(Option<String>);
    impl SaveStore for Memory {
        fn load(&self) -> Result<Option<String>, String> {
            Ok(self.0.clone())
        }
        fn save(&mut self, data: &str) -> Result<(), String> {
            self.0 = Some(data.into());
            Ok(())
        }
    }
    #[test]
    fn past_day_undo_and_weight_replace() {
        let now = NaiveDate::from_ymd_opt(2026, 6, 5)
            .unwrap()
            .and_hms_opt(10, 0, 0)
            .unwrap();
        let day = NaiveDate::from_ymd_opt(2026, 6, 1).unwrap();
        let mut repo = Repository::open(Memory::default(), || now).unwrap();
        let first = repo
            .add_set("bench_press".into(), 20.0, 5, Some(day))
            .unwrap();
        let second = repo
            .add_set("bench_press".into(), 25.0, 5, Some(day))
            .unwrap();
        assert_eq!(first.at, day.and_hms_opt(18, 0, 0).unwrap());
        assert_eq!(second.at, first.at + Duration::minutes(3));
        repo.delete_set(&first.id).unwrap();
        repo.restore_set(first.clone()).unwrap();
        repo.restore_set(first).unwrap();
        assert_eq!(repo.sets_on(day).len(), 2);
        repo.set_weight(day, 70.0).unwrap();
        repo.set_weight(day, 71.0).unwrap();
        assert_eq!(repo.snapshot.body_weights.len(), 1);
        assert_eq!(repo.snapshot.body_weights[0].kg, 71.0);
        let reopened = Repository::open(repo.store, || now).unwrap();
        assert_eq!(reopened.snapshot.sets.len(), 2);
    }
}
