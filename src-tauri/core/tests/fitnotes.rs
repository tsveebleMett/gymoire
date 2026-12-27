use chrono::{NaiveDate, NaiveDateTime};
use gymoire_core::{
    api, catalog, fitnotes,
    repository::{Repository, SaveStore},
    MuscleGroup, Snapshot,
};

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
fn day(d: u32) -> NaiveDate {
    NaiveDate::from_ymd_opt(2026, 12, d).unwrap()
}
fn now() -> NaiveDateTime {
    day(27).and_hms_opt(12, 0, 0).unwrap()
}
fn sets(rows: &str) -> Vec<String> {
    vec![format!(
        "Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time\n{rows}"
    )]
}
fn body(rows: &str) -> Vec<String> {
    vec![format!("Date,Time,Measurement,Value,Unit\n{rows}")]
}

fn replace(files: &[String]) -> (Snapshot, fitnotes::ImportSummary) {
    fitnotes::replace(&Snapshot::default(), files, false, now()).unwrap()
}

#[test]
fn sets_map_to_catalog_or_new_exercises_in_order() {
    let files = sets(
        "2026-12-20,Barbell Squat,Legs,100.0,kgs,5,,,\n\
         2026-12-20,Hacksquat,Legs,60.0,kgs,8,,,\n\
         2026-12-20,Hacksquat,Legs,62.5,kgs,8,,,",
    );
    let (next, summary) = replace(&files);
    assert_eq!(summary.new_sets, 3);
    assert_eq!(summary.new_exercises, ["Hacksquat"]);
    assert_eq!(
        (summary.first_day, summary.last_day),
        (Some(day(20)), Some(day(20)))
    );
    assert_eq!(next.sets[0].exercise_id, "squat");
    assert_eq!(next.sets[1].exercise_id, next.custom_exercises[0].id);
    assert!(next.sets.windows(2).all(|w| w[0].at < w[1].at));
}

#[test]
fn import_replaces_training_and_can_be_undone() {
    let mut repo = Repository::open(Memory::default(), now).unwrap();
    repo.add_set("squat".into(), 60.0, 5, Some(day(19)))
        .unwrap();
    repo.add_exercise("Alt".into(), MuscleGroup::Arms).unwrap();
    repo.set_weight(day(19), 85.0).unwrap();
    let before = repo.snapshot.clone();
    let files = sets(
        "2026-12-20,Deadlift,Back,82.5,kgs,5,,,\n\
         2026-12-20,Deadlift,Back,82.5,kgs,5,,,",
    );
    let summary = repo.import_fitnotes(&files, false).unwrap();
    assert_eq!(
        (
            summary.new_sets,
            summary.deleted_sets,
            summary.deleted_exercises
        ),
        (2, 1, 1)
    );
    assert!(repo
        .snapshot
        .sets
        .iter()
        .all(|s| s.exercise_id == "deadlift"));
    assert!(repo.snapshot.custom_exercises.is_empty());
    // No body tracker file was selected, so the weights stay.
    assert_eq!(repo.snapshot.body_weights, before.body_weights);
    repo.restore_snapshot(before.clone()).unwrap();
    assert_eq!(repo.snapshot, before);
}

#[test]
fn nutrition_is_cleared_on_request_only() {
    let mut before = Snapshot::default();
    before.nutrition_goals.kcal = Some(2500.0);
    let files = sets("2026-12-20,Deadlift,Back,82.5,kgs,5,,,");
    let (kept, _) = fitnotes::replace(&before, &files, false, now()).unwrap();
    assert_eq!(kept.nutrition_goals, before.nutrition_goals);
    let (cleared, _) = fitnotes::replace(&before, &files, true, now()).unwrap();
    assert_eq!(cleared.nutrition_goals, Default::default());
}

#[test]
fn cardio_future_days_and_unknown_categories_are_skipped() {
    let files = sets(
        "2026-12-20,Stationary Bike,Cardio,,,,16.7,km,0:35:00\n\
         2026-12-28,Deadlift,Back,80.0,kgs,5,,,\n\
         2026-12-20,Yoga Flow,Mobility,0.0,kgs,5,,,\n\
         2026-12-20,Plank,Abs,,,,,,0:01:00\n\
         2026-12-20,Deadlift,Back,80.0,kgs,5,,,",
    );
    let (next, summary) = replace(&files);
    assert_eq!((summary.skipped_sets, next.sets.len()), (4, 1));
    assert!(next.custom_exercises.is_empty());
}

#[test]
fn sets_of_today_never_lie_in_the_future() {
    let files = sets(
        "2026-12-27,Deadlift,Back,80.0,kgs,5,,,\n\
         2026-12-27,Deadlift,Back,85.0,kgs,5,,,",
    );
    let (next, _) = replace(&files);
    assert!(next.sets.iter().all(|s| s.at <= now()));
}

#[test]
fn pounds_quotes_and_comments_are_understood() {
    let file = "\u{feff}Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time,Comment\n\
                2026-12-20,\"Curl, strict\",Biceps,100.0,lbs,5,,,,\"gut, \"\"leicht\"\"\nweiter\"\n"
        .to_string();
    let (next, _) = replace(&[file]);
    assert_eq!(next.custom_exercises[0].name, "Curl, strict");
    assert_eq!(next.sets[0].weight_kg, 45.359);
}

#[test]
fn body_weights_are_replaced_and_the_last_measurement_wins() {
    let mut repo = Repository::open(Memory::default(), now).unwrap();
    repo.set_weight(day(20), 85.0).unwrap();
    let files = body(
        "2026-12-20,07:00:00,Bodyweight,80.0,kgs\n\
         2026-12-21,07:00:00,Bodyweight,81.0,kgs\n\
         2026-12-21,20:00:00,Bodyweight,82.0,kgs\n\
         2026-12-21,20:00:00,Body Fat,13.0,%",
    );
    let summary = repo.import_fitnotes(&files, false).unwrap();
    assert_eq!((summary.new_weights, summary.deleted_weights), (2, 1));
    let kg: Vec<_> = repo.snapshot.body_weights.iter().map(|w| w.kg).collect();
    assert_eq!(kg, [80.0, 82.0]);
}

#[test]
fn unreadable_files_change_nothing() {
    let mut repo = Repository::open(Memory::default(), now).unwrap();
    repo.set_weight(day(20), 85.0).unwrap();
    let before = repo.snapshot.clone();
    let valid = sets("2026-12-20,Deadlift,Back,80.0,kgs,5,,,");
    for files in [
        vec![],
        vec![valid[0].clone(), "Name,Wert\na,b".into()],
        vec![valid[0].clone(), valid[0].clone()],
        sets("gestern,Deadlift,Back,80.0,kgs,5,,,"),
        sets(""),
        body(""),
    ] {
        assert!(repo.import_fitnotes(&files, true).is_err());
    }
    assert_eq!(repo.snapshot, before);
}

#[test]
fn preview_reports_without_saving() {
    let mut repo = Repository::open(Memory::default(), now).unwrap();
    let args = serde_json::json!({"files": sets("2026-12-20,Deadlift,Back,80.0,kgs,5,,,"), "clearNutrition": false});
    let preview = api::execute(&mut repo, "preview_fitnotes", args.clone(), day(27)).unwrap();
    assert_eq!(preview["newSets"], 1);
    assert!(repo.snapshot.sets.is_empty());
    let result = api::execute(&mut repo, "import_fitnotes", args, day(27)).unwrap();
    assert_eq!(preview, result);
    assert_eq!(repo.snapshot.sets.len(), 1);
}

#[test]
fn catalog_counterparts_exist_and_are_unique() {
    let ids: Vec<_> = catalog::catalog().into_iter().map(|e| e.id).collect();
    let names = [
        "Flat Barbell Bench Press,Chest",
        "Incline Dumbbell Bench Press,Chest",
        "Pec Deck,Chest",
        "Cable Crossover,Chest",
        "Parallel Bar Triceps Dip,Triceps",
        "Lat Pulldown,Back",
        "Overhead Press,Shoulders",
        "Rope Push Down,Triceps",
        "Lying Triceps Extension,Triceps",
        "Hanging Leg Raise,Abs",
    ];
    let rows: Vec<_> = names
        .iter()
        .map(|name| format!("2026-12-20,{name},10.0,kgs,5,,,"))
        .collect();
    let (next, _) = replace(&sets(&rows.join("\n")));
    assert!(next.custom_exercises.is_empty());
    let mut used: Vec<_> = next.sets.iter().map(|s| s.exercise_id.clone()).collect();
    assert!(used.iter().all(|id| ids.contains(id)));
    used.sort();
    used.dedup();
    assert_eq!(used.len(), names.len());
}
