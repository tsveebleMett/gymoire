use chrono::{Datelike, Duration, Months, NaiveDate, NaiveDateTime};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

pub mod api;
pub mod catalog;
pub mod fitnotes;
pub mod nutrition;
pub mod repository;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum MuscleGroup {
    Chest,
    Back,
    Legs,
    Shoulders,
    Arms,
    Core,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Exercise {
    pub id: String,
    pub name: String,
    pub muscle_group: MuscleGroup,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LoggedSet {
    pub id: String,
    pub exercise_id: String,
    pub weight_kg: f64,
    pub reps: u32,
    pub at: NaiveDateTime,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct BodyWeight {
    pub day: NaiveDateTime,
    pub kg: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub version: u32,
    #[serde(default)]
    pub custom_exercises: Vec<Exercise>,
    #[serde(default)]
    pub sets: Vec<LoggedSet>,
    #[serde(default)]
    pub body_weights: Vec<BodyWeight>,
    #[serde(default)]
    pub custom_foods: Vec<nutrition::Food>,
    #[serde(default)]
    pub food_entries: Vec<nutrition::FoodEntry>,
    #[serde(default)]
    pub nutrition_goals: nutrition::NutritionGoals,
}

impl Default for Snapshot {
    fn default() -> Self {
        Self {
            version: 1,
            custom_exercises: vec![],
            sets: vec![],
            body_weights: vec![],
            custom_foods: vec![],
            food_entries: vec![],
            nutrition_goals: Default::default(),
        }
    }
}

pub fn week_start(day: NaiveDate) -> NaiveDate {
    day - Duration::days(i64::from(day.weekday().num_days_from_monday()))
}

pub fn training_streak(days: &HashSet<NaiveDate>, today: NaiveDate) -> usize {
    let mut day = if days.contains(&today) {
        today
    } else {
        today - Duration::days(1)
    };
    let mut count = 0;
    while days.contains(&day) {
        count += 1;
        day -= Duration::days(1);
    }
    count
}

pub fn group_by_exercise(sets: &[LoggedSet]) -> Vec<(String, Vec<LoggedSet>)> {
    let mut sorted = sets.to_vec();
    sorted.sort_by_key(|s| s.at);
    let mut groups: Vec<(String, Vec<LoggedSet>)> = vec![];
    for set in sorted {
        if let Some((_, values)) = groups.iter_mut().find(|(id, _)| *id == set.exercise_id) {
            values.push(set);
        } else {
            groups.push((set.exercise_id.clone(), vec![set]));
        }
    }
    groups
}

pub fn estimated_one_rep_max(weight: f64, reps: u32) -> f64 {
    if weight <= 0.0 || reps == 0 {
        0.0
    } else if reps == 1 {
        weight
    } else {
        weight * (1.0 + f64::from(reps.min(12)) / 30.0)
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseSession {
    pub day: NaiveDate,
    pub sets: Vec<LoggedSet>,
    pub best_one_rep_max: f64,
    pub top_weight: f64,
    pub max_reps: u32,
    pub volume: f64,
    pub bodyweight: bool,
    pub progress_value: f64,
    pub record: bool,
    pub best_set: LoggedSet,
}

pub fn exercise_sessions(sets: &[LoggedSet], exercise_id: &str) -> Vec<ExerciseSession> {
    let mut days: BTreeMap<NaiveDate, Vec<LoggedSet>> = BTreeMap::new();
    for set in sets.iter().filter(|s| s.exercise_id == exercise_id) {
        days.entry(set.at.date()).or_default().push(set.clone());
    }
    let mut sessions: Vec<_> = days
        .into_iter()
        .map(|(day, mut sets)| {
            sets.sort_by_key(|s| s.at);
            let top_weight = sets.iter().map(|s| s.weight_kg).fold(0.0_f64, f64::max);
            let max_reps = sets.iter().map(|s| s.reps).max().unwrap_or(0);
            let best_one_rep_max = sets
                .iter()
                .map(|s| estimated_one_rep_max(s.weight_kg, s.reps))
                .fold(0.0_f64, f64::max);
            let volume = sets.iter().map(|s| s.weight_kg * f64::from(s.reps)).sum();
            let bodyweight = top_weight == 0.0;
            let mut best = &sets[0];
            let value = |s: &LoggedSet| {
                if bodyweight {
                    f64::from(s.reps)
                } else {
                    estimated_one_rep_max(s.weight_kg, s.reps)
                }
            };
            for set in &sets[1..] {
                if value(set) > value(best) {
                    best = set;
                }
            }
            let best_set = best.clone();
            ExerciseSession {
                day,
                progress_value: if bodyweight {
                    f64::from(max_reps)
                } else {
                    best_one_rep_max
                },
                sets,
                best_one_rep_max,
                top_weight,
                max_reps,
                volume,
                bodyweight,
                record: false,
                best_set,
            }
        })
        .collect();
    mark_records(&mut sessions);
    sessions
}

/// Progress is kilograms for weighted and repetitions for bodyweight sessions, so
/// only sessions of the same kind compete. The first weighted session after
/// bodyweight training is a record; the first session overall is not.
fn mark_records(sessions: &mut [ExerciseSession]) {
    let mut best_weighted: Option<f64> = None;
    let mut best_bodyweight: Option<f64> = None;
    for session in sessions {
        let value = session.progress_value;
        let best = if session.bodyweight {
            session.record = best_bodyweight.is_some_and(|best| value > best);
            &mut best_bodyweight
        } else {
            session.record = match best_weighted {
                Some(best) => value > best,
                None => best_bodyweight.is_some(),
            };
            &mut best_weighted
        };
        *best = Some(best.map_or(value, |best| best.max(value)));
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseRecord {
    pub exercise_id: String,
    pub best: ExerciseSession,
    pub first: ExerciseSession,
    pub session_count: usize,
    pub improvement: f64,
}

pub fn exercise_records(sets: &[LoggedSet]) -> Vec<ExerciseRecord> {
    let ids: HashSet<_> = sets.iter().map(|s| s.exercise_id.as_str()).collect();
    let mut result = Vec::new();
    for id in ids {
        let sessions = exercise_sessions(sets, id);
        // Exercises with any weighted session are measured in kilograms.
        let bodyweight = sessions.iter().all(|s| s.bodyweight);
        let mut comparable = sessions.iter().filter(|s| s.bodyweight == bodyweight);
        let first = comparable.next().unwrap().clone();
        let mut best = first.clone();
        for session in comparable {
            if session.progress_value > best.progress_value {
                best = session.clone();
            }
        }
        result.push(ExerciseRecord {
            exercise_id: id.into(),
            improvement: best.progress_value - first.progress_value,
            first,
            best,
            session_count: sessions.len(),
        });
    }
    result.sort_by(|a, b| {
        b.best
            .day
            .cmp(&a.best.day)
            .then(a.exercise_id.cmp(&b.exercise_id))
    });
    result
}

pub fn records_on(sets: &[LoggedSet], day: NaiveDate) -> Vec<String> {
    let ids: HashSet<_> = sets
        .iter()
        .filter(|s| s.at.date() == day)
        .map(|s| s.exercise_id.as_str())
        .collect();
    let mut result: Vec<_> = ids
        .into_iter()
        .filter(|id| {
            exercise_sessions(sets, id)
                .iter()
                .any(|s| s.day == day && s.record)
        })
        .map(str::to_owned)
        .collect();
    result.sort();
    result
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PeriodTotals {
    pub training_days: usize,
    pub sets: usize,
    pub volume: f64,
}

pub fn period_totals(sets: &[LoggedSet], start: NaiveDate, end: NaiveDate) -> PeriodTotals {
    let selected: Vec<_> = sets
        .iter()
        .filter(|s| s.at.date() >= start && s.at.date() < end)
        .collect();
    PeriodTotals {
        training_days: selected
            .iter()
            .map(|s| s.at.date())
            .collect::<HashSet<_>>()
            .len(),
        sets: selected.len(),
        volume: selected
            .iter()
            .map(|s| s.weight_kg * f64::from(s.reps))
            .sum(),
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeekSummary {
    pub start: NaiveDate,
    #[serde(flatten)]
    pub totals: PeriodTotals,
}

pub fn weekly_summaries(sets: &[LoggedSet], now: NaiveDate, weeks: u32) -> Vec<WeekSummary> {
    let current = week_start(now);
    (0..weeks)
        .rev()
        .map(|offset| {
            let start = current - Duration::days(i64::from(offset) * 7);
            WeekSummary {
                start,
                totals: period_totals(sets, start, start + Duration::days(7)),
            }
        })
        .collect()
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum BarUnit {
    Week,
    Month,
    Year,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainingBar {
    pub start: NaiveDate,
    /// Training days of the week, or their weekly average in a month or year.
    pub per_week: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainingOverview {
    pub from: NaiveDate,
    pub to: NaiveDate,
    pub current: PeriodTotals,
    /// The equally long period before; absent when everything is shown.
    pub previous: Option<PeriodTotals>,
    pub bar_unit: BarUnit,
    pub bars: Vec<TrainingBar>,
    pub muscles: HashMap<MuscleGroup, usize>,
}

/// Statistics from `from` to `to`, both included; without `from` since the first set.
pub fn training_overview(
    sets: &[LoggedSet],
    exercises: &[Exercise],
    from: Option<NaiveDate>,
    to: NaiveDate,
) -> TrainingOverview {
    let start = from
        .or_else(|| sets.iter().map(|s| s.at.date()).min())
        .unwrap_or(to);
    let end = to + Duration::days(1);
    let days = (end - start).num_days().max(0);
    let selected: Vec<_> = sets
        .iter()
        .filter(|s| s.at.date() >= start && s.at.date() < end)
        .cloned()
        .collect();
    let (bar_unit, bars) = training_bars(sets, start, end);
    TrainingOverview {
        from: start,
        to,
        current: period_totals(sets, start, end),
        previous: from.map(|_| period_totals(sets, start - Duration::days(days), start)),
        bar_unit,
        bars,
        muscles: sets_per_muscle_group(&selected, exercises),
    }
}

/// Weeks up to half a year, months up to three years, then years.
fn training_bars(
    sets: &[LoggedSet],
    start: NaiveDate,
    end: NaiveDate,
) -> (BarUnit, Vec<TrainingBar>) {
    let days = (end - start).num_days();
    let unit = match days {
        ..=184 => BarUnit::Week,
        185..=1096 => BarUnit::Month,
        _ => BarUnit::Year,
    };
    let trained: HashSet<_> = sets.iter().map(|s| s.at.date()).collect();
    let count = |from: NaiveDate, to: NaiveDate| {
        trained
            .iter()
            .filter(|day| **day >= from && **day < to)
            .count() as f64
    };
    let mut bars = Vec::new();
    let mut bar = match unit {
        BarUnit::Week => week_start(start),
        BarUnit::Month => start.with_day(1).unwrap(),
        BarUnit::Year => start.with_ordinal(1).unwrap(),
    };
    while days > 0 && bar < end {
        let next = match unit {
            BarUnit::Week => bar + Duration::days(7),
            BarUnit::Month => bar + Months::new(1),
            BarUnit::Year => bar + Months::new(12),
        };
        let per_week = if unit == BarUnit::Week {
            // Weeks at the edges stay whole, so they remain comparable with the goal.
            count(bar, next)
        } else {
            let (from, to) = (bar.max(start), next.min(end));
            // A single day at the edge must not extrapolate to seven a week.
            count(from, to) * 7.0 / (to - from).num_days().max(7) as f64
        };
        bars.push(TrainingBar {
            start: bar,
            per_week,
        });
        bar = next;
    }
    (unit, bars)
}

pub fn sets_per_muscle_group(
    sets: &[LoggedSet],
    exercises: &[Exercise],
) -> HashMap<MuscleGroup, usize> {
    let groups = [
        MuscleGroup::Chest,
        MuscleGroup::Back,
        MuscleGroup::Legs,
        MuscleGroup::Shoulders,
        MuscleGroup::Arms,
        MuscleGroup::Core,
    ];
    let mut counts = groups
        .into_iter()
        .map(|g| (g, 0))
        .collect::<HashMap<_, _>>();
    for set in sets {
        if let Some(exercise) = exercises.iter().find(|e| e.id == set.exercise_id) {
            *counts.get_mut(&exercise.muscle_group).unwrap() += 1;
        }
    }
    counts
}

#[cfg(test)]
mod tests {
    use super::*;

    fn date(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }
    fn set(day: &str, weight_kg: f64, reps: u32) -> LoggedSet {
        LoggedSet {
            id: day.into(),
            exercise_id: "bench_press".into(),
            weight_kg,
            reps,
            at: date(day).and_hms_opt(18, 0, 0).unwrap(),
        }
    }

    #[test]
    fn epley_caps_repetitions_and_single_is_weight() {
        assert_eq!(estimated_one_rep_max(100.0, 1), 100.0);
        assert_eq!(estimated_one_rep_max(100.0, 20), 140.0);
        assert_eq!(estimated_one_rep_max(0.0, 10), 0.0);
    }
    #[test]
    fn streak_and_monday_are_calendar_based() {
        let days = [date("2026-03-28"), date("2026-03-29")]
            .into_iter()
            .collect();
        assert_eq!(training_streak(&days, date("2026-03-30")), 2);
        assert_eq!(week_start(date("2026-03-29")), date("2026-03-23"));
    }
    #[test]
    fn session_records_and_ties() {
        let sets = [
            set("2026-01-01", 100.0, 1),
            set("2026-01-02", 110.0, 1),
            set("2026-01-03", 110.0, 1),
        ];
        assert!(records_on(&sets, date("2026-01-01")).is_empty());
        assert_eq!(records_on(&sets, date("2026-01-02")), vec!["bench_press"]);
        assert!(records_on(&sets, date("2026-01-03")).is_empty());
        assert_eq!(exercise_records(&sets)[0].best.day, date("2026-01-02"));
    }
    #[test]
    fn flutter_json_decodes_and_roundtrips() {
        let input = r#"{"version":1,"customExercises":[],"sets":[{"id":"s","exerciseId":"bench_press","weightKg":20,"reps":5,"at":"2026-03-29T18:00:00.000"}],"bodyWeights":[{"day":"2026-03-29T00:00:00.000","kg":70.5}]}"#;
        let snapshot: Snapshot = serde_json::from_str(input).unwrap();
        assert_eq!(
            serde_json::from_str::<Snapshot>(&serde_json::to_string(&snapshot).unwrap()).unwrap(),
            snapshot
        );
    }
}
