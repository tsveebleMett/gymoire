use crate::nutrition::{self, Food, FoodEntry};
use crate::repository::{Repository, SaveStore};
use crate::{
    catalog, compare_periods, exercise_records, exercise_sessions, group_by_exercise, records_on,
    sets_in_last_weeks, sets_per_muscle_group, training_streak, week_start, weekly_summaries,
    BodyWeight, Exercise, LoggedSet, MuscleGroup,
};
use chrono::{NaiveDate, NaiveDateTime};
use serde::de::DeserializeOwned;
use serde_json::{json, Value};
use std::collections::HashSet;

fn field<T: DeserializeOwned>(args: &Value, key: &str) -> Result<T, String> {
    serde_json::from_value(
        args.get(key)
            .cloned()
            .ok_or_else(|| format!("Missing {key}"))?,
    )
    .map_err(|e| e.to_string())
}
fn optional<T: DeserializeOwned>(args: &Value, key: &str) -> Result<Option<T>, String> {
    match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => serde_json::from_value(value.clone())
            .map(Some)
            .map_err(|e| e.to_string()),
    }
}
fn value<T: serde::Serialize>(v: T) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|e| e.to_string())
}

pub fn execute<S: SaveStore, C: Fn() -> NaiveDateTime>(
    repo: &mut Repository<S, C>,
    operation: &str,
    args: Value,
    today: NaiveDate,
) -> Result<Value, String> {
    match operation {
        "snapshot" => value(&repo.snapshot),
        "exercises" => value(repo.exercises()),
        "search_exercises" => {
            let query: String = field(&args, "query")?;
            let group: Option<MuscleGroup> = optional(&args, "group")?;
            value(catalog::search(&repo.exercises(), &query, group))
        }
        "sets_on" => value(repo.sets_on(field(&args, "day")?)),
        "day_blocks" => value(group_by_exercise(&repo.sets_on(field(&args, "day")?))),
        "trained_days" => {
            let mut days: Vec<_> = repo
                .snapshot
                .sets
                .iter()
                .map(|s| s.at.date())
                .collect::<HashSet<_>>()
                .into_iter()
                .collect();
            days.sort();
            value(days)
        }
        "streak" => {
            let days = repo.snapshot.sets.iter().map(|s| s.at.date()).collect();
            value(training_streak(
                &days,
                optional(&args, "day")?.unwrap_or(today),
            ))
        }
        "week_start" => value(week_start(field(&args, "day")?)),
        "last_set_for" => value(repo.last_set_for(&field::<String>(&args, "exerciseId")?)),
        "recent_exercises" => value(repo.recent_exercises()),
        "add_set" => value(repo.add_set(
            field(&args, "exerciseId")?,
            field(&args, "weightKg")?,
            field(&args, "reps")?,
            optional(&args, "day")?,
        )?),
        "update_set" => {
            repo.update_set(field::<LoggedSet>(&args, "set")?)?;
            Ok(Value::Null)
        }
        "delete_set" => {
            repo.delete_set(&field::<String>(&args, "id")?)?;
            Ok(Value::Null)
        }
        "restore_set" => {
            repo.restore_set(field::<LoggedSet>(&args, "set")?)?;
            Ok(Value::Null)
        }
        "add_exercise" => {
            value(repo.add_exercise(field(&args, "name")?, field(&args, "muscleGroup")?)?)
        }
        "body_weights" => {
            let mut weights = repo.snapshot.body_weights.clone();
            weights.sort_by_key(|w| w.day);
            value(weights)
        }
        "body_weight_on" => {
            let day: NaiveDate = field(&args, "day")?;
            value(
                repo.snapshot
                    .body_weights
                    .iter()
                    .find(|w| w.day.date() == day),
            )
        }
        "set_weight" => {
            repo.set_weight(field(&args, "day")?, field(&args, "kg")?)?;
            Ok(Value::Null)
        }
        "delete_weight" => {
            repo.delete_weight(field(&args, "day")?)?;
            Ok(Value::Null)
        }
        "restore_weight" => {
            let weight: BodyWeight = field(&args, "weight")?;
            repo.set_weight(weight.day.date(), weight.kg)?;
            Ok(Value::Null)
        }
        "exercise_sessions" => value(exercise_sessions(
            &repo.snapshot.sets,
            &field::<String>(&args, "exerciseId")?,
        )),
        "exercise_records" => value(exercise_records(&repo.snapshot.sets)),
        "records_on" => value(records_on(&repo.snapshot.sets, field(&args, "day")?)),
        "weekly_summaries" => value(weekly_summaries(
            &repo.snapshot.sets,
            optional(&args, "day")?.unwrap_or(today),
            field(&args, "weeks")?,
        )),
        "compare_periods" => value(compare_periods(
            &repo.snapshot.sets,
            optional(&args, "day")?.unwrap_or(today),
            field(&args, "weeks")?,
        )),
        "sets_per_muscle_group" => {
            let weeks = field(&args, "weeks")?;
            let day = optional(&args, "day")?.unwrap_or(today);
            value(sets_per_muscle_group(
                &sets_in_last_weeks(&repo.snapshot.sets, day, weeks),
                &repo.exercises(),
            ))
        }
        "exercise_by_id" => {
            let id: String = field(&args, "id")?;
            value(repo.exercises().into_iter().find(|e: &Exercise| e.id == id))
        }
        "normalize_barcode" => value(nutrition::normalize_barcode(&field::<String>(
            &args, "value",
        )?)),
        "parse_product" => value(nutrition::parse_product(
            &field::<String>(&args, "barcode")?,
            &field::<String>(&args, "body")?,
        )?),
        "find_food" => value(nutrition::find_food(
            &repo.snapshot,
            &field::<String>(&args, "barcode")?,
        )),
        "search_foods" => value(nutrition::search_foods(
            &repo.snapshot,
            &field::<String>(&args, "query")?,
        )),
        "save_food" => value(repo.save_food(field::<Food>(&args, "food")?)?),
        "delete_food" => {
            repo.delete_food(&field::<String>(&args, "id")?)?;
            Ok(Value::Null)
        }
        "add_food_entry" => value(repo.add_food_entry(
            field(&args, "food")?,
            field(&args, "amount")?,
            field(&args, "meal")?,
            field(&args, "day")?,
        )?),
        "update_food_entry" => {
            repo.update_food_entry(field::<FoodEntry>(&args, "entry")?)?;
            Ok(Value::Null)
        }
        "delete_food_entry" => {
            repo.delete_food_entry(&field::<String>(&args, "id")?)?;
            Ok(Value::Null)
        }
        "restore_food_entry" => {
            repo.restore_food_entry(field::<FoodEntry>(&args, "entry")?)?;
            Ok(Value::Null)
        }
        "nutrition_day" => value(nutrition::day_nutrition(
            &repo.snapshot,
            field(&args, "day")?,
        )),
        "set_nutrition_goals" => {
            repo.set_nutrition_goals(field(&args, "goals")?)?;
            Ok(Value::Null)
        }
        "preview_fitnotes" => value(repo.preview_fitnotes(
            &field::<Vec<String>>(&args, "files")?,
            field(&args, "clearNutrition")?,
        )?),
        "import_fitnotes" => value(repo.import_fitnotes(
            &field::<Vec<String>>(&args, "files")?,
            field(&args, "clearNutrition")?,
        )?),
        "restore_snapshot" => {
            repo.restore_snapshot(field(&args, "snapshot")?)?;
            Ok(Value::Null)
        }
        _ => Err(format!("Unknown operation: {operation}")),
    }
    .map(|v| if v.is_null() { json!(null) } else { v })
}
