package com.quidey.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // the app's own plugins (before the bridge starts): sign in with Google, Quidey Pro via Google Play,
        // analytics with consent, the focus timer's notification
        registerPlugin(GoogleSignInPlugin.class);
        registerPlugin(BillingPlugin.class);
        registerPlugin(AnalyticsPlugin.class);
        // the lasting notification with the focus time (src/features/session/focusNotification.js)
        registerPlugin(FocusNotificationPlugin.class);
        // testers' reminders as an alarm clock, full screen (src/features/native/alarms.js)
        registerPlugin(AlarmsPlugin.class);
        // the test push, shown by the app while it is open (src/features/native/nativePush.js)
        registerPlugin(NoticePlugin.class);
        // leaving the app during a focus round: awake time away, one nudge (src/features/focus/useFocusAway.js)
        registerPlugin(AwayPlugin.class);
        // speaking instead of typing (src/features/voice/voice.js)
        registerPlugin(VoicePlugin.class);
        // updating from inside the app through Google Play (src/features/native/appUpdate.js)
        registerPlugin(UpdatePlugin.class);
        // "Share to Quidey" (src/features/native/deepLinks.js)
        registerPlugin(ShareTargetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
