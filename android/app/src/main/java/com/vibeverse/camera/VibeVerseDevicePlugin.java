package com.vibeverse.camera;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.DisplayCutout;
import android.view.WindowInsets;
import android.view.WindowManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "VibeVerseDevice")
public class VibeVerseDevicePlugin extends Plugin {

    private static volatile VibeVerseDevicePlugin activeInstance = null;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static void dispatchVolumeKey(String key, String action, int repeatCount) {
        VibeVerseDevicePlugin instance = activeInstance;
        if (instance == null) return;
        JSObject payload = new JSObject();
        payload.put("key", key);
        payload.put("action", action);
        payload.put("repeatCount", repeatCount);
        instance.notifyListeners("volumeKeyEvent", payload, false);
    }

    @PluginMethod
    public void setCameraControlActive(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).setVolumeZoomInterception(enabled);
        }
        JSObject ret = new JSObject();
        ret.put("active", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void getRingerMode(PluginCall call) {
        String ringerMode = readRingerMode(getContext());
        JSObject ret = new JSObject();
        ret.put("ringerMode", ringerMode);
        call.resolve(ret);
    }

    @PluginMethod
    public void getHardwareLayoutInfo(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        ret.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
        ret.put("brand", Build.BRAND != null ? Build.BRAND : "");
        ret.put("model", Build.MODEL != null ? Build.MODEL : "");
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("osVersion", "Android " + (Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : String.valueOf(Build.VERSION.SDK_INT)));

        int orientation = context.getResources().getConfiguration().orientation;
        ret.put("orientation", orientation == Configuration.ORIENTATION_LANDSCAPE ? "landscape" : "portrait");

        DisplayMetrics dm = context.getResources().getDisplayMetrics();
        ret.put("screenWidthPx", dm.widthPixels);
        ret.put("screenHeightPx", dm.heightPixels);
        ret.put("density", dm.density);
        ret.put("refreshRateHz", readRefreshRateHz(context));

        boolean hasCutout = false;
        int insetTop = 0;
        int insetBottom = 0;
        int insetLeft = 0;
        int insetRight = 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && getActivity() != null && getActivity().getWindow() != null) {
            WindowInsets insets = getActivity().getWindow().getDecorView().getRootWindowInsets();
            if (insets != null) {
                DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout != null) {
                    insetTop = cutout.getSafeInsetTop();
                    insetBottom = cutout.getSafeInsetBottom();
                    insetLeft = cutout.getSafeInsetLeft();
                    insetRight = cutout.getSafeInsetRight();
                    hasCutout = insetTop > 0 || insetLeft > 0 || insetRight > 0 || insetBottom > 0;
                }
            }
        }
        JSObject safeArea = new JSObject();
        safeArea.put("top", insetTop / Math.max(1f, dm.density));
        safeArea.put("right", insetRight / Math.max(1f, dm.density));
        safeArea.put("bottom", insetBottom / Math.max(1f, dm.density));
        safeArea.put("left", insetLeft / Math.max(1f, dm.density));
        ret.put("safeArea", safeArea);
        ret.put("hasDisplayCutout", hasCutout);
        // Android OS does not expose exact physical millimeter coordinates of hardware volume keys.
        ret.put("exactButtonCoordsAvailable", false);
        ret.put("ringerMode", readRingerMode(context));
        ret.put("ringerDetectionSupported", true);
        call.resolve(ret);
    }

    private double readRefreshRateHz(Context context) {
        try {
            Display display = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && getActivity() != null) {
                display = getActivity().getDisplay();
            } else if (context != null) {
                WindowManager wm = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
                if (wm != null) {
                    display = wm.getDefaultDisplay();
                }
            }
            if (display != null) {
                double hz = display.getRefreshRate();
                if (hz >= 24.0 && hz <= 240.0) {
                    return Math.round(hz * 10.0) / 10.0;
                }
            }
        } catch (Exception ignored) {
            // Fall back to 0 (unknown)
        }
        return 0.0;
    }

    private String readRingerMode(Context context) {
        if (context == null) return "normal";
        AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return "normal";
        int mode = am.getRingerMode();
        if (mode == AudioManager.RINGER_MODE_SILENT) return "silent";
        if (mode == AudioManager.RINGER_MODE_VIBRATE) return "vibrate";
        return "normal";
    }

    private String cameraHardwareLevelName(int level) {
        if (level == CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_LEGACY) return "legacy";
        if (level == CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_LIMITED) return "limited";
        if (level == CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_FULL) return "full";
        if (level == CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_3) return "level3";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                && level == CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_EXTERNAL) {
            return "external";
        }
        return "unknown";
    }

    @PluginMethod
    public void getDeviceCapabilities(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();

        ret.put("platform", "android");
        ret.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
        ret.put("brand", Build.BRAND != null ? Build.BRAND : "");
        ret.put("model", Build.MODEL != null ? Build.MODEL : "");
        ret.put("hardware", Build.HARDWARE != null ? Build.HARDWARE : "");
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("osVersion", "Android " + (Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : String.valueOf(Build.VERSION.SDK_INT)));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ret.put("socModel", Build.SOC_MODEL != null ? Build.SOC_MODEL : "");
        }

        JSArray abis = new JSArray();
        if (Build.SUPPORTED_ABIS != null) {
            for (String abi : Build.SUPPORTED_ABIS) {
                abis.put(abi);
            }
        }
        ret.put("supportedAbis", abis);
        ret.put("refreshRateHz", readRefreshRateHz(context));

        // Real RAM metrics
        ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        if (am != null) {
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            ret.put("totalMemoryMb", mi.totalMem / (1024.0 * 1024.0));
            ret.put("availableMemoryMb", mi.availMem / (1024.0 * 1024.0));
            ret.put("lowMemory", mi.lowMemory);
            ret.put("memoryClassMb", am.getMemoryClass());
            ret.put("largeMemoryClassMb", am.getLargeMemoryClass());
            ret.put("isLowRamDevice", am.isLowRamDevice());
        }

        ret.put("cpuCores", Runtime.getRuntime().availableProcessors());

        // Real battery & power-save state (sticky broadcast requires no extra permission)
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        boolean isPowerSave = false;
        if (pm != null) {
            try {
                isPowerSave = pm.isPowerSaveMode();
            } catch (Exception ignored) {
                isPowerSave = false;
            }
        }
        ret.put("isPowerSaveMode", isPowerSave);

        try {
            IntentFilter batteryFilter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
            Intent batteryIntent = context.registerReceiver(null, batteryFilter);
            if (batteryIntent != null) {
                int level = batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                int status = batteryIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                if (level >= 0 && scale > 0) {
                    ret.put("batteryLevelPct", Math.round((level * 100f) / scale));
                }
                boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL;
                ret.put("batteryCharging", charging);
            }
        } catch (Exception ignored) {
            // Leave battery fields unset if restricted
        }

        // Real thermal status on Android 10+ (API 29+)
        String thermalStatus = "unknown";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm != null) {
            int status = pm.getCurrentThermalStatus();
            switch (status) {
                case PowerManager.THERMAL_STATUS_NONE:
                    thermalStatus = "nominal";
                    break;
                case PowerManager.THERMAL_STATUS_LIGHT:
                    thermalStatus = "light";
                    break;
                case PowerManager.THERMAL_STATUS_MODERATE:
                    thermalStatus = "moderate";
                    break;
                case PowerManager.THERMAL_STATUS_SEVERE:
                    thermalStatus = "severe";
                    break;
                case PowerManager.THERMAL_STATUS_CRITICAL:
                case PowerManager.THERMAL_STATUS_EMERGENCY:
                case PowerManager.THERMAL_STATUS_SHUTDOWN:
                    thermalStatus = "critical";
                    break;
                default:
                    thermalStatus = "unknown";
            }
        }
        ret.put("thermalStatus", thermalStatus);

        // Optional depth/ToF & Camera2 hardware level check (never required for basic face tracking)
        boolean hasDepth = false;
        int cameraCount = 0;
        String cameraHardwareLevel = "unknown";
        try {
            CameraManager camMgr = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
            if (camMgr != null) {
                String[] ids = camMgr.getCameraIdList();
                cameraCount = ids.length;
                for (String camId : ids) {
                    CameraCharacteristics chars = camMgr.getCameraCharacteristics(camId);
                    Integer facing = chars.get(CameraCharacteristics.LENS_FACING);
                    Integer hwLevel = chars.get(CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL);
                    if (hwLevel != null && (facing == null || facing == CameraCharacteristics.LENS_FACING_BACK)
                            && "unknown".equals(cameraHardwareLevel)) {
                        cameraHardwareLevel = cameraHardwareLevelName(hwLevel);
                    }
                    int[] caps = chars.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
                    if (caps != null) {
                        for (int cap : caps) {
                            if (cap == CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_DEPTH_OUTPUT) {
                                hasDepth = true;
                                break;
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // Gracefully leave defaults if Camera2 inspection is restricted without CAMERA permission
        }
        ret.put("hasDepthSensor", hasDepth);
        ret.put("depthSensorKind", hasDepth ? "tof" : "none");
        ret.put("cameraCount", cameraCount);
        ret.put("cameraHardwareLevel", cameraHardwareLevel);

        // Hardware video encoder detection via MediaCodecList
        boolean hwAvc = false;
        boolean hwHevc = false;
        boolean hwVp9 = false;
        boolean hwVp8 = false;
        JSArray encoderNames = new JSArray();
        try {
            MediaCodecList codecList = new MediaCodecList(MediaCodecList.REGULAR_CODECS);
            for (MediaCodecInfo info : codecList.getCodecInfos()) {
                if (!info.isEncoder()) continue;
                String lowerName = info.getName() != null ? info.getName().toLowerCase() : "";
                boolean isHardware = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? info.isHardwareAccelerated()
                    : !lowerName.contains("google")
                        && !lowerName.contains("c2.android")
                        && !lowerName.contains("sw.");
                if (!isHardware) continue;

                for (String type : info.getSupportedTypes()) {
                    if ("video/avc".equalsIgnoreCase(type)) {
                        hwAvc = true;
                        if (encoderNames.length() < 8) encoderNames.put(info.getName());
                    } else if ("video/hevc".equalsIgnoreCase(type)) {
                        hwHevc = true;
                        if (encoderNames.length() < 8) encoderNames.put(info.getName());
                    } else if ("video/x-vnd.on2.vp9".equalsIgnoreCase(type)) {
                        hwVp9 = true;
                        if (encoderNames.length() < 8) encoderNames.put(info.getName());
                    } else if ("video/x-vnd.on2.vp8".equalsIgnoreCase(type)) {
                        hwVp8 = true;
                        if (encoderNames.length() < 8) encoderNames.put(info.getName());
                    }
                }
            }
        } catch (Exception ignored) {
            // Leave defaults safely if codec inspection throws
        }
        ret.put("hardwareAvcEncoder", hwAvc);
        ret.put("hardwareHevcEncoder", hwHevc);
        ret.put("hardwareVp9Encoder", hwVp9);
        ret.put("hardwareVp8Encoder", hwVp8);
        ret.put("encoderNames", encoderNames);

        call.resolve(ret);
    }
}
