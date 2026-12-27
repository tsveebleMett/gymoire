use chrono::{Local, NaiveDateTime};
use gymoire_core::{
    api,
    repository::{FsStore, Repository},
};
use std::sync::Mutex;
use tauri::{Manager, State};

struct AppState(Mutex<Repository<FsStore, fn() -> NaiveDateTime>>);

fn dispatch(
    state: State<'_, AppState>,
    operation: &str,
    args: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let mut repo = state.0.lock().map_err(|e| e.to_string())?;
    api::execute(&mut *repo, operation, args, Local::now().date_naive())
}

macro_rules! commands {
    ($($name:ident),* $(,)?) => {$(
        #[tauri::command]
        fn $name(state: State<'_, AppState>, args: serde_json::Value) -> Result<serde_json::Value, String> {
            dispatch(state, stringify!($name), args)
        }
    )*};
}

commands!(
    snapshot,
    exercises,
    search_exercises,
    sets_on,
    day_blocks,
    trained_days,
    streak,
    week_start,
    last_set_for,
    recent_exercises,
    add_set,
    update_set,
    delete_set,
    restore_set,
    add_exercise,
    body_weights,
    body_weight_on,
    set_weight,
    delete_weight,
    restore_weight,
    exercise_sessions,
    exercise_records,
    records_on,
    weekly_summaries,
    compare_periods,
    sets_per_muscle_group,
    exercise_by_id,
    normalize_barcode,
    parse_product,
    find_food,
    search_foods,
    save_food,
    delete_food,
    add_food_entry,
    update_food_entry,
    delete_food_entry,
    restore_food_entry,
    nutrition_day,
    set_nutrition_goals,
    preview_fitnotes,
    import_fitnotes,
    restore_snapshot
);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            #[cfg(target_os = "android")]
            app.handle().plugin(tauri_plugin_barcode_scanner::init())?;
            // Keep the Flutter documents directory (<package dir>/app_flutter) so
            // existing data stays readable. The package dir is the ancestor named
            // after the identifier; never go above it (outside the sandbox).
            #[cfg(target_os = "android")]
            let dir = {
                let data = app.path().app_data_dir()?;
                let id = app.config().identifier.clone();
                data.ancestors()
                    .find(|p| p.file_name().is_some_and(|n| n == id.as_str()))
                    .unwrap_or(&data)
                    .join("app_flutter")
            };
            #[cfg(not(target_os = "android"))]
            let dir = app.path().document_dir()?;
            std::fs::create_dir_all(&dir)?;
            let repo = Repository::open(
                FsStore(dir.join("gymoire.json")),
                (|| Local::now().naive_local()) as fn() -> NaiveDateTime,
            )
            .map_err(std::io::Error::other)?;
            app.manage(AppState(Mutex::new(repo)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            snapshot,
            exercises,
            search_exercises,
            sets_on,
            day_blocks,
            trained_days,
            streak,
            week_start,
            last_set_for,
            recent_exercises,
            add_set,
            update_set,
            delete_set,
            restore_set,
            add_exercise,
            body_weights,
            body_weight_on,
            set_weight,
            delete_weight,
            restore_weight,
            exercise_sessions,
            exercise_records,
            records_on,
            weekly_summaries,
            compare_periods,
            sets_per_muscle_group,
            exercise_by_id,
            normalize_barcode,
            parse_product,
            find_food,
            search_foods,
            save_food,
            delete_food,
            add_food_entry,
            update_food_entry,
            delete_food_entry,
            restore_food_entry,
            nutrition_day,
            set_nutrition_goals,
            preview_fitnotes,
            import_fitnotes,
            restore_snapshot
        ])
        .run(tauri::generate_context!())
        .expect("error running Gymoire");
}
