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
 * "QuideyNotice": one plain notification, shown by the app itself
 * (src/features/native/nativePush.js, onNativePushInApp).
 *
 * A push from Firebase that comes while the app is open is handed to the app only; Android shows
 * nothing. The test from Settings → "Test senden" always comes then, so the app shows it here, on
 * the channel of its kind (the push channels the app made: plan, digest, messages, social, groups).
 * A channel that isn't there yet is made like "plan". A tap opens the app. Without the
 * notification permission nothing is shown; it is never asked for here.
 *
 *   show({ title, body, channel })
 */
@CapacitorPlugin(name = "QuideyNotice")
public class NoticePlugin extends Plugin {

    private static final int REQUEST = 4712;
    private static int nextId = 5000;

    private String ensureChannel(Context context, String id) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return id;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(id) != null) return id;
        NotificationChannel channel = new NotificationChannel(id, "Aufgaben & Termine", NotificationManager.IMPORTANCE_HIGH);
        manager.createNotificationChannel(channel);
        return id;
    }

    @PluginMethod
    public void show(PluginCall call) {
        Context context = getContext();
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (!manager.areNotificationsEnabled()) {
            call.resolve();
            return;
        }
        String channel = ensureChannel(context, call.getString("channel", "plan"));

        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, REQUEST, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String body = call.getString("body", "");
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_stat_quidey)
                .setColor(ContextCompat.getColor(context, R.color.quidey_accent))
                .setContentTitle(call.getString("title", "Quidey"))
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(tap);

        try {
            manager.notify(nextId++, builder.build());
        } catch (SecurityException missingPermission) {
            // the permission was taken away meanwhile: nothing to show
        }
        call.resolve();
    }
}
