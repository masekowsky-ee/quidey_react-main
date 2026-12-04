package com.quidey.app;

import android.app.KeyguardManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * "QuideyAway": leaving the app during a focus round (src/features/focus/useFocusAway.js).
 *
 * Only time away with the phone in use counts: from leaving the app until the screen goes off,
 * and again from unlocking until coming back. A phone put down with the screen off is never
 * "elsewhere". Back in the app the event "away" { awakeMs, totalMs, focusing } goes to the page
 * (kept until it listens, the WebView may have been frozen).
 *
 * While the page has armed it (a focus round runs), one nudge after `afterMs` of that awake time
 * away: a notification on the channel "focus_nudge" ("Noch {min} Min. Fokus" / "Dein Fokus läuft
 * weiter" + the task), never while the screen is off; gone again when the app comes back.
 * Without the notification permission (Android 13+) only the counting happens.
 *
 *   arm({ title, text, countdown, endsAt (epoch ms, 0 = no end), afterMs })
 *   disarm()
 */
@CapacitorPlugin(name = "QuideyAway")
public class AwayPlugin extends Plugin {

    private static final String CHANNEL = "focus_nudge";
    private static final int NUDGE_ID = 4712;

    private final Handler handler = new Handler(Looper.getMainLooper());

    // what the page armed (null: no focus round running)
    private String title;
    private String text;
    private boolean countdown;
    private long endsAt;
    private long afterMs = 20_000L;
    private boolean armed;

    // the time away going on
    private boolean away;
    private boolean focusingWhenLeft;
    private long leftAt;
    private long awakeSince;   // 0 while the screen is off / locked
    private long awakeTotal;
    private boolean nudged;
    private boolean listening;

    private final Runnable nudge = this::nudgeNow;

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent.getAction();
            long now = System.currentTimeMillis();
            if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                stopAwake(now);
                handler.removeCallbacks(nudge);
            } else if (Intent.ACTION_USER_PRESENT.equals(action)
                    || (Intent.ACTION_SCREEN_ON.equals(action) && !locked())) {
                if (away && awakeSince == 0) {
                    awakeSince = now;
                    scheduleNudge();
                }
            }
        }
    };

    @PluginMethod
    public void arm(PluginCall call) {
        title = call.getString("title", "");
        text = call.getString("text", "");
        countdown = Boolean.TRUE.equals(call.getBoolean("countdown", false));
        endsAt = call.getLong("endsAt", 0L);
        afterMs = Math.max(5_000L, call.getLong("afterMs", 20_000L));
        armed = true;
        call.resolve();
    }

    @PluginMethod
    public void disarm(PluginCall call) {
        armed = false;
        handler.removeCallbacks(nudge);
        call.resolve();
    }

    // ---------- the app goes away and comes back ----------
    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        long now = System.currentTimeMillis();
        away = true;
        focusingWhenLeft = armed;
        leftAt = now;
        awakeTotal = 0;
        nudged = false;
        awakeSince = awake() ? now : 0;
        listen(true);
        scheduleNudge();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (!away) return;
        long now = System.currentTimeMillis();
        stopAwake(now);
        away = false;
        handler.removeCallbacks(nudge);
        listen(false);
        NotificationManagerCompat.from(getContext()).cancel(NUDGE_ID);
        JSObject data = new JSObject();
        data.put("awakeMs", awakeTotal);
        data.put("totalMs", now - leftAt);
        data.put("focusing", focusingWhenLeft);
        notifyListeners("away", data, true);
    }

    @Override
    protected void handleOnDestroy() {
        handler.removeCallbacks(nudge);
        listen(false);
        super.handleOnDestroy();
    }

    // ---------- the screen ----------
    private boolean locked() {
        KeyguardManager keyguard = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        return keyguard != null && keyguard.isKeyguardLocked();
    }

    private boolean awake() {
        PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return power != null && power.isInteractive() && !locked();
    }

    private void stopAwake(long now) {
        if (awakeSince > 0) {
            awakeTotal += now - awakeSince;
            awakeSince = 0;
        }
    }

    private void listen(boolean on) {
        Context context = getContext();
        if (on && !listening) {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_OFF);
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_USER_PRESENT);
            ContextCompat.registerReceiver(context, screen, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
            listening = true;
        } else if (!on && listening) {
            try { context.unregisterReceiver(screen); } catch (IllegalArgumentException ignored) { /* already gone */ }
            listening = false;
        }
    }

    // ---------- the nudge ----------
    private void scheduleNudge() {
        handler.removeCallbacks(nudge);
        if (!away || !focusingWhenLeft || nudged || awakeSince == 0) return;
        long due = Math.max(0, afterMs - awakeTotal);
        handler.postDelayed(nudge, due);
    }

    private void nudgeNow() {
        if (!away || nudged || awakeSince == 0 || !awake()) return;
        long now = System.currentTimeMillis();
        if (awakeTotal + (now - awakeSince) < afterMs) { scheduleNudge(); return; }
        String heading = title;
        if (countdown) {
            if (endsAt <= now) return; // the round is over by now: nothing to come back for
            long minutes = Math.max(1, Math.round((endsAt - now) / 60_000.0));
            heading = title.replace("{min}", String.valueOf(minutes));
        }
        Context context = getContext();
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (!manager.areNotificationsEnabled()) return;
        ensureChannel(context);
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, NUDGE_ID, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_quidey)
                .setColor(ContextCompat.getColor(context, R.color.quidey_accent))
                .setContentTitle(heading)
                .setContentText(text)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setContentIntent(tap);
        try {
            manager.notify(NUDGE_ID, builder.build());
            nudged = true;
        } catch (SecurityException missingPermission) {
            // the permission was taken away meanwhile
        }
    }

    private void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Fokus-Erinnerung", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Einmal, wenn du während einer Fokusrunde in einer anderen App bist");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }
}
