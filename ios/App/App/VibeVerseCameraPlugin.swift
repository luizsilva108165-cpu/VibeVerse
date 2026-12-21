import Foundation
import Capacitor

/**
 * Capacitor bridged plugin exposing VibeVerseCameraEngine (Swift + AVFoundation)
 * to the shared React/TypeScript camera layer on iOS.
 */
@objc(VibeVerseCameraPlugin)
public class VibeVerseCameraPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VibeVerseCameraPlugin"
    public let jsName = "VibeVerseCamera"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "initializeCamera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopCamera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "switchCamera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capturePhoto", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pauseRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resumeRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setZoom", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setFocus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setExposure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setFlash", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepareScreenFlash", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restoreScreenFlash", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPreviewVisible", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCameraCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCameraState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise)
    ]

    private var engine: VibeVerseCameraEngine?

    public override func load() {
        super.load()
        engine = VibeVerseCameraEngine(hostViewController: bridge?.viewController) { [weak self] eventName, payload in
            self?.notifyListeners(eventName, data: payload)
        }
    }

    @objc func initializeCamera(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.reject("Camera engine unavailable") }
        let facing = call.getString("facing") ?? "environment"
        let cameraId = call.getString("cameraId")
        let attachPreview = call.getBool("attachPreviewBehindWebView") ?? false
        eng.initializeCamera(facing: facing, preferredCameraId: cameraId, attachPreview: attachPreview) { state in
            call.resolve(state)
        }
    }

    @objc func stopCamera(_ call: CAPPluginCall) {
        engine?.stopCamera {
            call.resolve(["ok": true])
        }
    }

    @objc func switchCamera(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.reject("Camera engine unavailable") }
        let facing = call.getString("facing")
        eng.switchCamera(facing: facing) { state in
            call.resolve(state)
        }
    }

    @objc func capturePhoto(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.reject("Camera engine unavailable") }
        let format = call.getString("format") ?? "jpeg"
        let saveToLibrary = call.getBool("saveToLibrary") ?? true
        eng.capturePhoto(format: format, saveToLibrary: saveToLibrary) { result in
            call.resolve(result)
        }
    }

    @objc func startRecording(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.reject("Camera engine unavailable") }
        let includeAudio = call.getBool("includeAudio") ?? true
        let saveToLibrary = call.getBool("saveToLibrary") ?? true
        eng.startRecording(includeAudio: includeAudio, saveToLibrary: saveToLibrary) { result in
            call.resolve(result)
        }
    }

    @objc func stopRecording(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.reject("Camera engine unavailable") }
        eng.stopRecording { result in
            call.resolve(result)
        }
    }

    @objc func pauseRecording(_ call: CAPPluginCall) {
        call.resolve([
            "ok": false,
            "supported": false,
            "reason": "AVCaptureMovieFileOutput does not support native pause/resume on iOS."
        ])
    }

    @objc func resumeRecording(_ call: CAPPluginCall) {
        call.resolve([
            "ok": false,
            "supported": false,
            "reason": "AVCaptureMovieFileOutput does not support native pause/resume on iOS."
        ])
    }

    @objc func setZoom(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["ok": false]) }
        let zoom = call.getDouble("zoom") ?? 1.0
        call.resolve(["ok": eng.setZoom(zoom)])
    }

    @objc func setFocus(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["ok": false]) }
        let x = call.getDouble("x") ?? 0.5
        let y = call.getDouble("y") ?? 0.5
        call.resolve(["ok": eng.setFocus(x: x, y: y)])
    }

    @objc func setExposure(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["ok": false]) }
        let ev = call.getDouble("ev") ?? 0.0
        call.resolve(["ok": eng.setExposure(ev: ev)])
    }

    @objc func setFlash(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["ok": false]) }
        let mode = call.getString("mode") ?? "off"
        call.resolve(["ok": eng.setFlash(mode: mode)])
    }

    @objc func prepareScreenFlash(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["appliedBrightness": false]) }
        eng.prepareScreenFlash { result in
            call.resolve(result)
        }
    }

    @objc func restoreScreenFlash(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["ok": true]) }
        call.resolve(["ok": eng.restoreScreenFlash()])
    }

    @objc func setPreviewVisible(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["ok": false]) }
        let visible = call.getBool("visible") ?? false
        eng.setPreviewVisible(visible)
        call.resolve(["ok": true])
    }

    @objc func getCameraCapabilities(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["available": false]) }
        call.resolve(eng.capabilitiesDictionary())
    }

    @objc func getCameraState(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["initialized": false]) }
        call.resolve(eng.stateDictionary())
    }

    @objc func checkPermissions(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve([:]) }
        call.resolve(eng.permissionStatuses())
    }

    @objc func requestPermission(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["status": "unknown"]) }
        let permission = call.getString("permission") ?? "camera"
        eng.requestPermission(permission) { status in
            call.resolve(["status": status])
        }
    }

    @objc func openAppSettings(_ call: CAPPluginCall) {
        guard let eng = engine else { return call.resolve(["ok": false]) }
        eng.openAppSettings { ok in
            call.resolve(["ok": ok])
        }
    }
}
