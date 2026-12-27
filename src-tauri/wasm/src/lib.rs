use chrono::{Local, NaiveDateTime};
use gymoire_core::{
    api,
    repository::{Repository, SaveStore},
};
use wasm_bindgen::prelude::*;

struct LocalStore;
impl SaveStore for LocalStore {
    fn load(&self) -> Result<Option<String>, String> {
        web_sys::window()
            .ok_or("Window unavailable")?
            .local_storage()
            .map_err(|e| format!("{e:?}"))?
            .ok_or("Local storage unavailable")?
            .get_item("gymoire.json")
            .map_err(|e| format!("{e:?}"))
    }
    fn save(&mut self, data: &str) -> Result<(), String> {
        web_sys::window()
            .ok_or("Window unavailable")?
            .local_storage()
            .map_err(|e| format!("{e:?}"))?
            .ok_or("Local storage unavailable")?
            .set_item("gymoire.json", data)
            .map_err(|e| format!("{e:?}"))
    }
}

fn dispatch(operation: &str, args: &str) -> Result<String, JsValue> {
    let mut repo = Repository::open(
        LocalStore,
        (|| Local::now().naive_local()) as fn() -> NaiveDateTime,
    )
    .map_err(|e| JsValue::from_str(&e))?;
    let args = serde_json::from_str(args)
        .map_err(|e: serde_json::Error| JsValue::from_str(&e.to_string()))?;
    let value = api::execute(&mut repo, operation, args, Local::now().date_naive())
        .map_err(|e| JsValue::from_str(&e))?;
    serde_json::to_string(&value).map_err(|e| JsValue::from_str(&e.to_string()))
}

macro_rules! exports {
    ($($name:ident),* $(,)?) => {$(
        #[wasm_bindgen]
        pub fn $name(args: &str) -> Result<String, JsValue> {
            dispatch(stringify!($name), args)
        }
    )*};
}

exports!(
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
