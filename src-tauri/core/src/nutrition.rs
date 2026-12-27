use crate::Snapshot;
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;

/// Calories and macronutrients, per 100 g/ml for foods or absolute for portions.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Nutrients {
    pub kcal: f64,
    pub protein: f64,
    pub carbs: f64,
    pub fat: f64,
}

impl Nutrients {
    pub fn for_amount(self, amount: f64) -> Self {
        let factor = amount / 100.0;
        Self {
            kcal: self.kcal * factor,
            protein: self.protein * factor,
            carbs: self.carbs * factor,
            fat: self.fat * factor,
        }
    }
    fn plus(self, other: Self) -> Self {
        Self {
            kcal: self.kcal + other.kcal,
            protein: self.protein + other.protein,
            carbs: self.carbs + other.carbs,
            fat: self.fat + other.fat,
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum FoodUnit {
    G,
    Ml,
}

/// Origin of the nutrition data. It survives user corrections for attribution.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum FoodSource {
    Custom,
    OpenFoodFacts,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Food {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub brand: Option<String>,
    #[serde(default)]
    pub barcode: Option<String>,
    pub unit: FoodUnit,
    #[serde(default)]
    pub serving: Option<f64>,
    pub per100: Nutrients,
    pub source: FoodSource,
}

impl Food {
    pub fn validate(&self) -> Result<(), String> {
        if self.name.trim().is_empty() {
            return Err("Food name is empty".into());
        }
        let n = self.per100;
        if !valid_kcal(n.kcal) || ![n.protein, n.carbs, n.fat].into_iter().all(valid_macro) {
            return Err("Nutrients per 100 are out of range".into());
        }
        if self.serving.is_some_and(|s| !valid_amount(s)) {
            return Err("Serving size is out of range".into());
        }
        if let Some(code) = &self.barcode {
            if normalize_barcode(code).as_ref() != Some(code) {
                return Err("Invalid barcode".into());
            }
        }
        Ok(())
    }
}

fn valid_kcal(value: f64) -> bool {
    (0.0..=1000.0).contains(&value)
}
fn valid_macro(value: f64) -> bool {
    (0.0..=100.0).contains(&value)
}
pub fn valid_amount(value: f64) -> bool {
    value > 0.0 && value <= 10_000.0
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Meal {
    Breakfast,
    Lunch,
    Dinner,
    Snack,
}

/// Carries a copy of the food, so later product changes never alter the history.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct FoodEntry {
    pub id: String,
    pub day: NaiveDate,
    pub meal: Meal,
    pub amount: f64,
    pub food: Food,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct NutritionGoals {
    #[serde(default)]
    pub kcal: Option<f64>,
    #[serde(default)]
    pub protein: Option<f64>,
    #[serde(default)]
    pub carbs: Option<f64>,
    #[serde(default)]
    pub fat: Option<f64>,
}

impl NutritionGoals {
    pub fn validate(&self) -> Result<(), String> {
        let valid = [self.kcal, self.protein, self.carbs, self.fat]
            .into_iter()
            .flatten()
            .all(|goal| goal > 0.0 && goal <= 20_000.0);
        if valid {
            Ok(())
        } else {
            Err("Nutrition goal is out of range".into())
        }
    }
}

/// Accepts EAN-8, UPC-A and EAN-13 with a correct check digit; UPC-A becomes EAN-13.
pub fn normalize_barcode(value: &str) -> Option<String> {
    let code: String = value.chars().filter(|c| !c.is_whitespace()).collect();
    if !matches!(code.len(), 8 | 12 | 13) || !code.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let sum: u32 = code
        .bytes()
        .rev()
        .enumerate()
        .map(|(i, b)| u32::from(b - b'0') * if i % 2 == 0 { 1 } else { 3 })
        .sum();
    if sum % 10 != 0 {
        return None;
    }
    Some(if code.len() == 12 {
        format!("0{code}")
    } else {
        code
    })
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct ParsedProduct {
    pub food: Food,
    /// Fields the database lacks or reports implausibly; the user must supply them.
    pub missing: Vec<&'static str>,
}

/// Converts an untrusted Open Food Facts v2 response. `None` means unknown product.
pub fn parse_product(barcode: &str, body: &str) -> Result<Option<ParsedProduct>, String> {
    let barcode = normalize_barcode(barcode).ok_or("Invalid barcode")?;
    let root: Value = serde_json::from_str(body).map_err(|e| e.to_string())?;
    if number(&root["status"]) == Some(0.0) {
        return Ok(None);
    }
    let product = &root["product"];
    if !product.is_object() {
        return Err("Unexpected product response".into());
    }
    let mut missing = Vec::new();
    let nutriments = &product["nutriments"];
    let mut required = |name: &'static str, value: Option<f64>| {
        value.unwrap_or_else(|| {
            missing.push(name);
            0.0
        })
    };
    let name = text(&product["product_name_de"]).or_else(|| text(&product["product_name"]));
    let kcal = number(&nutriments["energy-kcal_100g"])
        .or_else(|| number(&nutriments["energy-kj_100g"]).map(|kj| kj / 4.184))
        .filter(|v| valid_kcal(*v));
    let macro_value = |key: &str| number(&nutriments[key]).filter(|v| valid_macro(*v));
    let per100 = Nutrients {
        kcal: required("kcal", kcal),
        protein: required("protein", macro_value("proteins_100g")),
        carbs: required("carbs", macro_value("carbohydrates_100g")),
        fat: required("fat", macro_value("fat_100g")),
    };
    if name.is_none() {
        missing.push("name");
    }
    let is_ml = |key: &str| {
        product[key]
            .as_str()
            .is_some_and(|unit| unit.trim().eq_ignore_ascii_case("ml"))
    };
    Ok(Some(ParsedProduct {
        food: Food {
            id: format!("off-{barcode}"),
            name: name.unwrap_or_default(),
            brand: text(&product["brands"]),
            barcode: Some(barcode),
            unit: if is_ml("product_quantity_unit") || is_ml("serving_quantity_unit") {
                FoodUnit::Ml
            } else {
                FoodUnit::G
            },
            serving: number(&product["serving_quantity"]).filter(|v| valid_amount(*v)),
            per100,
            source: FoodSource::OpenFoodFacts,
        },
        missing,
    }))
}

// The database mixes numbers and numeric strings.
fn number(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str()?.trim().parse().ok())
        .filter(|v: &f64| v.is_finite())
}
fn text(value: &Value) -> Option<String> {
    let text: String = value.as_str()?.trim().chars().take(120).collect();
    (!text.is_empty()).then_some(text)
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct KnownFood {
    pub food: Food,
    pub last_amount: Option<f64>,
}

/// Logged foods, latest first, followed by unused custom foods by name. Custom
/// foods replace database products with the same barcode, appear in their current
/// version and vanish once deleted.
pub fn known_foods(snapshot: &Snapshot) -> Vec<KnownFood> {
    let mut entries: Vec<_> = snapshot.food_entries.iter().collect();
    entries.reverse();
    entries.sort_by_key(|e| std::cmp::Reverse(e.day));
    let mut seen = HashSet::new();
    let mut known = Vec::new();
    for entry in entries {
        let own = snapshot.custom_foods.iter().find(|f| {
            f.id == entry.food.id || (f.barcode.is_some() && f.barcode == entry.food.barcode)
        });
        let logged = entry.food.id.starts_with("off-").then_some(&entry.food);
        if let Some(food) = own.or(logged) {
            if !seen.insert(food.id.as_str()) {
                continue;
            }
            known.push(KnownFood {
                food: food.clone(),
                last_amount: Some(entry.amount),
            });
        }
    }
    let mut unused: Vec<_> = snapshot
        .custom_foods
        .iter()
        .filter(|f| !seen.contains(f.id.as_str()))
        .collect();
    unused.sort_by_key(|f| f.name.to_lowercase());
    known.extend(unused.into_iter().map(|food| KnownFood {
        food: food.clone(),
        last_amount: None,
    }));
    known
}

pub fn search_foods(snapshot: &Snapshot, query: &str) -> Vec<KnownFood> {
    let query = crate::catalog::normalize(query);
    let words: Vec<_> = query.split_whitespace().collect();
    let mut foods = known_foods(snapshot);
    foods.retain(|known| {
        let brand = known.food.brand.as_deref().unwrap_or_default();
        let name = crate::catalog::normalize(&format!("{} {brand}", known.food.name));
        words.iter().all(|word| name.contains(word))
    });
    foods
}

/// Finds a scanned food offline; the user's own correction wins over the database.
pub fn find_food(snapshot: &Snapshot, barcode: &str) -> Option<KnownFood> {
    let barcode = normalize_barcode(barcode)?;
    known_foods(snapshot)
        .into_iter()
        .find(|known| known.food.barcode.as_ref() == Some(&barcode))
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct EntryNutrition {
    pub entry: FoodEntry,
    pub nutrients: Nutrients,
}
#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct MealNutrition {
    pub meal: Meal,
    pub entries: Vec<EntryNutrition>,
    pub totals: Nutrients,
}
#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct DayNutrition {
    pub meals: Vec<MealNutrition>,
    pub totals: Nutrients,
    pub goals: NutritionGoals,
}

pub fn day_nutrition(snapshot: &Snapshot, day: NaiveDate) -> DayNutrition {
    let meals: Vec<_> = [Meal::Breakfast, Meal::Lunch, Meal::Dinner, Meal::Snack]
        .into_iter()
        .map(|meal| {
            let entries: Vec<_> = snapshot
                .food_entries
                .iter()
                .filter(|e| e.day == day && e.meal == meal)
                .map(|e| EntryNutrition {
                    entry: e.clone(),
                    nutrients: e.food.per100.for_amount(e.amount),
                })
                .collect();
            let totals = entries
                .iter()
                .fold(Nutrients::default(), |sum, e| sum.plus(e.nutrients));
            MealNutrition {
                meal,
                entries,
                totals,
            }
        })
        .collect();
    DayNutrition {
        totals: meals
            .iter()
            .fold(Nutrients::default(), |sum, m| sum.plus(m.totals)),
        meals,
        goals: snapshot.nutrition_goals,
    }
}
