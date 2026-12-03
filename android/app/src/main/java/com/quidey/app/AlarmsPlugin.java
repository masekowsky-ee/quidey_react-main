package com.quidey.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * "QuideyAlarms": testers' reminders as an alarm clock (src/features/native/alarms.js decides
 * what is set). Each time is an AlarmManager.setAlarmClock alarm (Alarms); at the time
 * AlarmReceiver rings and opens AlarmActivity over the lock screen.
 *
 *   status()                         → { exact, fullScreen, notifications }
 *   schedule({ alarms: [{ reminderId, text, at }], labels: { title, done, snooze, channel,
 *              channelQuiet }, snoozeMinutes })   replaces every alarm set before
 *   cancelAll()                      signing out: none of them ring any more
 *   openSettings({ which })          Android's page to allow 'exact' | 'fullScreen' | 'notifications'
 *   pendingActions()                 → { actions: [{ key, reminderId, action, minutes, at }] }
 *   clearActions({ keys })           the ones the app has sent to the server
 */
@CapacitorPlugin(name = "QuideyAlarms")
public class AlarmsPlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        result.put("exact", Alarms.canExact(context));
        result.put("fullScreen", Alarms.canFullScreen(context));
        result.put("notifications", Alarms.canNotify(context));
        call.resolve(result);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        Context context = getContext();
        JSArray given = call.getArray("alarms", new JSArray());
        JSONArray alarms = new JSONArray();
        try {
            for (int i = 0; i < given.length(); i++) {
                JSONObject alarm = given.getJSONObject(i);
                int id = alarm.optInt("reminderId", 0);
                long at = alarm.optLong("at", 0L);
                if (id <= 0 || at <= 0) continue;
                alarms.put(new JSONObject().put("reminderId", id).put("text", alarm.optString("text", "")).put("at", at));
            }
            JSObject labels = call.getObject("labels", new JSObject());
            labels.put("snoozeMinutes", call.getInt("snoozeMinutes", 10));
            AlarmStore.setLabels(context, labels);
        } catch (JSONException bad) {
            call.reject("Invalid alarms", bad);
            return;
        }
        AlarmReceiver.ensureChannels(context);
        Alarms.replace(context, alarms);
        call.resolve();
    }

    @PluginMethod
    public void cancelAll(PluginCall call) {
        Alarms.cancelAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Context context = getContext();
        String which = call.getString("which", "notifications");
        Uri app = Uri.parse("package:" + context.getPackageName());
        Intent intent;
        if ("exact".equals(which) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, app);
        } else if ("fullScreen".equals(which) && Build.VERSION.SDK_INT >= 34) {
            intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(intent);
        } catch (RuntimeException noSuchPage) {
            context.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }

    @PluginMethod
    public void pendingActions(PluginCall call) {
        JSObject result = new JSObject();
        try {
            result.put("actions", new JSArray(AlarmStore.actions(getContext()).toString()));
        } catch (JSONException bad) {
            result.put("actions", new JSArray());
        }
        call.resolve(result);
    }

    @PluginMethod
    public void clearActions(PluginCall call) {
        AlarmStore.removeActions(getContext(), call.getArray("keys", new JSArray()));
        call.resolve();
    }
}
