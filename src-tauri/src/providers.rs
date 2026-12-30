use crate::telemetry::{DifficultyBreakdown, SharedStore, TelemetryView};
use chrono::{DateTime, Duration, Utc};
use reqwest::Client;
use serde_json::{json, Value};
use std::collections::HashSet;
use tauri::{AppHandle, Emitter};

const CHESSTEMPO_STATS_URL: &str = "https://chesstempo.com/stats/losetowin/tactics/";
const LEETCODE_GRAPHQL_URL: &str = "https://leetcode.com/graphql/";
const DUOLINGO_PROFILE_URL: &str = "https://www.duolingo.com/2017-06-30/users";
const POLL_INTERVAL_HOURS: i64 = 8;
const RECENT_SUBMISSION_LIMIT: usize = 20;

pub async fn refresh_all(app: &AppHandle, store: &SharedStore) -> Result<TelemetryView, String> {
    let config = store.lock().await.connectors.clone();
    let client = Client::builder()
        .user_agent("RadarStatsWidget/0.1")
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|error| format!("Could not initialize provider client: {error}"))?;

    refresh_chesstempo(app, store, &client, &config.chesstempo_username).await?;
    refresh_leetcode(app, store, &client, &config.leetcode_username).await?;
    refresh_duolingo(app, store, &client, &config.duolingo_username).await?;
    Ok(store.lock().await.view())
}

pub async fn refresh_if_stale(
    app: &AppHandle,
    store: &SharedStore,
) -> Result<TelemetryView, String> {
    let (config, telemetry) = {
        let store = store.lock().await;
        (store.connectors.clone(), store.telemetry.clone())
    };
    let now = Utc::now();
    let stale = [
        (
            !config.chesstempo_username.trim().is_empty(),
            &telemetry.axes.tactics.last_synced,
            &telemetry.meta.sync_status.chesstempo,
        ),
        (
            !config.leetcode_username.trim().is_empty(),
            &telemetry.axes.analytics.last_synced,
            &telemetry.meta.sync_status.leetcode,
        ),
        (
            !config.duolingo_username.trim().is_empty(),
            &telemetry.axes.linguistics.last_synced,
            &telemetry.meta.sync_status.duolingo,
        ),
    ]
    .into_iter()
    .any(|(configured, timestamp, status)| {
        configured
            && (status != "synced"
                || timestamp
                    .parse::<DateTime<Utc>>()
                    .map(|time| now - time > Duration::hours(POLL_INTERVAL_HOURS))
                    .unwrap_or(true))
    });

    if stale {
        refresh_all(app, store).await
    } else {
        Ok(store.lock().await.view())
    }
}

async fn refresh_chesstempo(
    app: &AppHandle,
    store: &SharedStore,
    client: &Client,
    username: &str,
) -> Result<(), String> {
    let configured = !username.trim().is_empty();
    let result = if configured {
        poll_chesstempo(client, username).await
    } else {
        Err("ChessTempo username is not configured".into())
    };
    let mut store = store.lock().await;
    match result {
        Ok(rating) => store.set_tactics_rating(rating)?,
        Err(error) => {
            store.record_provider_failure("chesstempo", configured);
            if configured {
                eprintln!("ChessTempo polling failed: {error}");
            }
        }
    }
    publish(app, &mut store)
}

async fn refresh_leetcode(
    app: &AppHandle,
    store: &SharedStore,
    client: &Client,
    username: &str,
) -> Result<(), String> {
    let configured = !username.trim().is_empty();
    let result = if configured {
        poll_leetcode(client, username).await
    } else {
        Err("LeetCode username is not configured".into())
    };
    let mut store = store.lock().await;
    match result {
        Ok(stats) => store.set_leetcode_stats(stats),
        Err(error) => {
            store.record_provider_failure("leetcode", configured);
            if configured {
                eprintln!("LeetCode polling failed: {error}");
            }
        }
    }
    publish(app, &mut store)
}

async fn refresh_duolingo(
    app: &AppHandle,
    store: &SharedStore,
    client: &Client,
    username: &str,
) -> Result<(), String> {
    let configured = !username.trim().is_empty();
    let result = if configured {
        poll_duolingo(client, username).await
    } else {
        Err("Duolingo username is not configured".into())
    };
    let mut store = store.lock().await;
    match result {
        Ok((streak, xp_today)) => store.set_duolingo_stats(streak, xp_today)?,
        Err(error) => {
            store.record_provider_failure("duolingo", configured);
            if configured {
                eprintln!("Duolingo polling failed: {error}");
            }
        }
    }
    publish(app, &mut store)
}

fn publish(app: &AppHandle, store: &mut crate::telemetry::TelemetryStore) -> Result<(), String> {
    let view = store.save()?;
    app.emit("telemetry-updated", &view)
        .map_err(|error| format!("Could not emit telemetry update: {error}"))
}

async fn poll_chesstempo(client: &Client, username: &str) -> Result<f64, String> {
    let response = client
        .get(CHESSTEMPO_STATS_URL)
        .query(&[("username", username)])
        .send()
        .await
        .map_err(|error| format!("ChessTempo request failed: {error}"))?
        .error_for_status()
        .map_err(|error| format!("ChessTempo returned an HTTP error: {error}"))?;
    let body = response
        .text()
        .await
        .map_err(|error| format!("Could not read ChessTempo response: {error}"))?;
    let payload: Value = serde_json::from_str(&body)
        .map_err(|_| "ChessTempo response was not recognized JSON".to_string())?;
    find_number(
        &payload,
        &[
            "tacticsRating",
            "tactics_rating",
            "puzzleRating",
            "puzzle_rating",
            "rating",
        ],
    )
    .ok_or_else(|| "ChessTempo response did not contain a recognized tactics rating".into())
}

async fn poll_leetcode(client: &Client, username: &str) -> Result<DifficultyBreakdown, String> {
    let response = client
        .post(LEETCODE_GRAPHQL_URL)
        .json(&json!({
            "query": "query recentAcSubmissions($username: String!) { recentAcSubmissionList(username: $username, limit: 20) { titleSlug timestamp } }",
            "variables": { "username": username }
        }))
        .send()
        .await
        .map_err(|error| format!("LeetCode request failed: {error}"))?
        .error_for_status()
        .map_err(|error| format!("LeetCode returned an HTTP error: {error}"))?;
    let payload: Value = response
        .json()
        .await
        .map_err(|error| format!("Could not parse LeetCode response: {error}"))?;
    if payload.get("errors").is_some() {
        return Err("LeetCode GraphQL reported an error".into());
    }
    let submissions = payload
        .get("data")
        .and_then(|data| data.get("recentAcSubmissionList"))
        .and_then(Value::as_array)
        .ok_or_else(|| {
            "LeetCode response did not contain recent accepted submissions".to_string()
        })?;

    let cutoff = Utc::now().timestamp() - Duration::days(7).num_seconds();
    let mut slugs = Vec::new();
    let mut seen = HashSet::new();
    let mut oldest_recent_timestamp = i64::MAX;
    for submission in submissions {
        let timestamp = submission
            .get("timestamp")
            .and_then(|value| {
                value
                    .as_i64()
                    .or_else(|| value.as_str().and_then(|text| text.parse().ok()))
            })
            .ok_or_else(|| "LeetCode returned a submission without a timestamp".to_string())?;
        if timestamp < cutoff {
            continue;
        }
        oldest_recent_timestamp = oldest_recent_timestamp.min(timestamp);
        let slug = submission
            .get("titleSlug")
            .and_then(Value::as_str)
            .ok_or_else(|| "LeetCode returned a submission without a problem slug".to_string())?;
        if slug.chars().any(|character| {
            !character.is_ascii_lowercase() && !character.is_ascii_digit() && character != '-'
        }) {
            return Err("LeetCode returned an invalid problem slug".into());
        }
        if seen.insert(slug.to_string()) {
            slugs.push(slug.to_string());
        }
    }

    if submissions.len() >= RECENT_SUBMISSION_LIMIT && oldest_recent_timestamp >= cutoff {
        return Err(
            "LeetCode's recent-submission window is too short to verify a complete 7-day count"
                .into(),
        );
    }
    if slugs.is_empty() {
        return Ok(DifficultyBreakdown::default());
    }

    let aliases = slugs
        .iter()
        .enumerate()
        .map(|(index, slug)| format!("q{index}: question(titleSlug: \"{slug}\") {{ difficulty }}"))
        .collect::<Vec<_>>()
        .join("\n");
    let response = client
        .post(LEETCODE_GRAPHQL_URL)
        .json(&json!({ "query": format!("query {{ {aliases} }}") }))
        .send()
        .await
        .map_err(|error| format!("LeetCode difficulty request failed: {error}"))?
        .error_for_status()
        .map_err(|error| format!("LeetCode difficulty lookup returned an HTTP error: {error}"))?;
    let difficulties: Value = response
        .json()
        .await
        .map_err(|error| format!("Could not parse LeetCode difficulty response: {error}"))?;
    if difficulties.get("errors").is_some() {
        return Err("LeetCode difficulty lookup reported a GraphQL error".into());
    }
    let data = difficulties
        .get("data")
        .ok_or_else(|| "LeetCode difficulty response did not contain data".to_string())?;
    let mut breakdown = DifficultyBreakdown::default();
    for index in 0..slugs.len() {
        match data
            .get(format!("q{index}"))
            .and_then(|question| question.get("difficulty"))
            .and_then(Value::as_str)
        {
            Some("Easy") => breakdown.easy += 1,
            Some("Medium") => breakdown.medium += 1,
            Some("Hard") => breakdown.hard += 1,
            _ => return Err("LeetCode returned an unrecognized question difficulty".into()),
        }
    }
    Ok(breakdown)
}

async fn poll_duolingo(client: &Client, username: &str) -> Result<(f64, f64), String> {
    let response = client
        .get(DUOLINGO_PROFILE_URL)
        .query(&[("username", username)])
        .send()
        .await
        .map_err(|error| format!("Duolingo request failed: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Duolingo returned an HTTP error: {error}"))?;
    let profile: Value = response
        .json()
        .await
        .map_err(|error| format!("Could not parse Duolingo response: {error}"))?;
    let streak = find_number(&profile, &["streak", "currentStreak", "current_streak"])
        .ok_or_else(|| "Duolingo profile did not contain a streak".to_string())?;
    let xp_today = find_number(
        &profile,
        &["xpToday", "dailyXp", "xpGainedToday", "xp_today"],
    )
    .ok_or_else(|| "Duolingo profile did not contain today's XP".to_string())?;
    Ok((streak, xp_today))
}

fn find_number(value: &Value, names: &[&str]) -> Option<f64> {
    match value {
        Value::Object(object) => {
            for name in names {
                if let Some(number) = object.get(*name).and_then(value_as_f64) {
                    return Some(number);
                }
            }
            object.values().find_map(|child| find_number(child, names))
        }
        Value::Array(values) => values.iter().find_map(|child| find_number(child, names)),
        _ => None,
    }
}

fn value_as_f64(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str().and_then(|text| text.parse::<f64>().ok()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_provider_values_from_nested_json() {
        let payload = json!({
            "data": {
                "user": {
                    "tacticsRating": "1840",
                    "streak": 23,
                    "xpToday": 40
                }
            }
        });
        assert_eq!(find_number(&payload, &["tacticsRating"]), Some(1840.0));
        assert_eq!(find_number(&payload, &["streak"]), Some(23.0));
        assert_eq!(find_number(&payload, &["xpToday"]), Some(40.0));
    }
}
