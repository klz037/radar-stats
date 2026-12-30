use chrono::{DateTime, Duration, Local, NaiveDate, Timelike, Utc};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
};

pub type SharedStore = std::sync::Arc<tokio::sync::Mutex<TelemetryStore>>;

const TREND_LENGTH: usize = 14;
const PLANK_TARGET_SECONDS: u32 = 120;
const CARDIO_TARGET: u32 = 4;
const STRENGTH_TARGET: u32 = 2;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Telemetry {
    pub meta: Meta,
    pub axes: Axes,
}

impl Default for Telemetry {
    fn default() -> Self {
        Self {
            meta: Meta::default(),
            axes: Axes::default(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Meta {
    pub version: String,
    pub last_updated: String,
    pub day_progress_pct: f64,
    pub overall_score: f64,
    pub overall_method: String,
    pub sync_status: SyncStatus,
}

impl Default for Meta {
    fn default() -> Self {
        Self {
            version: "3.0".into(),
            last_updated: String::new(),
            day_progress_pct: 0.0,
            overall_score: 0.0,
            overall_method: "geometric_mean".into(),
            sync_status: SyncStatus::default(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SyncStatus {
    pub chesstempo: String,
    pub leetcode: String,
    pub duolingo: String,
    #[serde(rename = "appleHealth")]
    pub apple_health: String,
}

impl Default for SyncStatus {
    fn default() -> Self {
        Self {
            chesstempo: "not_synced".into(),
            leetcode: "not_synced".into(),
            duolingo: "not_synced".into(),
            apple_health: "not_synced".into(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Axes {
    pub tactics: Tactics,
    pub analytics: Analytics,
    pub physique: Physique,
    pub discipline: Discipline,
    #[serde(alias = "acquisition")]
    pub linguistics: Linguistics,
    pub cognition: Cognition,
}

impl Default for Axes {
    fn default() -> Self {
        Self {
            tactics: Tactics::default(),
            analytics: Analytics::default(),
            physique: Physique::default(),
            discipline: Discipline::default(),
            linguistics: Linguistics::default(),
            cognition: Cognition::default(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Tactics {
    pub goal: Option<f64>,
    pub raw_metric: f64,
    pub raw_unit: String,
    pub activity_today_pct: f64,
    pub gap: Option<f64>,
    pub trend14d: Vec<f64>,
    pub last_synced: String,
}

impl Default for Tactics {
    fn default() -> Self {
        Self {
            goal: None,
            raw_metric: 0.0,
            raw_unit: "rating".into(),
            activity_today_pct: 0.0,
            gap: None,
            trend14d: zero_trend(),
            last_synced: String::new(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Analytics {
    pub goal: Option<f64>,
    pub raw_metric: f64,
    pub raw_unit: String,
    pub breakdown: DifficultyBreakdown,
    pub trend14d: Vec<f64>,
    pub last_synced: String,
}

impl Default for Analytics {
    fn default() -> Self {
        Self {
            goal: None,
            raw_metric: 0.0,
            raw_unit: "solved_7d".into(),
            breakdown: DifficultyBreakdown::default(),
            trend14d: zero_trend(),
            last_synced: String::new(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct DifficultyBreakdown {
    pub easy: u32,
    pub medium: u32,
    pub hard: u32,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Physique {
    pub components: PhysiqueComponents,
    pub trend14d: Vec<f64>,
    pub last_synced: String,
}

impl Default for Physique {
    fn default() -> Self {
        Self {
            components: PhysiqueComponents::default(),
            trend14d: zero_trend(),
            last_synced: String::new(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PhysiqueComponents {
    pub cardio: Cardio,
    pub strength: Strength,
    pub daily_floor: DailyFloor,
}

impl Default for PhysiqueComponents {
    fn default() -> Self {
        Self {
            cardio: Cardio::default(),
            strength: Strength::default(),
            daily_floor: DailyFloor::default(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Cardio {
    pub weight: f64,
    pub target_sessions7d: u32,
    pub soccer_sessions7d: u32,
    pub run_sessions7d: u32,
    pub completed_sessions7d: u32,
}

impl Default for Cardio {
    fn default() -> Self {
        Self {
            weight: 0.4,
            target_sessions7d: CARDIO_TARGET,
            soccer_sessions7d: 0,
            run_sessions7d: 0,
            completed_sessions7d: 0,
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Strength {
    pub weight: f64,
    pub target_sessions7d: u32,
    pub upper_done7d: bool,
    pub lower_done7d: bool,
    pub completed_sessions7d: u32,
}

impl Default for Strength {
    fn default() -> Self {
        Self {
            weight: 0.35,
            target_sessions7d: STRENGTH_TARGET,
            upper_done7d: false,
            lower_done7d: false,
            completed_sessions7d: 0,
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DailyFloor {
    pub weight: f64,
    pub plank_done_today: bool,
    pub plank_seconds: u32,
    pub pushup_day: u32,
    pub pushup_target_today: u32,
    pub pushup_done_today: bool,
    pub steps_today: u32,
    pub steps_target: u32,
}

impl Default for DailyFloor {
    fn default() -> Self {
        Self {
            weight: 0.25,
            plank_done_today: false,
            plank_seconds: 0,
            pushup_day: 0,
            pushup_target_today: 1,
            pushup_done_today: false,
            steps_today: 0,
            steps_target: 7000,
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Discipline {
    pub raw_metric: f64,
    pub raw_unit: String,
    pub sleep_last_night_hrs: f64,
    pub sleep_target_hrs: f64,
    pub trend14d: Vec<f64>,
    pub last_synced: String,
}

impl Default for Discipline {
    fn default() -> Self {
        Self {
            raw_metric: 0.0,
            raw_unit: "hrs_avg_7d".into(),
            sleep_last_night_hrs: 0.0,
            sleep_target_hrs: 8.0,
            trend14d: zero_trend(),
            last_synced: String::new(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Linguistics {
    pub goal: Option<f64>,
    pub raw_metric: f64,
    pub raw_unit: String,
    pub xp_today: f64,
    pub trend14d: Vec<f64>,
    pub last_synced: String,
}

impl Default for Linguistics {
    fn default() -> Self {
        Self {
            goal: None,
            raw_metric: 0.0,
            raw_unit: "streak_days".into(),
            xp_today: 0.0,
            trend14d: zero_trend(),
            last_synced: String::new(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Cognition {
    pub active_book: String,
    pub book_started_date: String,
    pub logged_today: bool,
    pub active_days7d: u32,
    pub hours_since_last_log: f64,
    pub decay_rule: DecayRule,
    pub trend14d: Vec<f64>,
    pub last_synced: String,
}

impl Default for Cognition {
    fn default() -> Self {
        Self {
            active_book: String::new(),
            book_started_date: String::new(),
            logged_today: false,
            active_days7d: 0,
            hours_since_last_log: 0.0,
            decay_rule: DecayRule::default(),
            trend14d: zero_trend(),
            last_synced: String::new(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DecayRule {
    pub boost_per_log: f64,
    pub grace_hours: f64,
    pub decay_per_missed_day: f64,
}

impl Default for DecayRule {
    fn default() -> Self {
        Self {
            boost_per_log: 20.0,
            grace_hours: 48.0,
            decay_per_missed_day: 5.0,
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryView {
    pub telemetry: Telemetry,
    pub scores: AxisScores,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AxisScores {
    pub tactics: f64,
    pub analytics: f64,
    pub physique: f64,
    pub discipline: f64,
    pub linguistics: f64,
    pub cognition: f64,
}

impl AxisScores {
    fn values(&self) -> [f64; 6] {
        [
            self.tactics,
            self.analytics,
            self.physique,
            self.discipline,
            self.linguistics,
            self.cognition,
        ]
    }
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ConnectorConfig {
    pub chesstempo_username: String,
    pub leetcode_username: String,
    pub duolingo_username: String,
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct PrivateHistory {
    pub current_day: String,
    pub trend_day: String,
    pub sleep_samples: Vec<SleepSample>,
    pub physique_events: Vec<PhysiqueEvent>,
    pub paper_logs: Vec<DateTime<Utc>>,
    pub reading_score: f64,
    pub last_reading_at: Option<DateTime<Utc>>,
    pub decay_days_applied: u32,
    pub archived_books: Vec<BookArchive>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SleepSample {
    pub date: String,
    pub hours: f64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhysiqueEvent {
    pub kind: String,
    pub at: DateTime<Utc>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookArchive {
    pub title: String,
    pub started_date: String,
    pub finished_date: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthUpdate {
    pub steps_today: u32,
    pub sleep_last_night_hrs: f64,
}

pub struct TelemetryStore {
    pub telemetry: Telemetry,
    pub history: PrivateHistory,
    pub connectors: ConnectorConfig,
    telemetry_path: PathBuf,
    history_path: PathBuf,
    connectors_path: PathBuf,
}

impl TelemetryStore {
    pub fn open(directory: &Path) -> Result<Self, String> {
        fs::create_dir_all(directory)
            .map_err(|error| format!("Could not create telemetry directory: {error}"))?;
        let telemetry_path = directory.join("telemetry.json");
        let history_path = directory.join("telemetry-history.json");
        let connectors_path = directory.join("connectors.json");

        let telemetry = read_or_default(&telemetry_path)?;
        let history = read_or_default(&history_path)?;
        let connectors = read_or_default(&connectors_path)?;
        let mut store = Self {
            telemetry,
            history,
            connectors,
            telemetry_path,
            history_path,
            connectors_path,
        };
        store.telemetry.meta.version = "3.0".into();
        store.save()?;
        store.save_connectors()?;
        Ok(store)
    }

    pub fn view(&self) -> TelemetryView {
        TelemetryView {
            telemetry: self.telemetry.clone(),
            scores: self.scores(),
        }
    }

    pub fn save(&mut self) -> Result<TelemetryView, String> {
        let now = Utc::now();
        self.roll_daily_state();
        self.apply_reading_decay(now);
        self.update_derived_fields(now);

        write_json(&self.telemetry_path, &self.telemetry)?;
        write_json(&self.history_path, &self.history)?;
        Ok(self.view())
    }

    pub fn save_connectors(&self) -> Result<(), String> {
        write_json(&self.connectors_path, &self.connectors)
    }

    pub fn update_clock(&mut self) -> Result<TelemetryView, String> {
        self.save()
    }

    pub fn record_provider_success(&mut self, provider: &str) {
        let timestamp = Utc::now().to_rfc3339();
        match provider {
            "chesstempo" => {
                self.telemetry.axes.tactics.last_synced = timestamp;
                self.telemetry.meta.sync_status.chesstempo = "synced".into();
            }
            "leetcode" => {
                self.telemetry.axes.analytics.last_synced = timestamp;
                self.telemetry.meta.sync_status.leetcode = "synced".into();
            }
            "duolingo" => {
                self.telemetry.axes.linguistics.last_synced = timestamp;
                self.telemetry.meta.sync_status.duolingo = "synced".into();
            }
            _ => {}
        }
    }

    pub fn record_provider_failure(&mut self, provider: &str, configured: bool) {
        let status = if configured { "stale" } else { "not_synced" };
        match provider {
            "chesstempo" => self.telemetry.meta.sync_status.chesstempo = status.into(),
            "leetcode" => self.telemetry.meta.sync_status.leetcode = status.into(),
            "duolingo" => self.telemetry.meta.sync_status.duolingo = status.into(),
            _ => {}
        }
    }

    pub fn set_tactics_rating(&mut self, rating: f64) -> Result<(), String> {
        if !rating.is_finite() || rating < 0.0 {
            return Err("ChessTempo returned an invalid rating".into());
        }
        self.telemetry.axes.tactics.raw_metric = rating;
        self.telemetry.axes.tactics.gap =
            self.telemetry.axes.tactics.goal.map(|goal| rating - goal);
        self.record_provider_success("chesstempo");
        Ok(())
    }

    pub fn set_leetcode_stats(&mut self, breakdown: DifficultyBreakdown) {
        self.telemetry.axes.analytics.raw_metric =
            f64::from(breakdown.easy + breakdown.medium + breakdown.hard);
        self.telemetry.axes.analytics.breakdown = breakdown;
        self.record_provider_success("leetcode");
    }

    pub fn set_duolingo_stats(&mut self, streak: f64, xp_today: f64) -> Result<(), String> {
        if !streak.is_finite() || streak < 0.0 || !xp_today.is_finite() || xp_today < 0.0 {
            return Err("Duolingo returned invalid profile values".into());
        }
        self.telemetry.axes.linguistics.raw_metric = streak;
        self.telemetry.axes.linguistics.xp_today = xp_today;
        self.record_provider_success("duolingo");
        Ok(())
    }

    pub fn update_health(&mut self, update: HealthUpdate) -> Result<TelemetryView, String> {
        if !update.sleep_last_night_hrs.is_finite()
            || !(0.0..=24.0).contains(&update.sleep_last_night_hrs)
            || update.steps_today > 200_000
        {
            return Err(
                "Health values must be between 0 and 24 hours and 0 and 200000 steps".into(),
            );
        }

        self.roll_daily_state();
        let today = local_day();
        let daily_floor = &mut self.telemetry.axes.physique.components.daily_floor;
        daily_floor.steps_today = update.steps_today;
        self.history
            .sleep_samples
            .retain(|sample| sample.date != today);
        self.history.sleep_samples.push(SleepSample {
            date: today,
            hours: update.sleep_last_night_hrs,
        });
        self.recalculate_sleep_average();
        let timestamp = Utc::now().to_rfc3339();
        self.telemetry.axes.discipline.sleep_last_night_hrs = update.sleep_last_night_hrs;
        self.telemetry.axes.discipline.last_synced = timestamp.clone();
        self.telemetry.axes.physique.last_synced = timestamp;
        self.telemetry.meta.sync_status.apple_health = "synced".into();
        self.save()
    }

    pub fn log_physique_event(&mut self, kind: &str) -> Result<TelemetryView, String> {
        if !matches!(
            kind,
            "run" | "soccer" | "upper" | "lower" | "plank" | "pushup"
        ) {
            return Err(format!("Unsupported physique event: {kind}"));
        }

        self.roll_daily_state();
        let now = Utc::now();
        match kind {
            "plank" => {
                let daily_floor = &mut self.telemetry.axes.physique.components.daily_floor;
                daily_floor.plank_done_today = true;
                daily_floor.plank_seconds = PLANK_TARGET_SECONDS;
            }
            "pushup" => {
                let daily_floor = &mut self.telemetry.axes.physique.components.daily_floor;
                if !daily_floor.pushup_done_today {
                    daily_floor.pushup_day = daily_floor.pushup_day.saturating_add(1);
                }
                daily_floor.pushup_done_today = true;
            }
            _ => self.history.physique_events.push(PhysiqueEvent {
                kind: kind.into(),
                at: now,
            }),
        }
        self.update_physique_rollups(now);
        self.telemetry.axes.physique.last_synced = now.to_rfc3339();
        self.save()
    }

    pub fn log_paper_reading(&mut self) -> Result<TelemetryView, String> {
        let now = Utc::now();
        self.apply_reading_decay(now);
        let today = Local::now().date_naive();
        if self
            .history
            .last_reading_at
            .map(|last| last.with_timezone(&Local).date_naive() == today)
            .unwrap_or(false)
        {
            return self.save();
        }

        let boost = self.telemetry.axes.cognition.decay_rule.boost_per_log / 10.0;
        self.history.reading_score = clamp(self.history.reading_score + boost, 0.0, 10.0);
        self.history.last_reading_at = Some(now);
        self.history.decay_days_applied = 0;
        self.history.paper_logs.push(now);
        self.telemetry.axes.cognition.last_synced = now.to_rfc3339();
        self.save()
    }

    pub fn finish_book(&mut self, next_title: &str) -> Result<TelemetryView, String> {
        let title = next_title.trim();
        if title.is_empty() {
            return Err("The next book title cannot be empty".into());
        }
        if title.chars().count() > 160 {
            return Err("The next book title must be 160 characters or fewer".into());
        }

        let today = local_day();
        let cognition = &mut self.telemetry.axes.cognition;
        if !cognition.active_book.trim().is_empty() {
            self.history.archived_books.push(BookArchive {
                title: cognition.active_book.clone(),
                started_date: cognition.book_started_date.clone(),
                finished_date: today.clone(),
            });
        }
        cognition.active_book = title.into();
        cognition.book_started_date = today;
        self.save()
    }

    fn roll_daily_state(&mut self) {
        let today = local_day();
        if self.history.current_day.is_empty() {
            self.history.current_day = today;
            return;
        }
        if self.history.current_day == today {
            return;
        }

        self.history.current_day = today;
        let daily_floor = &mut self.telemetry.axes.physique.components.daily_floor;
        daily_floor.plank_done_today = false;
        daily_floor.plank_seconds = 0;
        daily_floor.pushup_done_today = false;
        daily_floor.steps_today = 0;
        self.telemetry.axes.linguistics.xp_today = 0.0;
        self.telemetry.meta.sync_status.apple_health = "stale".into();
    }

    fn recalculate_sleep_average(&mut self) {
        let cutoff = Local::now().date_naive() - Duration::days(6);
        self.history.sleep_samples.retain(|sample| {
            NaiveDate::parse_from_str(&sample.date, "%Y-%m-%d")
                .map(|date| date >= cutoff)
                .unwrap_or(false)
        });
        self.telemetry.axes.discipline.raw_metric = self
            .history
            .sleep_samples
            .iter()
            .map(|sample| sample.hours)
            .sum::<f64>()
            / self.history.sleep_samples.len().max(1) as f64;
    }

    fn update_physique_rollups(&mut self, now: DateTime<Utc>) {
        let cutoff = now - Duration::days(7);
        self.history
            .physique_events
            .retain(|event| event.at >= cutoff);
        let cardio = &mut self.telemetry.axes.physique.components.cardio;
        cardio.soccer_sessions7d = self
            .history
            .physique_events
            .iter()
            .filter(|event| event.kind == "soccer")
            .count() as u32;
        cardio.run_sessions7d = self
            .history
            .physique_events
            .iter()
            .filter(|event| event.kind == "run")
            .count() as u32;
        cardio.completed_sessions7d = cardio.soccer_sessions7d + cardio.run_sessions7d;

        let strength = &mut self.telemetry.axes.physique.components.strength;
        strength.upper_done7d = self
            .history
            .physique_events
            .iter()
            .any(|event| event.kind == "upper");
        strength.lower_done7d = self
            .history
            .physique_events
            .iter()
            .any(|event| event.kind == "lower");
        strength.completed_sessions7d = self
            .history
            .physique_events
            .iter()
            .filter(|event| event.kind == "upper" || event.kind == "lower")
            .count() as u32;
    }

    fn update_reading_fields(&mut self, now: DateTime<Utc>) {
        let cutoff = now - Duration::days(7);
        self.history
            .paper_logs
            .retain(|logged_at| *logged_at >= cutoff);
        let mut active_dates = self
            .history
            .paper_logs
            .iter()
            .map(|logged_at| logged_at.with_timezone(&Local).date_naive())
            .collect::<Vec<_>>();
        active_dates.sort_unstable();
        active_dates.dedup();

        let cognition = &mut self.telemetry.axes.cognition;
        cognition.active_days7d = active_dates.len() as u32;
        cognition.logged_today = self
            .history
            .last_reading_at
            .map(|last| last.with_timezone(&Local).date_naive() == Local::now().date_naive())
            .unwrap_or(false);
        cognition.hours_since_last_log = self
            .history
            .last_reading_at
            .map(|last| (now - last).num_minutes().max(0) as f64 / 60.0)
            .unwrap_or(0.0);
    }

    fn apply_reading_decay(&mut self, now: DateTime<Utc>) {
        let Some(last_reading) = self.history.last_reading_at else {
            return;
        };
        let rule = &self.telemetry.axes.cognition.decay_rule;
        let hours_since = (now - last_reading).num_seconds().max(0) as f64 / 3600.0;
        let days = if hours_since <= rule.grace_hours {
            0
        } else {
            ((hours_since - rule.grace_hours) / 24.0).floor() as u32
        };
        if days > self.history.decay_days_applied {
            let new_days = days - self.history.decay_days_applied;
            self.history.reading_score = clamp(
                self.history.reading_score
                    - (f64::from(new_days) * rule.decay_per_missed_day / 10.0),
                0.0,
                10.0,
            );
            self.history.decay_days_applied = days;
        }
    }

    fn update_derived_fields(&mut self, now: DateTime<Utc>) {
        self.update_physique_rollups(now);
        self.recalculate_sleep_average();
        self.update_reading_fields(now);

        let scores = self.scores();
        let today = local_day();
        let new_trend_day = self.history.trend_day != today;
        update_trend(
            &mut self.telemetry.axes.tactics.trend14d,
            scores.tactics,
            new_trend_day,
        );
        update_trend(
            &mut self.telemetry.axes.analytics.trend14d,
            scores.analytics,
            new_trend_day,
        );
        update_trend(
            &mut self.telemetry.axes.physique.trend14d,
            scores.physique,
            new_trend_day,
        );
        update_trend(
            &mut self.telemetry.axes.discipline.trend14d,
            scores.discipline,
            new_trend_day,
        );
        update_trend(
            &mut self.telemetry.axes.linguistics.trend14d,
            scores.linguistics,
            new_trend_day,
        );
        update_trend(
            &mut self.telemetry.axes.cognition.trend14d,
            scores.cognition,
            new_trend_day,
        );
        if new_trend_day {
            self.history.trend_day = today;
        }

        let values = scores.values();
        let product = values.iter().product::<f64>();
        self.telemetry.meta.overall_score = if values.iter().any(|value| *value <= 0.0) {
            0.0
        } else {
            product.powf(1.0 / values.len() as f64)
        };
        self.telemetry.meta.day_progress_pct =
            Local::now().num_seconds_from_midnight() as f64 / 864.0;
        self.telemetry.meta.version = "3.0".into();
        self.telemetry.meta.overall_method = "geometric_mean".into();
        self.telemetry.meta.last_updated = now.to_rfc3339();
        self.telemetry.axes.tactics.gap = self
            .telemetry
            .axes
            .tactics
            .goal
            .map(|goal| self.telemetry.axes.tactics.raw_metric - goal);
    }

    fn scores(&self) -> AxisScores {
        let axes = &self.telemetry.axes;
        let weighted_leetcode = f64::from(axes.analytics.breakdown.easy)
            + 2.0 * f64::from(axes.analytics.breakdown.medium)
            + 3.0 * f64::from(axes.analytics.breakdown.hard);
        let daily_floor = &axes.physique.components.daily_floor;
        let floor_score = [
            ratio(
                f64::from(daily_floor.plank_seconds),
                f64::from(PLANK_TARGET_SECONDS),
            ),
            if daily_floor.pushup_done_today {
                1.0
            } else {
                0.0
            },
            ratio(
                f64::from(daily_floor.steps_today),
                f64::from(daily_floor.steps_target),
            ),
        ]
        .iter()
        .sum::<f64>()
            / 3.0;
        let physique_score = 10.0
            * (0.4
                * ratio(
                    f64::from(axes.physique.components.cardio.completed_sessions7d),
                    f64::from(axes.physique.components.cardio.target_sessions7d),
                )
                + 0.35
                    * ratio(
                        f64::from(axes.physique.components.strength.completed_sessions7d),
                        f64::from(axes.physique.components.strength.target_sessions7d),
                    )
                + 0.25 * floor_score);
        AxisScores {
            tactics: goal_score(axes.tactics.raw_metric, weighted_goal(axes.tactics.goal)),
            analytics: goal_score(weighted_leetcode, axes.analytics.goal),
            physique: clamp(physique_score, 0.0, 10.0),
            discipline: clamp(
                ratio(axes.discipline.raw_metric, axes.discipline.sleep_target_hrs) * 10.0,
                0.0,
                10.0,
            ),
            linguistics: goal_score(axes.linguistics.raw_metric, axes.linguistics.goal),
            cognition: clamp(self.history.reading_score, 0.0, 10.0),
        }
    }
}

fn weighted_goal(goal: Option<f64>) -> Option<f64> {
    goal
}

fn goal_score(value: f64, goal: Option<f64>) -> f64 {
    goal.filter(|goal| goal.is_finite() && *goal > 0.0)
        .map(|goal| clamp(value / goal * 10.0, 0.0, 10.0))
        .unwrap_or(0.0)
}

fn ratio(value: f64, goal: f64) -> f64 {
    if goal <= 0.0 {
        0.0
    } else {
        clamp(value / goal, 0.0, 1.0)
    }
}

fn clamp(value: f64, low: f64, high: f64) -> f64 {
    value.max(low).min(high)
}

fn zero_trend() -> Vec<f64> {
    vec![0.0; TREND_LENGTH]
}

fn update_trend(trend: &mut Vec<f64>, score: f64, new_day: bool) {
    if trend.len() > TREND_LENGTH {
        trend.drain(..trend.len() - TREND_LENGTH);
    }
    while trend.len() < TREND_LENGTH {
        trend.insert(0, 0.0);
    }
    if new_day {
        trend.remove(0);
        trend.push(score);
    } else if let Some(last) = trend.last_mut() {
        *last = score;
    }
}

fn local_day() -> String {
    Local::now().date_naive().format("%Y-%m-%d").to_string()
}

fn read_or_default<T>(path: &Path) -> Result<T, String>
where
    T: for<'de> Deserialize<'de> + Default,
{
    if !path.exists() {
        return Ok(T::default());
    }
    let contents = fs::read_to_string(path)
        .map_err(|error| format!("Could not read {}: {error}", path.display()))?;
    serde_json::from_str(&contents)
        .map_err(|error| format!("Could not parse {}: {error}", path.display()))
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let contents = serde_json::to_vec_pretty(value)
        .map_err(|error| format!("Could not serialize {}: {error}", path.display()))?;
    fs::write(path, contents)
        .map_err(|error| format!("Could not write {}: {error}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_store() -> (TelemetryStore, PathBuf) {
        let directory = std::env::temp_dir().join(format!(
            "radar-stats-test-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        fs::create_dir_all(&directory).unwrap();
        let store = TelemetryStore {
            telemetry: Telemetry::default(),
            history: PrivateHistory::default(),
            connectors: ConnectorConfig::default(),
            telemetry_path: directory.join("telemetry.json"),
            history_path: directory.join("history.json"),
            connectors_path: directory.join("connectors.json"),
        };
        (store, directory)
    }

    #[test]
    fn geometric_mean_uses_all_six_derived_scores() {
        let scores = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0];
        let product = scores.iter().product::<f64>();
        let result = product.powf(1.0 / scores.len() as f64);
        assert!((result - 2.9937951655).abs() < 0.000001);
    }

    #[test]
    fn goal_scores_are_clamped_and_missing_goals_are_zero() {
        assert_eq!(goal_score(50.0, Some(100.0)), 5.0);
        assert_eq!(goal_score(150.0, Some(100.0)), 10.0);
        assert_eq!(goal_score(50.0, None), 0.0);
    }

    #[test]
    fn trends_remain_fourteen_points() {
        let mut trend = vec![1.0; TREND_LENGTH];
        update_trend(&mut trend, 3.5, true);
        assert_eq!(trend.len(), TREND_LENGTH);
        assert_eq!(trend[0], 1.0);
        assert_eq!(trend[TREND_LENGTH - 1], 3.5);
    }

    #[test]
    fn expired_sleep_samples_do_not_keep_an_old_average() {
        let mut telemetry = Telemetry::default();
        telemetry.axes.discipline.raw_metric = 7.0;
        let old_date = (Local::now().date_naive() - Duration::days(8))
            .format("%Y-%m-%d")
            .to_string();
        let mut store = TelemetryStore {
            telemetry,
            history: PrivateHistory {
                sleep_samples: vec![SleepSample {
                    date: old_date,
                    hours: 7.0,
                }],
                ..PrivateHistory::default()
            },
            connectors: ConnectorConfig::default(),
            telemetry_path: PathBuf::new(),
            history_path: PathBuf::new(),
            connectors_path: PathBuf::new(),
        };

        store.recalculate_sleep_average();

        assert!(store.history.sleep_samples.is_empty());
        assert_eq!(store.telemetry.axes.discipline.raw_metric, 0.0);
    }

    #[test]
    fn daily_updates_survive_a_day_rollover() {
        let (mut store, directory) = test_store();
        store.history.current_day = "2000-01-01".into();

        let health = store
            .update_health(HealthUpdate {
                steps_today: 1200,
                sleep_last_night_hrs: 7.5,
            })
            .unwrap();
        assert_eq!(
            health
                .telemetry
                .axes
                .physique
                .components
                .daily_floor
                .steps_today,
            1200
        );

        store.history.current_day = "2000-01-01".into();
        let workout = store.log_physique_event("plank").unwrap();
        assert!(
            workout
                .telemetry
                .axes
                .physique
                .components
                .daily_floor
                .plank_done_today
        );

        fs::remove_dir_all(directory).unwrap();
    }
}
