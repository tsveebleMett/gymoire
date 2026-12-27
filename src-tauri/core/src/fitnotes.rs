//! Import of the CSV files written by FitNotes' "Spreadsheet Export".
use crate::{catalog, BodyWeight, Exercise, LoggedSet, MuscleGroup, Snapshot};
use chrono::{Duration, NaiveDate, NaiveDateTime};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

/// FitNotes exercises that are the same movement as a catalog entry. Each entry has
/// one counterpart, so variants with different loads never share a history.
const CATALOG_NAMES: [(&str, &str); 30] = [
    ("flat barbell bench press", "bench_press"),
    ("incline dumbbell bench press", "incline_db_press"),
    ("pec deck", "butterfly"),
    ("cable crossover", "cable_fly"),
    ("parallel bar triceps dip", "dips"),
    ("push up", "push_up"),
    ("deadlift", "deadlift"),
    ("barbell row", "barbell_row"),
    ("dumbbell row", "db_row"),
    ("lat pulldown", "lat_pulldown"),
    ("seated cable row", "seated_cable_row"),
    ("pull up", "pull_up"),
    ("barbell squat", "squat"),
    ("leg press", "leg_press"),
    ("romanian deadlift", "romanian_deadlift"),
    ("leg extension machine", "leg_extension"),
    ("lying leg curl machine", "leg_curl"),
    ("standing calf raise machine", "calf_raise"),
    ("overhead press", "overhead_press"),
    ("seated dumbbell press", "db_shoulder_press"),
    ("lateral dumbbell raise", "lateral_raise"),
    ("cable face pull", "face_pull"),
    ("barbell curl", "barbell_curl"),
    ("dumbbell curl", "db_curl"),
    ("dumbbell hammer curl", "hammer_curl"),
    ("rope push down", "triceps_pushdown"),
    ("lying triceps extension", "skull_crusher"),
    ("crunch machine", "crunch_machine"),
    ("hanging leg raise", "hanging_leg_raise"),
    ("cable crunch", "cable_crunch"),
];

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct SetRow {
    date: NaiveDate,
    exercise: String,
    category: String,
    weight: Option<f64>,
    #[serde(rename = "Weight Unit")]
    weight_unit: String,
    reps: Option<u32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct BodyRow {
    date: NaiveDate,
    measurement: String,
    value: f64,
    unit: String,
}

#[derive(Clone, Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub new_sets: usize,
    /// Rows without repetitions, such as cardio, unknown categories and future days.
    pub skipped_sets: usize,
    pub first_day: Option<NaiveDate>,
    pub last_day: Option<NaiveDate>,
    pub new_exercises: Vec<String>,
    pub new_weights: usize,
    pub deleted_sets: usize,
    pub deleted_exercises: usize,
    pub deleted_weights: usize,
    pub deleted_food_entries: usize,
    pub deleted_foods: usize,
}

/// Returns a snapshot in which the exported data replaces the stored data. Each
/// file only replaces its own kind: training with custom exercises, or body
/// weights. Nutrition has no FitNotes counterpart and is cleared on request only.
pub fn replace(
    snapshot: &Snapshot,
    files: &[String],
    clear_nutrition: bool,
    now: NaiveDateTime,
) -> Result<(Snapshot, ImportSummary), String> {
    let mut next = snapshot.clone();
    let mut summary = ImportSummary::default();
    let (mut sets, mut weights) = (Vec::new(), Vec::new());
    for file in files {
        let file = file.trim_start_matches('\u{feff}');
        let header = file.lines().next().unwrap_or_default();
        if header.starts_with("Date,Exercise,Category,Weight,Weight Unit,Reps") {
            sets.push(rows(file)?);
        } else if header.starts_with("Date,Time,Measurement,Value,Unit") {
            weights.push(rows(file)?);
        } else {
            return Err("Not a FitNotes export".into());
        }
    }
    // Two exports of one kind would overlap; a file without usable rows must not
    // delete anything.
    if sets.len() > 1 || weights.len() > 1 {
        return Err("Several exports of the same kind".into());
    }
    if sets.is_empty() && weights.is_empty() {
        return Err("No export selected".into());
    }
    if let Some(rows) = sets.pop() {
        summary.deleted_sets = next.sets.len();
        summary.deleted_exercises = next.custom_exercises.len();
        next.sets.clear();
        next.custom_exercises.clear();
        add_sets(&mut next, &mut summary, rows, now);
        if next.sets.is_empty() {
            return Err("The export contains no sets".into());
        }
    }
    if let Some(rows) = weights.pop() {
        summary.deleted_weights = next.body_weights.len();
        next.body_weights = body_weights(rows, now.date());
        summary.new_weights = next.body_weights.len();
        if next.body_weights.is_empty() {
            return Err("The export contains no body weights".into());
        }
    }
    if clear_nutrition {
        summary.deleted_food_entries = next.food_entries.len();
        summary.deleted_foods = next.custom_foods.len();
        next.food_entries.clear();
        next.custom_foods.clear();
        next.nutrition_goals = Default::default();
    }
    Ok((next, summary))
}

fn rows<T: DeserializeOwned>(file: &str) -> Result<Vec<T>, String> {
    csv::Reader::from_reader(file.as_bytes())
        .deserialize()
        .collect::<Result<_, _>>()
        .map_err(|e| e.to_string())
}

fn add_sets(
    next: &mut Snapshot,
    summary: &mut ImportSummary,
    rows: Vec<SetRow>,
    now: NaiveDateTime,
) {
    let mut exercises: HashMap<String, String> = catalog::catalog()
        .iter()
        .map(|e| (name_key(&e.name), e.id.clone()))
        .collect();
    for (name, id) in CATALOG_NAMES {
        exercises.insert(name.into(), id.into());
    }
    let mut last: HashMap<NaiveDate, NaiveDateTime> = HashMap::new();
    for row in rows {
        let name = row.exercise.trim();
        let kg = kilograms(row.weight.unwrap_or(0.0), &row.weight_unit);
        let reps = row.reps.unwrap_or(0);
        let (Some(muscle_group), Some(weight_kg)) = (muscle_group(&row.category), kg) else {
            summary.skipped_sets += 1;
            continue;
        };
        if name.is_empty() || reps == 0 || row.date > now.date() {
            summary.skipped_sets += 1;
            continue;
        }
        let exercise_id = exercises.entry(name_key(name)).or_insert_with_key(|key| {
            let exercise = Exercise {
                id: format!("custom-fitnotes-{key}"),
                name: name.into(),
                muscle_group,
            };
            summary.new_exercises.push(exercise.name.clone());
            next.custom_exercises.push(exercise.clone());
            exercise.id
        });
        // The export has no times: keep its order from 18:00 on, never in the future.
        let latest = if row.date == now.date() {
            now
        } else {
            row.date.and_hms_opt(23, 59, 59).unwrap()
        };
        let at = match last.get(&row.date) {
            Some(at) => *at + Duration::minutes(3),
            None => row.date.and_hms_opt(18, 0, 0).unwrap(),
        }
        .min(latest);
        last.insert(row.date, at);
        next.sets.push(LoggedSet {
            id: format!("set-fitnotes-{}", next.sets.len()),
            exercise_id: exercise_id.clone(),
            weight_kg,
            reps,
            at,
        });
    }
    summary.new_sets = next.sets.len();
    summary.first_day = last.keys().min().copied();
    summary.last_day = last.keys().max().copied();
}

fn body_weights(rows: Vec<BodyRow>, today: NaiveDate) -> Vec<BodyWeight> {
    // One weight per day: the last measurement of the export wins.
    let weights: BTreeMap<_, _> = rows
        .iter()
        .filter(|row| row.measurement == "Bodyweight" && row.date <= today)
        .filter_map(|row| Some((row.date, kilograms(row.value, &row.unit)?)))
        .filter(|(_, kg)| *kg > 0.0)
        .collect();
    weights
        .into_iter()
        .map(|(day, kg)| BodyWeight {
            day: day.and_hms_opt(0, 0, 0).unwrap(),
            kg,
        })
        .collect()
}

fn name_key(name: &str) -> String {
    name.trim().to_lowercase()
}

fn kilograms(value: f64, unit: &str) -> Option<f64> {
    let kg = match unit {
        "kgs" | "" => value,
        "lbs" => (value * 453.592_37).round() / 1000.0,
        _ => return None,
    };
    (kg.is_finite() && kg >= 0.0).then_some(kg)
}

fn muscle_group(category: &str) -> Option<MuscleGroup> {
    Some(match category {
        "Chest" => MuscleGroup::Chest,
        "Back" => MuscleGroup::Back,
        "Legs" => MuscleGroup::Legs,
        "Shoulders" => MuscleGroup::Shoulders,
        "Biceps" | "Triceps" => MuscleGroup::Arms,
        "Abs" => MuscleGroup::Core,
        _ => return None,
    })
}
