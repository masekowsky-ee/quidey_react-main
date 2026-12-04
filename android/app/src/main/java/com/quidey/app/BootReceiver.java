package com.quidey.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Android forgets every alarm on a restart, an app update and a change of the clock; exact
 * alarms allowed later should take over the inexact ones. Then the stored list is set again
 * (AlarmStore), without the app having to run.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Alarms.setStored(context);
    }
}
