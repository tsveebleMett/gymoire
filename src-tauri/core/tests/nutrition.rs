use chrono::{NaiveDate, NaiveDateTime};
use gymoire_core::api;
use gymoire_core::nutrition::*;
use gymoire_core::repository::{Repository, SaveStore};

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
fn repo(data: Option<&str>) -> Repository<Memory, impl Fn() -> NaiveDateTime> {
    Repository::open(Memory(data.map(Into::into)), || {
        day(20).and_hms_opt(12, 0, 0).unwrap()
    })
    .unwrap()
}
fn product(nutriments: &str) -> String {
    format!(
        r#"{{"status":1,"product":{{"product_name":"Spread","product_name_de":" Aufstrich ","brands":"Brand",
        "product_quantity_unit":"g","serving_quantity":"15","nutriments":{nutriments}}}}}"#
    )
}
const FULL: &str =
    r#"{"energy-kcal_100g":539,"proteins_100g":"6.3","carbohydrates_100g":57.5,"fat_100g":30.9}"#;
const CODE: &str = "4008400402222";
fn spread() -> Food {
    parse_product(CODE, &product(FULL)).unwrap().unwrap().food
}

#[test]
fn barcodes_need_a_known_length_and_check_digit() {
    assert_eq!(normalize_barcode(CODE).as_deref(), Some(CODE));
    assert_eq!(normalize_barcode(" 4008400 402222 ").as_deref(), Some(CODE));
    assert_eq!(normalize_barcode("96385074").as_deref(), Some("96385074"));
    // UPC-A and its EAN-13 spelling are the same product.
    assert_eq!(
        normalize_barcode("036000291452").as_deref(),
        Some("0036000291452")
    );
    for bad in [
        "4008400402223",
        "",
        "123",
        "https://example.com",
        "４００８４００４０２２２２",
    ] {
        assert_eq!(normalize_barcode(bad), None, "{bad}");
    }
}

#[test]
fn product_is_parsed_with_german_name_and_numeric_strings() {
    let parsed = parse_product(CODE, &product(FULL)).unwrap().unwrap();
    assert!(parsed.missing.is_empty());
    let food = parsed.food;
    assert_eq!(food.name, "Aufstrich");
    assert_eq!(food.serving, Some(15.0));
    assert_eq!(food.unit, FoodUnit::G);
    assert_eq!(food.per100.protein, 6.3);
    let portion = food.per100.for_amount(15.0);
    assert!((portion.kcal - 80.85).abs() < 1e-9);
}

#[test]
fn incomplete_or_implausible_products_name_the_missing_fields() {
    let body = product(r#"{"energy-kj_100g":418.4,"proteins_100g":-1,"fat_100g":900}"#);
    let parsed = parse_product(CODE, &body).unwrap().unwrap();
    assert!((parsed.food.per100.kcal - 100.0).abs() < 1e-9);
    assert_eq!(parsed.missing, ["protein", "carbs", "fat"]);
    let bare = parse_product(CODE, r#"{"status":1,"product":{}}"#);
    assert!(bare.unwrap().unwrap().missing.contains(&"name"));
    assert_eq!(parse_product(CODE, r#"{"status":0}"#).unwrap(), None);
    assert!(parse_product(CODE, "<html>").is_err());
    assert!(parse_product(CODE, "{}").is_err());
}

#[test]
fn drinks_are_measured_in_millilitres() {
    let body = product(FULL).replace(
        r#""product_quantity_unit":"g""#,
        r#""product_quantity_unit":"ml""#,
    );
    let food = parse_product(CODE, &body).unwrap().unwrap().food;
    assert_eq!(food.unit, FoodUnit::Ml);
}

#[test]
fn version_one_data_without_nutrition_still_opens_and_survives() {
    let old = r#"{"version":1,"customExercises":[],"sets":[{"id":"s","exerciseId":"squat","weightKg":20,"reps":5,"at":"2026-03-29T18:00:00.000"}],"bodyWeights":[]}"#;
    let mut repo = repo(Some(old));
    repo.add_food_entry(spread(), 15.0, Meal::Breakfast, day(20))
        .unwrap();
    let json = serde_json::to_string(&repo.snapshot).unwrap();
    let reopened = self::repo(Some(&json));
    assert_eq!(reopened.snapshot, repo.snapshot);
    assert_eq!(reopened.snapshot.sets.len(), 1);
}

#[test]
fn day_totals_group_by_meal_and_ignore_other_days() {
    let mut repo = repo(None);
    repo.add_food_entry(spread(), 100.0, Meal::Breakfast, day(20))
        .unwrap();
    repo.add_food_entry(spread(), 50.0, Meal::Snack, day(20))
        .unwrap();
    repo.add_food_entry(spread(), 50.0, Meal::Snack, day(19))
        .unwrap();
    let goals = NutritionGoals {
        kcal: Some(2200.0),
        ..Default::default()
    };
    repo.set_nutrition_goals(goals).unwrap();
    let result = day_nutrition(&repo.snapshot, day(20));
    assert_eq!(result.meals.len(), 4);
    assert_eq!(result.meals[0].totals.kcal, 539.0);
    assert_eq!(result.meals[3].entries.len(), 1);
    assert_eq!(result.totals.kcal, 808.5);
    assert_eq!(result.goals, goals);
}

#[test]
fn corrections_win_over_the_database_but_never_change_history() {
    let mut repo = repo(None);
    repo.add_food_entry(spread(), 15.0, Meal::Lunch, day(19))
        .unwrap();
    let found = find_food(&repo.snapshot, CODE).unwrap();
    assert_eq!(found.last_amount, Some(15.0));

    let mut corrected = spread();
    corrected.per100.kcal = 500.0;
    let own = repo.save_food(corrected.clone()).unwrap();
    assert!(own.id.starts_with("food-"));
    assert_eq!(own.source, FoodSource::OpenFoodFacts);
    assert_eq!(find_food(&repo.snapshot, CODE).unwrap().food, own);
    assert_eq!(search_foods(&repo.snapshot, "").len(), 1);
    assert!((day_nutrition(&repo.snapshot, day(19)).totals.kcal - 80.85).abs() < 1e-9);

    // Correcting the database product again replaces, not duplicates.
    repo.save_food(corrected).unwrap();
    assert_eq!(repo.snapshot.custom_foods.len(), 1);
    let own = repo.snapshot.custom_foods[0].clone();
    repo.delete_food(&own.id).unwrap();
    assert_eq!(
        find_food(&repo.snapshot, CODE).unwrap().food.id,
        spread().id
    );
    repo.save_food(own.clone()).unwrap();
    assert_eq!(repo.snapshot.custom_foods, [own]);
}

#[test]
fn search_lists_recent_foods_first_then_unused_custom_foods() {
    let mut repo = repo(None);
    let mut quark = spread();
    quark.name = "Magerquark".into();
    quark.barcode = None;
    quark.source = FoodSource::Custom;
    let quark = repo.save_food(quark).unwrap();
    repo.add_food_entry(spread(), 15.0, Meal::Lunch, day(19))
        .unwrap();
    let names = |query: &str| {
        search_foods(&repo.snapshot, query)
            .into_iter()
            .map(|k| k.food.name)
            .collect::<Vec<_>>()
    };
    assert_eq!(names(""), ["Aufstrich", "Magerquark"]);
    assert_eq!(names("QUARK"), ["Magerquark"]);
    repo.add_food_entry(quark, 250.0, Meal::Dinner, day(20))
        .unwrap();
    let recent = search_foods(&repo.snapshot, "");
    assert_eq!(recent[0].food.name, "Magerquark");
    assert_eq!(recent[0].last_amount, Some(250.0));
}

#[test]
fn entries_can_be_changed_deleted_and_restored() {
    let mut repo = repo(None);
    let mut entry = repo
        .add_food_entry(spread(), 15.0, Meal::Lunch, day(20))
        .unwrap();
    entry.amount = 30.0;
    entry.meal = Meal::Dinner;
    repo.update_food_entry(entry.clone()).unwrap();
    assert_eq!(repo.snapshot.food_entries, [entry.clone()]);
    repo.delete_food_entry(&entry.id).unwrap();
    repo.restore_food_entry(entry.clone()).unwrap();
    repo.restore_food_entry(entry.clone()).unwrap();
    assert_eq!(repo.snapshot.food_entries, [entry]);
}

#[test]
fn invalid_input_is_rejected_without_saving() {
    let mut repo = repo(None);
    for amount in [0.0, -5.0, f64::NAN, f64::INFINITY, 10_001.0] {
        assert!(repo
            .add_food_entry(spread(), amount, Meal::Lunch, day(20))
            .is_err());
    }
    let mut food = spread();
    food.name = "  ".into();
    assert!(repo.save_food(food).is_err());
    let mut food = spread();
    food.per100.fat = 101.0;
    assert!(repo.save_food(food).is_err());
    let goals = NutritionGoals {
        kcal: Some(0.0),
        ..Default::default()
    };
    assert!(repo.set_nutrition_goals(goals).is_err());
    assert_eq!(repo.snapshot, Default::default());
}

#[test]
fn shared_api_exposes_nutrition() {
    let mut repo = repo(None);
    let today = day(20);
    let mut run = |op: &str, args| api::execute(&mut repo, op, args, today).unwrap();
    let parsed = run(
        "parse_product",
        serde_json::json!({"barcode": CODE, "body": product(FULL)}),
    );
    assert_eq!(parsed["food"]["source"], "openfoodfacts");
    run(
        "add_food_entry",
        serde_json::json!({"food": parsed["food"], "amount": 100, "meal": "snack", "day": "2026-12-20"}),
    );
    let result = run("nutrition_day", serde_json::json!({"day": "2026-12-20"}));
    assert_eq!(result["totals"]["kcal"], 539.0);
    assert!(run("find_food", serde_json::json!({"barcode": "96385074"})).is_null());
}
