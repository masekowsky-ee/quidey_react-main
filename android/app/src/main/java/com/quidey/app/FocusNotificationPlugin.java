package com.quidey.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * "QuideyFocusNotification": a lasting notification while a focus session is on
 * (src/features/session/focusNotification.js decides what it says).
 *
 * Ongoing and silent, on its own channel "focus" (low importance: no sound, no pop-up). While the
 * timer runs, Android's chronometer shows the time and keeps counting by itself, also while the app
 * is frozen: down to `base` for a countdown or a Pomodoro phase (the notification goes by itself at
 * that moment, the server's push says it is over), up from `base` for a stopwatch. Paused, it shows
 * `time` standing still. A tap opens the app. Without the notification permission (Android 13+)
 * nothing is shown; it is never asked for here.
 *
 *   show({ title, text, running, countDown, base (epoch ms), time })
 *   hide()
 */
@CapacitorPlugin(name = "QuideyFocusNotification")
public class FocusNotificationPlugin extends Plugin {

    private static final String CHANNEL = "focus";
    private static final int ID = 4711;

    private void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Fokus-Timer", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Die laufende Fokuszeit, solange eine Sitzung läuft");
        channel.setShowBadge(false);
        channel.setSound(null, null);
        channel.enableVibration(false);
        manager.createNotificationChannel(channel);
    }

    @PluginMethod
    public void show(PluginCall call) {
        Context context = getContext();
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (!manager.areNotificationsEnabled()) {
            call.resolve();
            return;
        }
        ensureChannel(context);

        String title = call.getString("title", "Fokus");
        String text = call.getString("text", "");
        boolean running = Boolean.TRUE.equals(call.getBoolean("running", false));
        boolean countDown = Boolean.TRUE.equals(call.getBoolean("countDown", false));
        long base = call.getLong("base", 0L);
        String time = call.getString("time", "");

        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, ID, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_quidey)
                .setColor(ContextCompat.getColor(context, R.color.quidey_accent))
                .setContentTitle(title)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(true)
                .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(tap);

        long now = System.currentTimeMillis();
        if (running && base > 0) {
            builder.setContentText(text)
                    .setWhen(base)
                    .setUsesChronometer(true);
            if (countDown) {
                builder.setChronometerCountDown(true);
                // over: gone by itself instead of counting below zero
                if (base > now) builder.setTimeoutAfter(base - now);
            }
        } else {
            builder.setContentText(time.isEmpty() ? text : time + " · " + text)
                    .setUsesChronometer(false)
                    .setShowWhen(false);
        }

        try {
            manager.notify(ID, builder.build());
        } catch (SecurityException missingPermission) {
            // the permission was taken away meanwhile: nothing to show
        }
        call.resolve();
    }

    @PluginMethod
    public void hide(PluginCall call) {
        NotificationManagerCompat.from(getContext()).cancel(ID);
        call.resolve();
    }
}
