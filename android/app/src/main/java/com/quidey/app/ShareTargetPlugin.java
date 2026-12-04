package com.quidey.app;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * "QuideyShare": text another app shares into Quidey ("Share → Quidey", an intent-filter for
 * ACTION_SEND text/plain on MainActivity). The page makes a new task of it
 * (src/features/native/deepLinks.js).
 *
 * The text that opened the app (a cold start) is kept until the page asks for it with
 * `takePending`; when the app is already running the event "shared" { text } comes at once.
 *
 *   takePending() → { text }   the text once, then ""
 */
@CapacitorPlugin(name = "QuideyShare")
public class ShareTargetPlugin extends Plugin {

    private String pending = "";

    @Override
    public void load() {
        if (getActivity() != null) remember(getActivity().getIntent(), false);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        remember(intent, true);
    }

    private void remember(Intent intent, boolean live) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        if (intent.getType() == null || !intent.getType().startsWith("text/")) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.trim().isEmpty()) return;
        // handled once: opening the app again from the recents must not share it again
        intent.setAction(Intent.ACTION_MAIN);
        if (live) {
            JSObject data = new JSObject();
            data.put("text", text);
            notifyListeners("shared", data, true);
        } else {
            pending = text;
        }
    }

    @PluginMethod
    public void takePending(PluginCall call) {
        JSObject result = new JSObject();
        result.put("text", pending);
        pending = "";
        call.resolve(result);
    }
}
