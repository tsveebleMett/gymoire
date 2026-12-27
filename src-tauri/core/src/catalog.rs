use crate::{Exercise, MuscleGroup};

pub fn catalog() -> Vec<Exercise> {
    use MuscleGroup::*;
    [
        ("bench_press", "Bankdrücken (Langhantel)", Chest),
        ("incline_db_press", "Schrägbankdrücken (Kurzhantel)", Chest),
        ("chest_press_machine", "Brustpresse (Maschine)", Chest),
        ("butterfly", "Butterfly (Maschine)", Chest),
        ("cable_fly", "Kabelzug-Flys", Chest),
        ("dips", "Dips", Chest),
        ("push_up", "Liegestütze", Chest),
        ("deadlift", "Kreuzheben", Back),
        ("barbell_row", "Langhantelrudern", Back),
        ("db_row", "Einarmiges Kurzhantelrudern", Back),
        ("lat_pulldown", "Latzug", Back),
        ("seated_cable_row", "Rudern am Kabel (sitzend)", Back),
        ("pull_up", "Klimmzüge", Back),
        ("back_extension", "Rückenstrecker", Back),
        ("squat", "Kniebeuge (Langhantel)", Legs),
        ("leg_press", "Beinpresse", Legs),
        ("romanian_deadlift", "Rumänisches Kreuzheben", Legs),
        ("leg_extension", "Beinstrecker", Legs),
        ("leg_curl", "Beinbeuger", Legs),
        ("lunges", "Ausfallschritte", Legs),
        ("hip_thrust", "Hip Thrust", Legs),
        ("calf_raise", "Wadenheben", Legs),
        ("overhead_press", "Schulterdrücken (Langhantel)", Shoulders),
        (
            "db_shoulder_press",
            "Schulterdrücken (Kurzhantel)",
            Shoulders,
        ),
        ("lateral_raise", "Seitheben", Shoulders),
        ("face_pull", "Face Pulls", Shoulders),
        ("reverse_fly", "Reverse Butterfly", Shoulders),
        ("barbell_curl", "Bizepscurls (Langhantel)", Arms),
        ("db_curl", "Bizepscurls (Kurzhantel)", Arms),
        ("hammer_curl", "Hammercurls", Arms),
        ("triceps_pushdown", "Trizepsdrücken am Kabel", Arms),
        ("skull_crusher", "French Press", Arms),
        ("plank", "Unterarmstütz (Plank)", Core),
        ("crunch_machine", "Crunch-Maschine", Core),
        ("hanging_leg_raise", "Hängendes Beinheben", Core),
        ("cable_crunch", "Kabel-Crunch", Core),
    ]
    .into_iter()
    .map(|(id, name, muscle_group)| Exercise {
        id: id.into(),
        name: name.into(),
        muscle_group,
    })
    .collect()
}

pub(crate) fn normalize(value: &str) -> String {
    let mut result = String::new();
    for c in value.to_lowercase().chars() {
        match c {
            'ä' => result.push_str("ae"),
            'ö' => result.push_str("oe"),
            'ü' => result.push_str("ue"),
            'ß' => result.push_str("ss"),
            'a'..='z' | '0'..='9' | ' ' => result.push(c),
            _ => result.push(' '),
        }
    }
    result
}

pub fn search(exercises: &[Exercise], query: &str, group: Option<MuscleGroup>) -> Vec<Exercise> {
    let normalized = normalize(query);
    let words: Vec<_> = normalized.split_whitespace().collect();
    let mut matches: Vec<_> = exercises
        .iter()
        .filter(|e| {
            group.as_ref().is_none_or(|g| *g == e.muscle_group)
                && words.iter().all(|word| normalize(&e.name).contains(word))
        })
        .cloned()
        .collect();
    matches.sort_by(|a, b| a.name.cmp(&b.name));
    matches
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn catalog_search_matches_umlauts_and_words() {
        let matches = search(&catalog(), "schraeg kurz", None);
        assert_eq!(matches.len(), 1);
        assert_eq!(matches[0].id, "incline_db_press");
        assert_eq!(catalog().len(), 36);
    }
}
