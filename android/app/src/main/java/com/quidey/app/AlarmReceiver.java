package com.quidey.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * A reminder's time has come (ACTION_RING, set by Alarms): a notification on the channel "alarm"
 * that rings and vibrates on and on (FLAG_INSISTENT, the alarm sound) with a full-screen intent,
 * so with the screen off or locked AlarmActivity fills the screen like an alarm clock; with the
 * phone in use it shows as a heads-up notification with the same two buttons. After RING_FOR_MS
 * it goes quiet (ACTION_SILENCE: the notification stays, silent, until answered).
 *
 * "Erledigt" (ACTION_DONE) / "10 Min. später" (ACTION_SNOOZE), from the notification or
 * AlarmActivity: kept for the app (AlarmStore.addAction, sent to the server on its next start),
 * the notification goes, a snooze rings again here, and an open AlarmActivity closes
 * (ACTION_ANSWERED).
 */
public class AlarmReceiver extends BroadcastReceiver {

    static final String ACTION_RING = "com.quidey.app.alarm.RING";
    static final String ACTION_DONE = "com.quidey.app.alarm.DONE";
    static final String ACTION_SNOOZE = "com.quidey.app.alarm.SNOOZE";
    static final String ACTION_SILENCE = "com.quidey.app.alarm.SILENCE";
    static final String ACTION_ANSWERED = "com.quidey.app.alarm.ANSWERED";

    static final String TAG = "quidey-reminder";
    static final String CHANNEL = "alarm";
    static final String CHANNEL_QUIET = "alarm_quiet";
    static final long RING_FOR_MS = 5 * 60_000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        int id = intent.getIntExtra(Alarms.EXTRA_ID, 0);
        String text = intent.getStringExtra(Alarms.EXTRA_TEXT);
        long at = intent.getLongExtra(Alarms.EXTRA_AT, System.currentTimeMillis());
        if (id == 0 || action == null) return;
        if (text == null) text = "";

        switch (action) {
            case ACTION_RING:
                if (AlarmStore.firstRing(context, id, at)) ring(context, id, text, at);
                break;
            case ACTION_SILENCE:
                notify(context, id, text, at, false);
                break;
            case ACTION_DONE:
            case ACTION_SNOOZE:
                answer(context, id, text, ACTION_SNOOZE.equals(action));
                break;
            default:
                break;
        }
    }

    static void answer(Context context, int id, String text, boolean snooze) {
        int minutes = AlarmStore.snoozeMinutes(context);
        AlarmStore.addAction(context, id, snooze ? "snooze" : "done", minutes);
        NotificationManagerCompat.from(context).cancel(TAG, id);
        cancelSilence(context, id);
        if (snooze) Alarms.snooze(context, id, text, minutes);
        context.sendBroadcast(new Intent(ACTION_ANSWERED).setPackage(context.getPackageName()).putExtra(Alarms.EXTRA_ID, id));
    }

    private static void ring(Context context, int id, String text, long at) {
        notify(context, id, text, at, true);
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        if (manager != null) {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + RING_FOR_MS,
                    silenceIntent(context, id, text, at, PendingIntent.FLAG_UPDATE_CURRENT));
        }
    }

    static PendingIntent silenceIntent(Context context, int id, String text, long at, int flags) {
        Intent intent = new Intent(context, AlarmReceiver.class).setAction(ACTION_SILENCE)
                .putExtra(Alarms.EXTRA_ID, id).putExtra(Alarms.EXTRA_TEXT, text).putExtra(Alarms.EXTRA_AT, at);
        return PendingIntent.getBroadcast(context, Alarms.SILENCE_BASE + id, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    static void cancelSilence(Context context, int id) {
        PendingIntent silence = silenceIntent(context, id, "", 0, PendingIntent.FLAG_NO_CREATE);
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        if (silence != null && manager != null) {
            manager.cancel(silence);
            silence.cancel();
        }
    }

    private static PendingIntent answerIntent(Context context, int id, String text, String action) {
        Intent intent = new Intent(context, AlarmReceiver.class).setAction(action)
                .putExtra(Alarms.EXTRA_ID, id).putExtra(Alarms.EXTRA_TEXT, text);
        int code = (ACTION_DONE.equals(action) ? 700_000 : 600_000) + id;
        return PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent screenIntent(Context context, int id, String text, long at) {
        Intent screen = new Intent(context, AlarmActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                .putExtra(Alarms.EXTRA_ID, id).putExtra(Alarms.EXTRA_TEXT, text).putExtra(Alarms.EXTRA_AT, at);
        return PendingIntent.getActivity(context, 500_000 + id, screen, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void notify(Context context, int id, String text, long at, boolean ringing) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (!manager.areNotificationsEnabled()) {
            // no notification may show: try the screen on its own (Android may refuse an
            // activity started from the background; then nothing shows, the app lists it as missed)
            if (ringing) {
                try {
                    screenIntent(context, id, text, at).send();
                } catch (PendingIntent.CanceledException ignored) {
                    // nothing to show it with
                }
            }
            return;
        }
        ensureChannels(context);
        PendingIntent screen = screenIntent(context, id, text, at);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, ringing ? CHANNEL : CHANNEL_QUIET)
                .setSmallIcon(R.drawable.ic_stat_quidey)
                .setColor(ContextCompat.getColor(context, R.color.quidey_accent))
                .setContentTitle(AlarmStore.label(context, "title", "Erinnerung"))
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setWhen(at)
                .setShowWhen(true)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(ringing ? NotificationCompat.PRIORITY_MAX : NotificationCompat.PRIORITY_DEFAULT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(screen)
                .setAutoCancel(false)
                .setOngoing(ringing)
                .setOnlyAlertOnce(!ringing)
                .setSilent(!ringing)
                .addAction(0, AlarmStore.label(context, "done", "Erledigt"), answerIntent(context, id, text, ACTION_DONE))
                .addAction(0, AlarmStore.label(context, "snooze", "10 Min. später"), answerIntent(context, id, text, ACTION_SNOOZE));
        if (ringing) builder.setFullScreenIntent(screen, true);
        Notification notification = builder.build();
        if (ringing) notification.flags |= Notification.FLAG_INSISTENT;
        try {
            manager.notify(TAG, id, notification);
        } catch (SecurityException missingPermission) {
            // taken away meanwhile
        }
    }

    static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        if (manager.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL,
                    AlarmStore.label(context, "channel", "Erinnerungen (Wecker)"), NotificationManager.IMPORTANCE_HIGH);
            Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            channel.setSound(sound, new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 600, 400, 600, 400, 600});
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            channel.setShowBadge(true);
            manager.createNotificationChannel(channel);
        }
        if (manager.getNotificationChannel(CHANNEL_QUIET) == null) {
            NotificationChannel quiet = new NotificationChannel(CHANNEL_QUIET,
                    AlarmStore.label(context, "channelQuiet", "Erinnerungen (stumm)"), NotificationManager.IMPORTANCE_LOW);
            quiet.setSound(null, null);
            quiet.enableVibration(false);
            quiet.setShowBadge(true);
            manager.createNotificationChannel(quiet);
        }
    }
}
