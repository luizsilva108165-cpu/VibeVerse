package com.vibeverse.camera.camera

import android.Manifest
import androidx.appcompat.app.AppCompatActivity
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * Capacitor bridge plugin exposing VibeVerseCameraEngine (Kotlin + CameraX + Camera2)
 * to the shared React/TypeScript camera interface.
 */
@CapacitorPlugin(
    name = "VibeVerseCamera",
    permissions = [
        Permission(alias = "camera", strings = [Manifest.permission.CAMERA]),
        Permission(alias = "microphone", strings = [Manifest.permission.RECORD_AUDIO]),
    ]
)
class VibeVerseCameraPlugin : Plugin() {

    private var engine: VibeVerseCameraEngine? = null

    override fun load() {
        val act = activity as? AppCompatActivity ?: return
        engine = VibeVerseCameraEngine(act) { eventName, payload ->
            notifyListeners(eventName, payload)
        }
    }

    override fun handleOnPause() {
        super.handleOnPause()
        engine?.onHostPause()
    }

    override fun handleOnDestroy() {
        engine?.onHostDestroy()
        engine = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun initializeCamera(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        val facing = call.getString("facing", "environment") ?: "environment"
        val cameraId = call.getString("cameraId")
        val attachPreview = call.getBoolean("attachPreviewBehindWebView", false) ?: false
        eng.initializeCamera(facing, cameraId, attachPreview) { state ->
            call.resolve(state)
        }
    }

    @PluginMethod
    fun stopCamera(call: PluginCall) {
        engine?.stopCamera()
        call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun switchCamera(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        val facing = call.getString("facing")
        eng.switchCamera(facing) { state ->
            call.resolve(state)
        }
    }

    @PluginMethod
    fun capturePhoto(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        val saveToLibrary = call.getBoolean("saveToLibrary", true) ?: true
        eng.capturePhoto(saveToLibrary) { result ->
            call.resolve(result)
        }
    }

    @PluginMethod
    fun startRecording(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        val includeAudio = call.getBoolean("includeAudio", true) ?: true
        eng.startRecording(includeAudio) { result ->
            call.resolve(result)
        }
    }

    @PluginMethod
    fun stopRecording(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        eng.stopRecording { result ->
            call.resolve(result)
        }
    }

    @PluginMethod
    fun pauseRecording(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        call.resolve(eng.pauseRecording())
    }

    @PluginMethod
    fun resumeRecording(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        call.resolve(eng.resumeRecording())
    }

    @PluginMethod
    fun setZoom(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        val zoom = call.getDouble("zoom", 1.0) ?: 1.0
        call.resolve(JSObject().put("ok", eng.setZoom(zoom)))
    }

    @PluginMethod
    fun setFocus(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        val x = call.getDouble("x", 0.5) ?: 0.5
        val y = call.getDouble("y", 0.5) ?: 0.5
        call.resolve(JSObject().put("ok", eng.setFocus(x, y)))
    }

    @PluginMethod
    fun setExposure(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        val ev = call.getDouble("ev", 0.0) ?: 0.0
        call.resolve(JSObject().put("ok", eng.setExposure(ev)))
    }

    @PluginMethod
    fun setFlash(call: PluginCall) {
        val eng = engine ?: return call.reject("Camera engine unavailable")
        val mode = call.getString("mode", "off") ?: "off"
        call.resolve(JSObject().put("ok", eng.setFlash(mode)))
    }

    @PluginMethod
    fun prepareScreenFlash(call: PluginCall) {
        val eng = engine ?: return call.resolve(JSObject().put("appliedBrightness", false))
        call.resolve(eng.prepareScreenFlash())
    }

    @PluginMethod
    fun restoreScreenFlash(call: PluginCall) {
        val eng = engine ?: return call.resolve(JSObject().put("ok", true))
        call.resolve(JSObject().put("ok", eng.restoreScreenFlash()))
    }

    @PluginMethod
    fun setPreviewVisible(call: PluginCall) {
        val eng = engine ?: return call.resolve(JSObject().put("ok", false))
        val visible = call.getBoolean("visible", false) ?: false
        call.resolve(JSObject().put("ok", eng.setPreviewVisible(visible)))
    }

    @PluginMethod
    fun getCameraCapabilities(call: PluginCall) {
        val eng = engine ?: return call.resolve(JSObject().put("available", false))
        call.resolve(eng.getCapabilitiesObject())
    }

    @PluginMethod
    fun getCameraState(call: PluginCall) {
        val eng = engine ?: return call.resolve(JSObject().put("initialized", false))
        call.resolve(eng.getStateObject())
    }

    @PluginMethod
    fun checkPermissions(call: PluginCall) {
        val eng = engine ?: return call.resolve(JSObject())
        call.resolve(JSObject().apply {
            put("camera", if (eng.hasCameraPermission()) "granted" else "prompt")
            put("microphone", if (eng.hasMicrophonePermission()) "granted" else "prompt")
            put("photos", if (eng.hasPhotoLibraryPermission()) "granted" else "prompt")
        })
    }

    @PluginMethod
    fun requestPermission(call: PluginCall) {
        val perm = call.getString("permission", "camera") ?: "camera"
        if (perm == "microphone") {
            requestPermissionForAlias("microphone", call, "onPermissionResult")
        } else {
            requestPermissionForAlias("camera", call, "onPermissionResult")
        }
    }

    @PermissionCallback
    private fun onPermissionResult(call: PluginCall) {
        val perm = call.getString("permission", "camera") ?: "camera"
        val state = getPermissionState(if (perm == "microphone") "microphone" else "camera")
        val status = when (state) {
            PermissionState.GRANTED -> "granted"
            PermissionState.DENIED -> "denied"
            else -> "prompt"
        }
        notifyListeners("permissionChanged", JSObject().apply {
            put("permission", perm)
            put("status", status)
        })
        call.resolve(JSObject().put("status", status))
    }

    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        val eng = engine ?: return call.resolve(JSObject().put("ok", false))
        call.resolve(JSObject().put("ok", eng.openAppSettings()))
    }
}
