package com.vibeverse.camera;

import android.content.Context;
import android.graphics.Color;
import android.media.AudioManager;
import android.os.Bundle;
import android.view.KeyEvent;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;
import com.vibeverse.camera.camera.VibeVerseCameraPlugin;

public class MainActivity extends BridgeActivity {

    private volatile boolean volumeZoomInterception = false;
    private volatile boolean activityResumed = false;
    private volatile boolean volumeKeyHeld = false;

    public void setVolumeZoomInterception(boolean enabled) {
        this.volumeZoomInterception = enabled;
        if (!enabled && this.volumeKeyHeld) {
            this.volumeKeyHeld = false;
            VibeVerseDevicePlugin.dispatchVolumeKey("any", "cancel", 0);
        }
    }

    private boolean isInActiveCall() {
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return false;
        int mode = am.getMode();
        return mode == AudioManager.MODE_IN_CALL
            || mode == AudioManager.MODE_IN_COMMUNICATION
            || mode == AudioManager.MODE_RINGTONE;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(VibeVerseDevicePlugin.class);
        registerPlugin(VibeVerseCameraPlugin.class);
        super.onCreate(savedInstanceState);
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#08090B"));
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebSettings settings = getBridge().getWebView().getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            getBridge().getWebView().setBackgroundColor(Color.parseColor("#08090B"));
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        this.activityResumed = true;
    }

    @Override
    public void onPause() {
        this.activityResumed = false;
        if (this.volumeKeyHeld) {
            this.volumeKeyHeld = false;
            VibeVerseDevicePlugin.dispatchVolumeKey("any", "cancel", 0);
        }
        super.onPause();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int keyCode = event.getKeyCode();
        boolean isVolumeKey = keyCode == KeyEvent.KEYCODE_VOLUME_UP
            || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN;

        if (isVolumeKey && this.activityResumed && this.volumeZoomInterception && !isInActiveCall()) {
            String keyName = keyCode == KeyEvent.KEYCODE_VOLUME_UP ? "up" : "down";
            int action = event.getAction();
            if (action == KeyEvent.ACTION_DOWN) {
                this.volumeKeyHeld = true;
                VibeVerseDevicePlugin.dispatchVolumeKey(keyName, "down", event.getRepeatCount());
                return true;
            }
            if (action == KeyEvent.ACTION_UP) {
                this.volumeKeyHeld = false;
                VibeVerseDevicePlugin.dispatchVolumeKey(keyName, "up", 0);
                return true;
            }
        }

        return super.dispatchKeyEvent(event);
    }
}
