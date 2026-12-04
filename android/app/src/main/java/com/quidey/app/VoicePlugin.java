package com.quidey.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;

/**
 * "QuideyVoice": speaking instead of typing (src/features/voice/voice.js). Android's own
 * SpeechRecognizer (the WebView has no Web Speech API); the audio goes to the phone's speech
 * service, never to Quidey. Asks for the microphone on the first start.
 *
 *   start({ language: "de-DE", continuous }) → events "partial" { text }, "final" { text },
 *     "error" { code: not-allowed | no-speech | network | unavailable }, "end"
 *   stop()
 *   permission() / requestPermission() → { state: granted | denied | prompt }
 *   openSettings(): Android's page for Quidey (Berechtigungen → Mikrofon)
 * text is everything said in this dictation so far. continuous keeps listening through pauses
 * (dictating into a note) until stop().
 */
@CapacitorPlugin(name = "QuideyVoice", permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
})
public class VoicePlugin extends Plugin {

    private SpeechRecognizer recognizer;
    private String language = "de-DE";
    private boolean continuous;
    private boolean stopping;
    private final StringBuilder done = new StringBuilder();

    @PluginMethod
    public void available(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(result);
    }

    // the microphone permission: { state: granted | denied | prompt }
    private String micState() {
        PermissionState state = getPermissionState("microphone");
        return state == PermissionState.GRANTED ? "granted" : state == PermissionState.DENIED ? "denied" : "prompt";
    }

    @PluginMethod
    public void permission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("state", micState());
        call.resolve(result);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) { permission(call); return; }
        requestPermissionForAlias("microphone", call, "afterAsking");
    }

    @PermissionCallback
    private void afterAsking(PluginCall call) {
        permission(call);
    }

    // Android's page for Quidey, where the microphone can be allowed once it was refused for good
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                android.net.Uri.parse("package:" + getContext().getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "afterPermission");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) begin(call);
        else call.reject("The microphone isn't allowed", "NOT_ALLOWED");
    }

    private void begin(PluginCall call) {
        language = call.getString("language", "de-DE");
        continuous = Boolean.TRUE.equals(call.getBoolean("continuous", false));
        stopping = false;
        done.setLength(0);
        getActivity().runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("No speech recognition on this phone", "UNAVAILABLE");
                return;
            }
            listen();
            call.resolve();
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopping = true;
        getActivity().runOnUiThread(() -> {
            // stopListening still hands over what was said (onResults), then it ends
            if (recognizer != null) recognizer.stopListening();
            else finish();
        });
        call.resolve();
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (recognizer != null) {
            stopping = true;
            recognizer.cancel();
            finish();
        }
    }

    private void listen() {
        if (recognizer != null) recognizer.destroy();
        recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
        recognizer.setRecognitionListener(listener);
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        recognizer.startListening(intent);
    }

    private void finish() {
        if (recognizer != null) {
            recognizer.destroy();
            recognizer = null;
        }
        notifyListeners("end", new JSObject());
    }

    private String with(String piece) {
        if (piece == null || piece.isEmpty()) return done.toString();
        return done.length() == 0 ? piece : done + " " + piece;
    }

    private static String first(Bundle results) {
        ArrayList<String> matches = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return matches == null || matches.isEmpty() ? "" : matches.get(0);
    }

    private void emit(String event, String text) {
        JSObject data = new JSObject();
        data.put("text", text);
        notifyListeners(event, data);
    }

    private final RecognitionListener listener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) { }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float rmsdB) { }
        @Override public void onBufferReceived(byte[] buffer) { }
        @Override public void onEndOfSpeech() { }
        @Override public void onEvent(int eventType, Bundle params) { }

        @Override
        public void onPartialResults(Bundle partialResults) {
            emit("partial", with(first(partialResults)));
        }

        @Override
        public void onResults(Bundle results) {
            String piece = first(results);
            if (!piece.isEmpty()) {
                if (done.length() > 0) done.append(' ');
                done.append(piece);
            }
            emit("final", done.toString());
            if (continuous && !stopping) listen();
            else finish();
        }

        @Override
        public void onError(int error) {
            boolean silence = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
            // a pause while dictating into a note: go on listening
            if (silence && continuous && !stopping) { listen(); return; }
            String code = silence ? "no-speech"
                    : error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "not-allowed"
                    : (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) ? "network"
                    : "unavailable";
            JSObject data = new JSObject();
            data.put("code", code);
            notifyListeners("error", data);
            finish();
        }
    };
}
