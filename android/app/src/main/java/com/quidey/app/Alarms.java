package com.quidey.app;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Setting and taking back the reminders' alarms (AlarmManager.setAlarmClock: exact, also in Doze,
 * and Android shows the alarm icon in the status bar). Each alarm has the request code of its place
 * in the list (0 … count-1); a snooze set here has SNOOZE_BASE + the reminder's id, and the end of
 * the ringing (AlarmReceiver.ACTION_SILENCE) SILENCE_BASE + the id.
 */
final class Alarms {

    static final int SNOOZE_BASE = 900_000;
    static final int SILENCE_BASE = 800_000;

    static final String EXTRA_ID = "reminderId";
    static final String EXTRA_TEXT = "text";
    static final String EXTRA_AT = "at";

    private Alarms() {}

    static boolean canExact(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        return manager != null && manager.canScheduleExactAlarms();
    }

    static boolean canFullScreen(Context context) {
        if (Build.VERSION.SDK_INT < 34) return true;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        return manager != null && manager.canUseFullScreenIntent();
    }

    static boolean canNotify(Context context) {
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    static PendingIntent ringIntent(Context context, int requestCode, int reminderId, String text, long at, int flags) {
        Intent intent = new Intent(context, AlarmReceiver.class)
                .setAction(AlarmReceiver.ACTION_RING)
                .putExtra(EXTRA_ID, reminderId)
                .putExtra(EXTRA_TEXT, text)
                .putExtra(EXTRA_AT, at);
        return PendingIntent.getBroadcast(context, requestCode, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent showIntent(Context context) {
        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, 4712, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // one alarm; without exact alarms allowed the closest Android offers (may come some minutes late)
    static void set(Context context, int requestCode, int reminderId, String text, long at) {
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        if (manager == null) return;
        PendingIntent ring = ringIntent(context, requestCode, reminderId, text, at, PendingIntent.FLAG_UPDATE_CURRENT);
        try {
            if (canExact(context)) {
                manager.setAlarmClock(new AlarmManager.AlarmClockInfo(at, showIntent(context)), ring);
                return;
            }
        } catch (SecurityException taken) {
            // the permission went away meanwhile: below
        }
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring);
    }

    static void cancel(Context context, int requestCode) {
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        PendingIntent ring = ringIntent(context, requestCode, 0, "", 0, PendingIntent.FLAG_NO_CREATE);
        if (manager != null && ring != null) {
            manager.cancel(ring);
            ring.cancel();
        }
    }

    // every alarm of the stored list again (after setting a new list, a restart, a new permission)
    static void setStored(Context context) {
        long now = System.currentTimeMillis();
        JSONArray alarms = AlarmStore.alarms(context);
        int previous = AlarmStore.count(context);
        for (int i = alarms.length(); i < previous; i++) cancel(context, i);
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject alarm = alarms.optJSONObject(i);
            if (alarm == null) continue;
            long at = alarm.optLong("at", 0L);
            if (at <= now) {
                cancel(context, i);
                continue;
            }
            set(context, i, alarm.optInt("reminderId"), alarm.optString("text"), at);
        }
        AlarmStore.setCount(context, alarms.length());
    }

    static void replace(Context context, JSONArray alarms) {
        AlarmStore.setAlarms(context, alarms);
        setStored(context);
    }

    static void cancelAll(Context context) {
        int count = AlarmStore.count(context);
        for (int i = 0; i < count; i++) cancel(context, i);
        JSONArray snoozed = AlarmStore.takeSnoozed(context);
        for (int i = 0; i < snoozed.length(); i++) cancel(context, SNOOZE_BASE + snoozed.optInt(i));
        AlarmStore.clear(context);
        // the reminders' notifications only (not the focus timer's)
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        if (notifications == null) return;
        for (android.service.notification.StatusBarNotification shown : notifications.getActiveNotifications()) {
            if (AlarmReceiver.TAG.equals(shown.getTag())) {
                AlarmReceiver.cancelSilence(context, shown.getId());
                notifications.cancel(AlarmReceiver.TAG, shown.getId());
            }
        }
    }

    // "10 Min. später": rings again here, also with the app closed and offline
    static void snooze(Context context, int reminderId, String text, int minutes) {
        long at = System.currentTimeMillis() + minutes * 60_000L;
        set(context, SNOOZE_BASE + reminderId, reminderId, text, at);
        AlarmStore.addSnoozed(context, reminderId);
    }
}
