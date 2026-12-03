package com.quidey.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

import java.text.DateFormat;
import java.util.Date;

/**
 * The reminder over the whole screen, also over the lock screen, like an alarm clock (opened by
 * the notification's full-screen intent, see AlarmReceiver). The ringing is the notification's
 * (insistent, alarm sound); answering here ends it. Native and on its own, so it is there at once,
 * without starting the web app. Back does nothing: one of the two buttons answers it.
 */
public class AlarmActivity extends AppCompatActivity {

    private int reminderId;
    private String text;

    private final BroadcastReceiver answered = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            // answered from the notification (or another screen of the same reminder)
            if (intent.getIntExtra(Alarms.EXTRA_ID, 0) == reminderId) finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        showOverLockScreen();
        setContentView(R.layout.activity_alarm);
        read(getIntent());

        Button done = findViewById(R.id.alarm_done);
        Button snooze = findViewById(R.id.alarm_snooze);
        done.setText(AlarmStore.label(this, "done", "Erledigt"));
        snooze.setText(AlarmStore.label(this, "snooze", "10 Min. später"));
        done.setOnClickListener(v -> answer(false));
        snooze.setOnClickListener(v -> answer(true));

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // stays until answered
            }
        });
        ContextCompat.registerReceiver(this, answered, new IntentFilter(AlarmReceiver.ACTION_ANSWERED), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        read(intent);
    }

    private void read(Intent intent) {
        reminderId = intent.getIntExtra(Alarms.EXTRA_ID, 0);
        text = intent.getStringExtra(Alarms.EXTRA_TEXT);
        if (text == null) text = "";
        long at = intent.getLongExtra(Alarms.EXTRA_AT, System.currentTimeMillis());
        ((TextView) findViewById(R.id.alarm_label)).setText(AlarmStore.label(this, "title", "Erinnerung"));
        ((TextView) findViewById(R.id.alarm_time)).setText(DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(at)));
        ((TextView) findViewById(R.id.alarm_text)).setText(text);
        if (reminderId == 0) finish();
    }

    private void answer(boolean snooze) {
        AlarmReceiver.answer(this, reminderId, text, snooze);
        finish();
    }

    private void showOverLockScreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        // on while it rings; the buttons work over the lock screen, nothing is unlocked for it
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void onDestroy() {
        try {
            unregisterReceiver(answered);
        } catch (IllegalArgumentException notRegistered) {
            // finished before it was registered
        }
        super.onDestroy();
    }
}
