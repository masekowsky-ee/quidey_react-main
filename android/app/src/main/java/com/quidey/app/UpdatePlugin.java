package com.quidey.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * "QuideyUpdate": updating the app from inside it, through Google Play's in-app updates
 * (src/features/native/appUpdate.js).
 *
 * Works only for an app installed from Google Play; for a sideloaded APK (the download in the
 * settings) `check` rejects and the page sends the person to the download page instead.
 *
 *   check()                       → { available, versionCode, priority, staleDays, flexible,
 *                                     immediate, downloaded }
 *   start({ type })               → { result: "ok" | "cancelled" | "failed" }
 *                                   type "flexible": downloads in the background, the event
 *                                   "downloaded" says it is ready; "immediate": a full-screen
 *                                   update that restarts the app by itself
 *   complete()                    installs a downloaded flexible update (restarts the app)
 *
 * An immediate update that was started and interrupted (the app was closed meanwhile) is taken up
 * again by `check`, which reports it as available.
 */
@CapacitorPlugin(name = "QuideyUpdate")
public class UpdatePlugin extends Plugin {

    private AppUpdateManager manager;
    private AppUpdateInfo lastInfo;

    private final InstallStateUpdatedListener listener = state -> {
        if (state.installStatus() == InstallStatus.DOWNLOADED) {
            notifyListeners("downloaded", new JSObject(), true);
        }
    };

    private AppUpdateManager manager() {
        if (manager == null) {
            manager = AppUpdateManagerFactory.create(getContext());
            manager.registerListener(listener);
        }
        return manager;
    }

    @Override
    protected void handleOnDestroy() {
        if (manager != null) manager.unregisterListener(listener);
    }

    @PluginMethod
    public void check(PluginCall call) {
        manager().getAppUpdateInfo()
                .addOnSuccessListener(info -> {
                    lastInfo = info;
                    int availability = info.updateAvailability();
                    boolean available = availability == UpdateAvailability.UPDATE_AVAILABLE
                            || availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS;
                    JSObject result = new JSObject();
                    result.put("available", available);
                    result.put("versionCode", info.availableVersionCode());
                    result.put("priority", info.updatePriority());
                    Integer stale = info.clientVersionStalenessDays();
                    result.put("staleDays", stale == null ? -1 : stale);
                    result.put("flexible", info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE));
                    result.put("immediate", info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE));
                    result.put("downloaded", info.installStatus() == InstallStatus.DOWNLOADED);
                    call.resolve(result);
                })
                .addOnFailureListener(error -> call.reject("Play is not available: " + error.getMessage()));
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (lastInfo == null || getActivity() == null) {
            call.reject("Check first");
            return;
        }
        int type = "immediate".equals(call.getString("type", "flexible"))
                ? AppUpdateType.IMMEDIATE : AppUpdateType.FLEXIBLE;
        if (!lastInfo.isUpdateTypeAllowed(type)) {
            call.reject("This kind of update is not allowed right now");
            return;
        }
        manager().startUpdateFlow(lastInfo, getActivity(), AppUpdateOptions.newBuilder(type).build())
                .addOnSuccessListener(code -> {
                    JSObject result = new JSObject();
                    // Activity.RESULT_OK = -1, RESULT_CANCELED = 0, anything else: Play's own failure code
                    result.put("result", code == -1 ? "ok" : code == 0 ? "cancelled" : "failed");
                    call.resolve(result);
                })
                .addOnFailureListener(error -> call.reject("The update did not start: " + error.getMessage()));
    }

    @PluginMethod
    public void complete(PluginCall call) {
        manager().completeUpdate()
                .addOnSuccessListener(done -> call.resolve())
                .addOnFailureListener(error -> call.reject("The update could not be installed: " + error.getMessage()));
    }
}
