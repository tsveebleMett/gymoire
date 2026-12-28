use chrono::{NaiveDate, NaiveDateTime};
use gymoire_core::repository::{Repository, SaveStore};
use gymoire_core::*;
use std::{cell::Cell, collections::HashSet};

fn date(s: &str) -> NaiveDate {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
}
fn set(id: &str, exercise: &str, day: &str, minute: u32, weight_kg: f64, reps: u32) -> LoggedSet {
    LoggedSet {
        id: id.into(),
        exercise_id: exercise.into(),
        at: date(day).and_hms_opt(18, minute, 0).unwrap(),
        weight_kg,
        reps,
    }
}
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
fn search_filters_and_ids_unique() {
    let exercises = catalog::catalog();
    assert_eq!(
        catalog::search(&exercises, "KURZ bankdruecken", None)[0].id,
        "incline_db_press"
    );
    let arms = catalog::search(&exercises, "", Some(MuscleGroup::Arms));
    assert!(!arms.is_empty() && arms.iter().all(|e| e.muscle_group == MuscleGroup::Arms));
    assert_eq!(
        exercises
            .iter()
            .map(|e| &e.id)
            .collect::<HashSet<_>>()
            .len(),
        exercises.len()
    );
}

#[test]
fn grouping_preserves_first_exercise_and_set_order() {
    let sets = [
        set("3", "bench", "2026-11-22", 20, 10.0, 10),
        set("1", "squat", "2026-11-22", 0, 10.0, 10),
        set("2", "bench", "2026-11-22", 10, 10.0, 10),
        set("4", "squat", "2026-11-22", 30, 10.0, 10),
    ];
    let blocks = group_by_exercise(&sets);
    assert_eq!(
        blocks.iter().map(|b| b.0.as_str()).collect::<Vec<_>>(),
        ["squat", "bench"]
    );
    assert_eq!(
        blocks[0]
            .1
            .iter()
            .map(|s| s.id.as_str())
            .collect::<Vec<_>>(),
        ["1", "4"]
    );
}

#[test]
fn streak_ends_today_or_yesterday_and_week_crosses_dst() {
    let days = ["2026-11-19", "2026-11-20", "2026-11-21"]
        .into_iter()
        .map(date)
        .collect();
    assert_eq!(training_streak(&days, date("2026-11-22")), 3);
    assert_eq!(training_streak(&days, date("2026-11-23")), 0);
    assert_eq!(week_start(date("2026-03-29")), date("2026-03-23"));
    assert_eq!(week_start(date("2026-11-22")), date("2026-11-16"));
}

#[test]
fn session_order_best_set_and_volume() {
    let sets = [
        set("a", "bench_press", "2026-11-20", 10, 60.0, 8),
        set("b", "bench_press", "2026-11-13", 0, 55.0, 10),
        set("c", "squat", "2026-11-20", 0, 90.0, 5),
        set("d", "bench_press", "2026-11-20", 0, 62.5, 6),
    ];
    let sessions = exercise_sessions(&sets, "bench_press");
    assert_eq!(
        sessions.iter().map(|s| s.day).collect::<Vec<_>>(),
        [date("2026-11-13"), date("2026-11-20")]
    );
    assert_eq!(sessions[1].sets[0].weight_kg, 62.5);
    assert_eq!(sessions[1].best_set.weight_kg, 60.0);
    assert_eq!(sessions[1].volume, 855.0);
}

#[test]
fn records_include_bodyweight_improvement() {
    let sets = [
        set("a", "bench_press", "2026-11-02", 0, 50.0, 10),
        set("b", "bench_press", "2026-11-09", 0, 60.0, 8),
        set("c", "bench_press", "2026-11-16", 0, 57.5, 8),
        set("d", "pull_up", "2026-11-03", 0, 0.0, 6),
        set("e", "pull_up", "2026-11-17", 0, 0.0, 9),
    ];
    let records = exercise_records(&sets);
    assert_eq!(
        records
            .iter()
            .map(|r| r.exercise_id.as_str())
            .collect::<Vec<_>>(),
        ["pull_up", "bench_press"]
    );
    assert!(records[0].best.bodyweight);
    assert_eq!(records[0].improvement, 3.0);
    assert_eq!(records[1].best.day, date("2026-11-09"));
    assert!(
        (records[1].improvement - (60.0 * (1.0 + 8.0 / 30.0) - 50.0 * (1.0 + 10.0 / 30.0))).abs()
            < 1e-9
    );
}

#[test]
fn weekly_and_comparison_totals() {
    let sets = [
        set("a", "squat", "2026-11-09", 0, 100.0, 5),
        set("b", "squat", "2026-11-16", 0, 100.0, 5),
        set("c", "squat", "2026-11-16", 5, 100.0, 5),
        set("d", "bench_press", "2026-11-22", 0, 60.0, 10),
        set("e", "squat", "2026-11-02", 0, 100.0, 5),
    ];
    let weeks = weekly_summaries(&sets, date("2026-11-22"), 3);
    assert_eq!(
        weeks
            .iter()
            .map(|w| w.totals.training_days)
            .collect::<Vec<_>>(),
        [1, 1, 2]
    );
    assert_eq!(
        weeks.iter().map(|w| w.totals.sets).collect::<Vec<_>>(),
        [1, 1, 3]
    );
    assert_eq!(weeks[2].totals.volume, 1600.0);
}

#[test]
fn overview_covers_exact_days_and_picks_readable_bars() {
    let sets = [
        set("a", "squat", "2026-11-08", 0, 100.0, 5),
        set("b", "squat", "2026-11-09", 0, 100.0, 5),
        set("c", "bench_press", "2026-11-16", 0, 60.0, 10),
        set("d", "squat", "2026-11-22", 0, 100.0, 5),
        set("e", "squat", "2026-11-23", 0, 100.0, 5),
    ];
    let exercises = catalog::catalog();
    let overview = |from, to| training_overview(&sets, &exercises, from, date(to));
    let range = overview(Some(date("2026-11-10")), "2026-11-22");
    assert_eq!(range.current.training_days, 2);
    assert_eq!(range.current.volume, 1100.0);
    assert_eq!(range.previous.unwrap().training_days, 2);
    assert_eq!(range.muscles[&MuscleGroup::Legs], 1);
    assert_eq!(range.bar_unit, BarUnit::Week);
    // The first week counts as a whole although the range starts on Tuesday.
    assert_eq!(
        range.bars.iter().map(|b| b.per_week).collect::<Vec<_>>(),
        [1.0, 2.0]
    );

    let all = overview(None, "2026-11-23");
    assert_eq!(all.from, date("2026-11-08"));
    assert_eq!(all.current.training_days, 5);
    assert!(all.previous.is_none());

    let year = overview(Some(date("2025-11-24")), "2026-11-23");
    assert_eq!((year.bar_unit, year.bars.len()), (BarUnit::Month, 13));
    assert!((year.bars[12].per_week - 5.0 * 7.0 / 23.0).abs() < 1e-9);
    // One covered day of a month is averaged over a week, not extrapolated.
    let edge = overview(Some(date("2025-11-24")), "2026-11-08");
    assert!((edge.bars[12].per_week - 7.0 / 8.0).abs() < 1e-9);
    let single = overview(Some(date("2026-11-23")), "2027-07-01");
    assert_eq!(single.bars[0].per_week, 7.0 / 8.0);

    let long = overview(Some(date("2021-11-24")), "2026-11-23");
    assert_eq!((long.bar_unit, long.bars.len()), (BarUnit::Year, 6));
    assert!(overview(Some(date("2026-12-01")), "2026-11-01")
        .bars
        .is_empty());
}

#[test]
fn all_muscle_groups_including_zero_and_unknown_exercises() {
    let sets = [
        set("a", "squat", "2026-11-20", 0, 100.0, 5),
        set("b", "leg_press", "2026-11-20", 0, 150.0, 10),
        set("c", "bench_press", "2026-11-20", 0, 60.0, 8),
        set("d", "unknown", "2026-11-20", 0, 10.0, 10),
    ];
    let counts = sets_per_muscle_group(&sets, &catalog::catalog());
    assert_eq!(counts.len(), 6);
    assert_eq!(counts[&MuscleGroup::Legs], 2);
    assert_eq!(counts[&MuscleGroup::Chest], 1);
    assert_eq!(counts[&MuscleGroup::Core], 0);
}

#[test]
fn persistence_exercise_weight_set_and_undo() {
    let now = date("2026-11-22").and_hms_opt(18, 30, 0).unwrap();
    let mut repo = Repository::open(Memory::default(), || now).unwrap();
    let exercise = repo
        .add_exercise("  Landmine Press ".into(), MuscleGroup::Shoulders)
        .unwrap();
    let mut logged = repo.add_set(exercise.id.clone(), 22.5, 8, None).unwrap();
    repo.set_weight(now.date(), 81.4).unwrap();
    logged.reps = 10;
    repo.update_set(logged.clone()).unwrap();
    repo.delete_set(&logged.id).unwrap();
    assert!(repo.sets_on(now.date()).is_empty());
    repo.restore_set(logged.clone()).unwrap();
    let saved = serde_json::to_string(&repo.snapshot).unwrap();
    let reopened = Repository::open(Memory(Some(saved)), || now).unwrap();
    assert_eq!(reopened.exercises().last().unwrap().name, "Landmine Press");
    assert_eq!(reopened.sets_on(now.date())[0], logged);
    assert_eq!(reopened.snapshot.body_weights[0].kg, 81.4);
}

#[test]
fn recent_exercises_follow_latest_use() {
    let clock = Cell::new(date("2026-11-20").and_hms_opt(18, 0, 0).unwrap());
    let mut repo = Repository::open(Memory::default(), || clock.get()).unwrap();
    repo.add_set("bench_press".into(), 60.0, 10, None).unwrap();
    clock.set(date("2026-11-21").and_hms_opt(18, 0, 0).unwrap());
    repo.add_set("squat".into(), 90.0, 8, None).unwrap();
    clock.set(date("2026-11-22").and_hms_opt(18, 0, 0).unwrap());
    repo.add_set("bench_press".into(), 62.5, 8, None).unwrap();
    assert_eq!(repo.last_set_for("bench_press").unwrap().weight_kg, 62.5);
    assert_eq!(
        repo.recent_exercises()
            .iter()
            .map(|e| e.id.as_str())
            .collect::<Vec<_>>(),
        ["bench_press", "squat"]
    );
}

#[test]
fn save_errors_do_not_mutate_memory() {
    struct Fail;
    impl SaveStore for Fail {
        fn load(&self) -> Result<Option<String>, String> {
            Ok(None)
        }
        fn save(&mut self, _: &str) -> Result<(), String> {
            Err("disk full".into())
        }
    }
    let now: NaiveDateTime = date("2026-11-22").and_hms_opt(18, 0, 0).unwrap();
    let mut repo = Repository::open(Fail, || now).unwrap();
    assert!(repo.add_set("squat".into(), 100.0, 5, None).is_err());
    assert!(repo.snapshot.sets.is_empty());
}

#[test]
fn file_store_replaces_and_reopens() {
    use gymoire_core::repository::FsStore;
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("gymoire.json");
    let now = date("2026-11-22").and_hms_opt(18, 0, 0).unwrap();
    let mut repo = Repository::open(FsStore(path.clone()), || now).unwrap();
    repo.set_weight(now.date(), 80.0).unwrap();
    repo.set_weight(now.date(), 81.0).unwrap();
    let reopened = Repository::open(FsStore(path), || now).unwrap();
    assert_eq!(reopened.snapshot.body_weights.len(), 1);
    assert_eq!(reopened.snapshot.body_weights[0].kg, 81.0);
}

#[test]
fn shared_api_writes_and_reads_and_checks_version() {
    let now = date("2026-11-22").and_hms_opt(18, 30, 0).unwrap();
    let mut repo = Repository::open(Memory::default(), || now).unwrap();
    let created = api::execute(&mut repo, "add_set", serde_json::json!({
        "exerciseId":"squat", "weightKg":100.0, "reps":5, "day":"2026-11-20"
    }), now.date()).unwrap();
    assert_eq!(created["exerciseId"], "squat");
    let loaded = api::execute(&mut repo, "sets_on", serde_json::json!({"day":"2026-11-20"}), now.date()).unwrap();
    assert_eq!(loaded.as_array().unwrap().len(), 1);
    let weeks = api::execute(&mut repo, "weekly_summaries", serde_json::json!({"weeks":4}), now.date()).unwrap();
    assert_eq!(weeks.as_array().unwrap().len(), 4);
    assert_eq!(weeks[3]["trainingDays"], 1);
    assert!(api::execute(&mut repo, "add_set", serde_json::json!({}), now.date()).is_err());
    assert!(Repository::open(Memory(Some(r#"{"version":2}"#.into())), || now).is_err());
}

#[test]
fn records_never_compare_repetitions_with_kilograms() {
    let sets = [
        set("a", "pull_up", "2026-12-01", 0, 10.0, 5),
        set("b", "pull_up", "2026-12-03", 0, 0.0, 12),
        set("c", "pull_up", "2026-12-05", 0, 0.0, 13),
        set("d", "dips", "2026-12-01", 0, 0.0, 15),
        set("e", "dips", "2026-12-03", 0, 10.0, 5),
        set("f", "dips", "2026-12-05", 0, 10.0, 6),
    ];
    // Weighted beats bodyweight only; repetitions compete with repetitions.
    assert!(records_on(&sets, date("2026-12-01")).is_empty());
    assert_eq!(records_on(&sets, date("2026-12-03")), ["dips"]);
    assert_eq!(records_on(&sets, date("2026-12-05")), ["dips", "pull_up"]);

    let records = exercise_records(&sets);
    let find = |id: &str| records.iter().find(|r| r.exercise_id == id).unwrap();
    let dips = find("dips");
    assert_eq!(dips.first.day, date("2026-12-03"));
    assert_eq!(dips.best.day, date("2026-12-05"));
    assert_eq!(dips.session_count, 3);
    assert!((dips.improvement - 10.0 / 30.0).abs() < 1e-9);
    let pull_up = find("pull_up");
    assert!(!pull_up.best.bodyweight);
    assert_eq!(pull_up.best.day, date("2026-12-01"));
    assert_eq!(pull_up.improvement, 0.0);
}

#[test]
fn past_day_sets_stay_on_their_day_and_in_order() {
    let now = date("2026-12-05").and_hms_opt(12, 0, 0).unwrap();
    let day = date("2026-12-01");
    for last in [
        day.and_hms_opt(23, 58, 0).unwrap(),
        day.and_hms_milli_opt(23, 59, 59, 900).unwrap(),
    ] {
        let mut repo = Repository::open(Memory::default(), || now).unwrap();
        let mut first = repo.add_set("squat".into(), 100.0, 5, Some(day)).unwrap();
        first.at = last;
        repo.update_set(first.clone()).unwrap();
        let second = repo.add_set("squat".into(), 100.0, 6, Some(day)).unwrap();
        let third = repo.add_set("squat".into(), 100.0, 7, Some(day)).unwrap();
        assert_eq!(
            repo.sets_on(day).iter().map(|s| &s.id).collect::<Vec<_>>(),
            [&first.id, &second.id, &third.id]
        );
        assert_eq!(repo.last_set_for("squat").unwrap().id, third.id);
    }
}
