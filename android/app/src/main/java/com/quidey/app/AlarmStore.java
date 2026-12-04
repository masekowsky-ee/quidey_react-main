package com.quidey.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the reminders' alarm clock keeps on the device (SharedPreferences "quidey_alarms"), so it
 * works with the app closed and after a restart (BootReceiver):
 *
 *   alarms    the alarms set by the app: [{ reminderId, text, at (epoch ms) }]
 *   labels    the texts in the app's language: { title, done, snooze, channel }, snoozeMinutes
 *   actions   what was tapped while the app wasn't there to send it: [{ key, reminderId, action
 *             ('done' | 'snooze'), minutes, at }], taken by the app on its next start
 *   fired     reminderId → when it last rang (the same time set twice rings once)
 */
final class AlarmStore {

    private static final String PREFS = "quidey_alarms";
    private static final String ALARMS = "alarms";
    private static final String LABELS = "labels";
    private static final String ACTIONS = "actions";
    private static final String FIRED = "fired";
    private static final String COUNT = "count";
    private static final String SNOOZED = "snoozed";

    private AlarmStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static JSONArray alarms(Context context) {
        return array(prefs(context).getString(ALARMS, "[]"));
    }

    static void setAlarms(Context context, JSONArray alarms) {
        prefs(context).edit().putString(ALARMS, alarms.toString()).apply();
    }

    // how many alarms (request codes 0 … count-1) are set, to take them back
    static int count(Context context) {
        return prefs(context).getInt(COUNT, 0);
    }

    static void setCount(Context context, int count) {
        prefs(context).edit().putInt(COUNT, count).apply();
    }

    static JSONObject labels(Context context) {
        try {
            return new JSONObject(prefs(context).getString(LABELS, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static void setLabels(Context context, JSONObject labels) {
        prefs(context).edit().putString(LABELS, labels.toString()).apply();
    }

    static String label(Context context, String key, String fallback) {
        String value = labels(context).optString(key, "");
        return value.isEmpty() ? fallback : value;
    }

    static int snoozeMinutes(Context context) {
        return labels(context).optInt("snoozeMinutes", 10);
    }

    // ---------- the taps for the app ----------

    static synchronized void addAction(Context context, int reminderId, String action, int minutes) {
        JSONArray actions = array(prefs(context).getString(ACTIONS, "[]"));
        try {
            long now = System.currentTimeMillis();
            actions.put(new JSONObject()
                    .put("key", now + "-" + reminderId + "-" + action)
                    .put("reminderId", reminderId)
                    .put("action", action)
                    .put("minutes", minutes)
                    .put("at", now));
        } catch (JSONException ignored) {
            return;
        }
        prefs(context).edit().putString(ACTIONS, actions.toString()).apply();
    }

    static synchronized JSONArray actions(Context context) {
        return array(prefs(context).getString(ACTIONS, "[]"));
    }

    // the ones the app has sent (by key)
    static synchronized void removeActions(Context context, JSONArray keys) {
        JSONArray kept = new JSONArray();
        JSONArray actions = actions(context);
        for (int i = 0; i < actions.length(); i++) {
            JSONObject action = actions.optJSONObject(i);
            if (action == null) continue;
            boolean sent = false;
            for (int k = 0; k < keys.length(); k++) {
                if (action.optString("key").equals(keys.optString(k))) { sent = true; break; }
            }
            if (!sent) kept.put(action);
        }
        prefs(context).edit().putString(ACTIONS, kept.toString()).apply();
    }

    // ---------- the same time twice rings once ----------

    static synchronized boolean firstRing(Context context, int reminderId, long at) {
        JSONObject fired;
        try {
            fired = new JSONObject(prefs(context).getString(FIRED, "{}"));
        } catch (JSONException e) {
            fired = new JSONObject();
        }
        long last = fired.optLong(String.valueOf(reminderId), 0L);
        if (Math.abs(at - last) < 60_000L) return false;
        try {
            fired.put(String.valueOf(reminderId), at);
        } catch (JSONException ignored) {
            // rings anyway
        }
        prefs(context).edit().putString(FIRED, fired.toString()).apply();
        return true;
    }

    // ---------- snoozes set here (request codes by reminder), to take back on cancelAll ----------

    static synchronized void addSnoozed(Context context, int reminderId) {
        JSONArray snoozed = array(prefs(context).getString(SNOOZED, "[]"));
        for (int i = 0; i < snoozed.length(); i++) if (snoozed.optInt(i) == reminderId) return;
        snoozed.put(reminderId);
        prefs(context).edit().putString(SNOOZED, snoozed.toString()).apply();
    }

    static synchronized JSONArray takeSnoozed(Context context) {
        JSONArray snoozed = array(prefs(context).getString(SNOOZED, "[]"));
        prefs(context).edit().remove(SNOOZED).apply();
        return snoozed;
    }

    static void clear(Context context) {
        prefs(context).edit().remove(ALARMS).remove(COUNT).remove(ACTIONS).remove(FIRED).apply();
    }

    private static JSONArray array(String json) {
        try {
            return new JSONArray(json);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }
}
