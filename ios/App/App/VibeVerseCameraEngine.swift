import Foundation
import UIKit
import AVFoundation
import Photos

/**
 * VibeVerse native iOS camera engine powered by AVFoundation + Photos framework.
 *
 * All AVCaptureSession mutations execute strictly on a dedicated serial `sessionQueue`
 * so the main UI thread is never blocked.
 *
 * Features:
 * - Front/rear camera discovery (ultra-wide, wide, telephoto, front)
 * - AVCapturePhotoOutput (JPEG + HEIC when supported)
 * - AVCaptureMovieFileOutput with lazy audio input attachment only when recording with audio
 * - Tap-to-focus & exposure point of interest, exposure EV bias, zoom factor clamping
 * - Physical rear flash mode (off/on/auto)
 * - Front-camera Screen Flash brightness save/override/restore via UIScreen.main.brightness
 * - PHPhotoLibrary saving with honest permission/failure reporting
 * - Session interruption, runtime error, and foreground/background lifecycle handling
 *
 * Note: AVCaptureMovieFileOutput does not natively support pause/resume; the engine reports
 * `supported: false` honestly rather than simulating pause/resume.
 */
final class VibeVerseCameraEngine: NSObject {
    typealias EventHandler = (_ name: String, _ data: [String: Any]) -> Void

    private let session = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "com.vibeverse.camera.sessionQueue", qos: .userInitiated)
    private let photoOutput = AVCapturePhotoOutput()
    private let movieOutput = AVCaptureMovieFileOutput()

    private weak var hostViewController: UIViewController?
    private var previewContainer: UIView?
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private var videoInput: AVCaptureDeviceInput?
    private var audioInput: AVCaptureDeviceInput?
    private var currentDevice: AVCaptureDevice?

    private var initialized: Bool = false
    private var previewVisible: Bool = false
    private var currentFacing: String = "environment"
    private var currentFlashMode: String = "off"
    private var currentZoom: Double = 1.0
    private var currentExposureEv: Double = 0.0
    private var recordingHasAudio: Bool = false
    private var recordingStartTime: TimeInterval = 0
    private var lastError: String?

    private var savedScreenBrightness: CGFloat?
    private var screenFlashActive: Bool = false

    private var pendingPhotoCompletion: (([String: Any]) -> Void)?
    private var pendingPhotoSaveToLibrary: Bool = true
    private var pendingPhotoIsHeic: Bool = false
    private var pendingStopCompletion: (([String: Any]) -> Void)?
    private var pendingRecordingSaveToLibrary: Bool = true

    private let onEvent: EventHandler

    init(hostViewController: UIViewController?, onEvent: @escaping EventHandler) {
        self.hostViewController = hostViewController
        self.onEvent = onEvent
        super.init()
        registerNotifications()
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        restoreScreenFlash()
        let captureSession = session
        sessionQueue.async {
            if captureSession.isRunning {
                captureSession.stopRunning()
            }
        }
    }

    private func registerNotifications() {
        let nc = NotificationCenter.default
        nc.addObserver(
            self,
            selector: #selector(handleSessionRuntimeError(_:)),
            name: .AVCaptureSessionRuntimeError,
            object: session
        )
        nc.addObserver(
            self,
            selector: #selector(handleSessionWasInterrupted(_:)),
            name: .AVCaptureSessionWasInterrupted,
            object: session
        )
        nc.addObserver(
            self,
            selector: #selector(handleSessionInterruptionEnded(_:)),
            name: .AVCaptureSessionInterruptionEnded,
            object: session
        )
        nc.addObserver(
            self,
            selector: #selector(handleAppDidEnterBackground),
            name: UIApplication.didEnterBackgroundNotification,
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleAppWillEnterForeground),
            name: UIApplication.willEnterForegroundNotification,
            object: nil
        )
    }

    @objc private func handleSessionRuntimeError(_ notification: Notification) {
        let err = notification.userInfo?[AVCaptureSessionErrorKey] as? AVError
        let msg = err?.localizedDescription ?? "AVCaptureSession runtime error"
        lastError = msg
        onEvent("cameraError", ["code": "runtime-error", "message": msg])
    }

    @objc private func handleSessionWasInterrupted(_ notification: Notification) {
        onEvent("cameraError", ["code": "interrupted", "message": "Camera session was interrupted by the system."])
    }

    @objc private func handleSessionInterruptionEnded(_ notification: Notification) {
        sessionQueue.async { [weak self] in
            guard let self = self, self.initialized, !self.session.isRunning else { return }
            self.session.startRunning()
            self.onEvent("cameraReady", self.stateDictionary())
        }
    }

    @objc private func handleAppDidEnterBackground() {
        _ = restoreScreenFlash()
        sessionQueue.async { [weak self] in
            guard let self = self else { return }
            if self.movieOutput.isRecording {
                self.movieOutput.stopRecording()
            }
            if self.session.isRunning {
                self.session.stopRunning()
            }
        }
    }

    @objc private func handleAppWillEnterForeground() {
        sessionQueue.async { [weak self] in
            guard let self = self, self.initialized else { return }
            guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else {
                self.onEvent("permissionChanged", ["permission": "camera", "status": "denied"])
                return
            }
            if !self.session.isRunning {
                self.session.startRunning()
                self.onEvent("cameraReady", self.stateDictionary())
            }
        }
    }

    func permissionStatuses() -> [String: String] {
        return [
            "camera": mapAVStatus(AVCaptureDevice.authorizationStatus(for: .video)),
            "microphone": mapAVStatus(AVCaptureDevice.authorizationStatus(for: .audio)),
            "photos": mapPHStatus(PHPhotoLibrary.authorizationStatus(for: .addOnly))
        ]
    }

    func requestPermission(_ kind: String, completion: @escaping (String) -> Void) {
        switch kind {
        case "microphone":
            AVCaptureDevice.requestAccess(for: .audio) { granted in
                let status = granted ? "granted" : "denied"
                self.onEvent("permissionChanged", ["permission": "microphone", "status": status])
                completion(status)
            }
        case "photos":
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { st in
                let status = self.mapPHStatus(st)
                self.onEvent("permissionChanged", ["permission": "photos", "status": status])
                completion(status)
            }
        default:
            AVCaptureDevice.requestAccess(for: .video) { granted in
                let status = granted ? "granted" : "denied"
                self.onEvent("permissionChanged", ["permission": "camera", "status": status])
                completion(status)
            }
        }
    }

    func openAppSettings(completion: @escaping (Bool) -> Void) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString),
                  UIApplication.shared.canOpenURL(url) else {
                completion(false)
                return
            }
            UIApplication.shared.open(url, options: [:]) { success in
                completion(success)
            }
        }
    }

    func capabilitiesDictionary() -> [String: Any] {
        let types: [AVCaptureDevice.DeviceType] = [
            .builtInUltraWideCamera,
            .builtInWideAngleCamera,
            .builtInTelephotoCamera
        ]
        let discovery = AVCaptureDevice.DiscoverySession(
            deviceTypes: types,
            mediaType: .video,
            position: .unspecified
        )
        var devicesArr: [[String: Any]] = []
        var hasFront = false
        var hasRear = false
        var anyFlash = false

        for dev in discovery.devices {
            let facingStr = dev.position == .front ? "user" : "environment"
            if dev.position == .front { hasFront = true }
            if dev.position == .back { hasRear = true }
            if dev.hasFlash && dev.position == .back { anyFlash = true }

            let role: String
            switch dev.deviceType {
            case .builtInUltraWideCamera: role = "ultra-wide"
            case .builtInTelephotoCamera: role = "telephoto"
            default: role = dev.position == .front ? "front" : "main"
            }

            devicesArr.append([
                "id": dev.uniqueID,
                "facing": facingStr,
                "role": role,
                "label": dev.localizedName,
                "minZoom": Double(dev.minAvailableVideoZoomFactor),
                "maxZoom": min(Double(dev.maxAvailableVideoZoomFactor), 10.0),
                "hasFlash": dev.hasFlash,
                "hasTorch": dev.hasTorch
            ])
        }

        let supportsHeic = photoOutput.availablePhotoCodecTypes.contains(.hevc)
        let activeDev = currentDevice
        let minEv = Double(activeDev?.minExposureTargetBias ?? -2.0)
        let maxEv = Double(activeDev?.maxExposureTargetBias ?? 2.0)

        var videoRes: [[String: Any]] = []
        if session.canSetSessionPreset(.hd1280x720) {
            videoRes.append(["width": 1280, "height": 720, "fps": [30]])
        }
        if session.canSetSessionPreset(.hd1920x1080) {
            videoRes.append(["width": 1920, "height": 1080, "fps": [30, 60]])
        }
        if session.canSetSessionPreset(.hd4K3840x2160) {
            videoRes.append(["width": 3840, "height": 2160, "fps": [30]])
        }

        return [
            "platform": "ios",
            "engine": "ios-avfoundation",
            "available": hasFront || hasRear,
            "devices": devicesArr,
            "supportsFrontCamera": hasFront,
            "supportsRearCamera": hasRear,
            "supportsFlash": activeDev?.hasFlash ?? anyFlash,
            "supportsTorch": activeDev?.hasTorch ?? anyFlash,
            "supportsScreenFlashBrightness": true,
            "supportsTapToFocus": activeDev?.isFocusPointOfInterestSupported ?? true,
            "supportsExposureCompensation": activeDev != nil,
            "minExposureEv": minEv,
            "maxExposureEv": maxEv,
            "minZoom": Double(activeDev?.minAvailableVideoZoomFactor ?? 1.0),
            "maxZoom": min(Double(activeDev?.maxAvailableVideoZoomFactor ?? 5.0), 10.0),
            "supportsPauseResumeRecording": false,
            "supportsHeic": supportsHeic,
            "supportsVideoResolutions": videoRes,
            "supportsPhotoResolutions": []
        ]
    }

    func stateDictionary() -> [String: Any] {
        let elapsedMs: Int
        if movieOutput.isRecording && recordingStartTime > 0 {
            elapsedMs = Int(max(0, (Date().timeIntervalSince1970 - recordingStartTime) * 1000))
        } else {
            elapsedMs = 0
        }
        return [
            "initialized": initialized,
            "previewActive": previewVisible && session.isRunning,
            "facing": currentFacing,
            "activeCameraId": currentDevice?.uniqueID as Any,
            "zoom": currentZoom,
            "flashMode": currentFlashMode,
            "exposureEv": currentExposureEv,
            "isRecording": movieOutput.isRecording,
            "isRecordingPaused": false,
            "recordingDurationMs": elapsedMs,
            "screenFlashActive": screenFlashActive,
            "lastError": lastError as Any
        ]
    }

    func initializeCamera(
        facing: String,
        preferredCameraId: String?,
        attachPreview: Bool,
        completion: @escaping ([String: Any]) -> Void
    ) {
        guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else {
            lastError = "Camera permission not granted"
            onEvent("cameraError", ["code": "permission-denied", "message": "Camera permission is required."])
            completion(stateDictionary())
            return
        }

        let targetFacing = facing == "user" ? "user" : "environment"
        sessionQueue.async { [weak self] in
            guard let self = self else { return }
            self.session.beginConfiguration()
            if self.session.canSetSessionPreset(.photo) {
                self.session.sessionPreset = .photo
            }

            if let existing = self.videoInput {
                self.session.removeInput(existing)
                self.videoInput = nil
            }

            let position: AVCaptureDevice.Position = targetFacing == "user" ? .front : .back
            let device = self.selectDevice(position: position, preferredId: preferredCameraId)
            guard let selected = device,
                  let input = try? AVCaptureDeviceInput(device: selected),
                  self.session.canAddInput(input) else {
                self.session.commitConfiguration()
                self.lastError = "No camera device available"
                self.initialized = false
                self.onEvent("cameraError", ["code": "not-found", "message": "No compatible camera found."])
                completion(self.stateDictionary())
                return
            }

            self.session.addInput(input)
            self.videoInput = input
            self.currentDevice = selected
            self.currentFacing = targetFacing
            self.currentZoom = 1.0

            if !self.session.outputs.contains(self.photoOutput), self.session.canAddOutput(self.photoOutput) {
                self.session.addOutput(self.photoOutput)
                self.photoOutput.isHighResolutionCaptureEnabled = true
            }
            if !self.session.outputs.contains(self.movieOutput), self.session.canAddOutput(self.movieOutput) {
                self.session.addOutput(self.movieOutput)
            }

            self.session.commitConfiguration()
            self.initialized = true
            self.lastError = nil

            if !self.session.isRunning {
                self.session.startRunning()
            }

            if attachPreview {
                self.setPreviewVisible(true)
            }

            let state = self.stateDictionary()
            self.onEvent("cameraReady", state)
            self.onEvent("capabilitiesChanged", self.capabilitiesDictionary())
            completion(state)
        }
    }

    func stopCamera(completion: @escaping () -> Void) {
        _ = restoreScreenFlash()
        sessionQueue.async { [weak self] in
            guard let self = self else { return completion() }
            if self.movieOutput.isRecording {
                self.movieOutput.stopRecording()
            }
            if self.session.isRunning {
                self.session.stopRunning()
            }
            self.initialized = false
            self.previewVisible = false
            DispatchQueue.main.async {
                self.previewContainer?.isHidden = true
                completion()
            }
        }
    }

    func switchCamera(facing: String?, completion: @escaping ([String: Any]) -> Void) {
        let target: String
        if facing == "user" || facing == "environment" {
            target = facing!
        } else {
            target = currentFacing == "environment" ? "user" : "environment"
        }
        initializeCamera(facing: target, preferredCameraId: nil, attachPreview: previewVisible) { state in
            self.onEvent("cameraChanged", state)
            completion(state)
        }
    }

    func setPreviewVisible(_ visible: Bool) {
        previewVisible = visible
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let vc = self.hostViewController else { return }
            if self.previewContainer == nil {
                let container = UIView(frame: vc.view.bounds)
                container.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                container.backgroundColor = .black
                let layer = AVCaptureVideoPreviewLayer(session: self.session)
                layer.videoGravity = .resizeAspectFill
                layer.frame = container.bounds
                container.layer.addSublayer(layer)
                vc.view.insertSubview(container, at: 0)
                self.previewContainer = container
                self.previewLayer = layer
            }
            self.previewLayer?.frame = self.previewContainer?.bounds ?? vc.view.bounds
            self.previewContainer?.isHidden = !visible
        }
    }

    func setZoom(_ ratio: Double) -> Bool {
        guard let dev = currentDevice else { return false }
        let clamped = max(Double(dev.minAvailableVideoZoomFactor), min(Double(dev.maxAvailableVideoZoomFactor), ratio))
        sessionQueue.async {
            do {
                try dev.lockForConfiguration()
                dev.videoZoomFactor = CGFloat(clamped)
                dev.unlockForConfiguration()
                self.currentZoom = (clamped * 100.0).rounded() / 100.0
            } catch {
                // Ignore zoom configuration failure
            }
        }
        return true
    }

    func setFocus(x: Double, y: Double) -> Bool {
        guard let dev = currentDevice else { return false }
        let point = CGPoint(x: max(0, min(1, x)), y: max(0, min(1, y)))
        sessionQueue.async {
            do {
                try dev.lockForConfiguration()
                if dev.isFocusPointOfInterestSupported {
                    dev.focusPointOfInterest = point
                    if dev.isFocusModeSupported(.autoFocus) {
                        dev.focusMode = .autoFocus
                    }
                }
                if dev.isExposurePointOfInterestSupported {
                    dev.exposurePointOfInterest = point
                    if dev.isExposureModeSupported(.continuousAutoExposure) {
                        dev.exposureMode = .continuousAutoExposure
                    }
                }
                dev.unlockForConfiguration()
            } catch {
                // Ignore focus failure
            }
        }
        return dev.isFocusPointOfInterestSupported
    }

    func setExposure(ev: Double) -> Bool {
        guard let dev = currentDevice else { return false }
        let clamped = Float(max(Double(dev.minExposureTargetBias), min(Double(dev.maxExposureTargetBias), ev)))
        sessionQueue.async {
            do {
                try dev.lockForConfiguration()
                dev.setExposureTargetBias(clamped) { _ in }
                dev.unlockForConfiguration()
                self.currentExposureEv = Double(clamped)
            } catch {
                // Ignore exposure bias failure
            }
        }
        return true
    }

    func setFlash(mode: String) -> Bool {
        let safeMode = (mode == "on" || mode == "auto") ? mode : "off"
        currentFlashMode = safeMode
        guard let dev = currentDevice, dev.hasTorch, currentFacing == "environment" else {
            return true
        }
        sessionQueue.async {
            do {
                try dev.lockForConfiguration()
                dev.torchMode = safeMode == "on" ? .on : .off
                dev.unlockForConfiguration()
            } catch {
                // Ignore torch failure
            }
        }
        return true
    }

    func prepareScreenFlash(completion: @escaping ([String: Any]) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                return completion(["appliedBrightness": false])
            }
            if self.savedScreenBrightness == nil {
                self.savedScreenBrightness = UIScreen.main.brightness
            }
            let prev = self.savedScreenBrightness ?? UIScreen.main.brightness
            UIScreen.main.brightness = 1.0
            self.screenFlashActive = true
            self.onEvent("screenFlashStateChanged", ["active": true, "appliedBrightness": true])
            completion([
                "appliedBrightness": true,
                "previousBrightness": Double(prev)
            ])
        }
    }

    @discardableResult
    func restoreScreenFlash() -> Bool {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if let prev = self.savedScreenBrightness {
                UIScreen.main.brightness = prev
            }
            self.savedScreenBrightness = nil
            self.screenFlashActive = false
            self.onEvent("screenFlashStateChanged", ["active": false])
        }
        return true
    }

    func capturePhoto(format: String, saveToLibrary: Bool, completion: @escaping ([String: Any]) -> Void) {
        sessionQueue.async { [weak self] in
            guard let self = self, self.initialized, self.session.isRunning else {
                completion([
                    "ok": false,
                    "mimeType": "image/jpeg",
                    "width": 0,
                    "height": 0,
                    "timestampMs": Int(Date().timeIntervalSince1970 * 1000),
                    "savedToLibrary": false,
                    "error": "AVFoundation session is not active."
                ])
                return
            }

            let useHeic = format == "heic" && self.photoOutput.availablePhotoCodecTypes.contains(.hevc)
            let settings = useHeic
                ? AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.hevc])
                : AVCapturePhotoSettings()

            if let dev = self.currentDevice, dev.hasFlash && self.currentFacing == "environment" {
                switch self.currentFlashMode {
                case "on": settings.flashMode = .on
                case "auto": settings.flashMode = .auto
                default: settings.flashMode = .off
                }
            } else {
                settings.flashMode = .off
            }

            self.pendingPhotoCompletion = completion
            self.pendingPhotoSaveToLibrary = saveToLibrary
            self.pendingPhotoIsHeic = useHeic
            self.photoOutput.capturePhoto(with: settings, delegate: self)
        }
    }

    func startRecording(includeAudio: Bool, saveToLibrary: Bool, completion: @escaping ([String: Any]) -> Void) {
        sessionQueue.async { [weak self] in
            guard let self = self, self.initialized else {
                completion(["ok": false, "error": "AVFoundation session is not initialized."])
                return
            }
            if self.movieOutput.isRecording {
                completion(["ok": false, "error": "Recording is already active."])
                return
            }

            // Attach microphone input lazily ONLY when video recording requests audio and user authorized it.
            let shouldAudio = includeAudio && AVCaptureDevice.authorizationStatus(for: .audio) == .authorized
            self.session.beginConfiguration()
            if shouldAudio && self.audioInput == nil {
                if let mic = AVCaptureDevice.default(for: .audio),
                   let micInput = try? AVCaptureDeviceInput(device: mic),
                   self.session.canAddInput(micInput) {
                    self.session.addInput(micInput)
                    self.audioInput = micInput
                }
            } else if !shouldAudio, let existingMic = self.audioInput {
                self.session.removeInput(existingMic)
                self.audioInput = nil
            }
            self.session.commitConfiguration()
            self.recordingHasAudio = shouldAudio && self.audioInput != nil
            self.pendingRecordingSaveToLibrary = saveToLibrary

            let fileName = "VibeVerse_\(Int(Date().timeIntervalSince1970 * 1000)).mp4"
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
            try? FileManager.default.removeItem(at: url)
            self.movieOutput.startRecording(to: url, recordingDelegate: self)
            completion(["ok": true, "hasAudio": self.recordingHasAudio])
        }
    }

    func stopRecording(completion: @escaping ([String: Any]) -> Void) {
        sessionQueue.async { [weak self] in
            guard let self = self, self.movieOutput.isRecording else {
                completion([
                    "ok": false,
                    "mimeType": "video/mp4",
                    "width": 0,
                    "height": 0,
                    "durationMs": 0,
                    "hasAudio": false,
                    "timestampMs": Int(Date().timeIntervalSince1970 * 1000),
                    "savedToLibrary": false,
                    "error": "No active recording."
                ])
                return
            }
            self.pendingStopCompletion = completion
            self.movieOutput.stopRecording()
        }
    }

    private func selectDevice(position: AVCaptureDevice.Position, preferredId: String?) -> AVCaptureDevice? {
        if let id = preferredId, !id.isEmpty, let exact = AVCaptureDevice(uniqueID: id) {
            return exact
        }
        return AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position)
            ?? AVCaptureDevice.DiscoverySession(
                deviceTypes: [.builtInUltraWideCamera, .builtInTelephotoCamera],
                mediaType: .video,
                position: position
            ).devices.first
    }

    private func mapAVStatus(_ status: AVAuthorizationStatus) -> String {
        switch status {
        case .authorized: return "granted"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "prompt"
        @unknown default: return "unknown"
        }
    }

    private func mapPHStatus(_ status: PHAuthorizationStatus) -> String {
        switch status {
        case .authorized, .limited: return "granted"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "prompt"
        @unknown default: return "unknown"
        }
    }
}

extension VibeVerseCameraEngine: AVCapturePhotoCaptureDelegate {
    func photoOutput(
        _ output: AVCapturePhotoOutput,
        didFinishProcessingPhoto photo: AVCapturePhoto,
        error: Error?
    ) {
        let done = pendingPhotoCompletion
        let saveLib = pendingPhotoSaveToLibrary
        pendingPhotoCompletion = nil

        if let error = error {
            let payload: [String: Any] = [
                "ok": false,
                "mimeType": "image/jpeg",
                "width": 0,
                "height": 0,
                "timestampMs": Int(Date().timeIntervalSince1970 * 1000),
                "savedToLibrary": false,
                "error": error.localizedDescription
            ]
            onEvent("cameraError", ["code": "capture-failed", "message": error.localizedDescription])
            done?(payload)
            return
        }

        guard let data = photo.fileDataRepresentation() else {
            done?([
                "ok": false,
                "mimeType": "image/jpeg",
                "width": 0,
                "height": 0,
                "timestampMs": Int(Date().timeIntervalSince1970 * 1000),
                "savedToLibrary": false,
                "error": "Could not encode photo data."
            ])
            return
        }

        let dims = photo.resolvedSettings.photoDimensions
        let isHeic = pendingPhotoIsHeic
        pendingPhotoIsHeic = false
        let ext = isHeic ? "heic" : "jpg"
        let mime = isHeic ? "image/heic" : "image/jpeg"
        let fileURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("VibeVerse_\(Int(Date().timeIntervalSince1970 * 1000)).\(ext)")
        try? data.write(to: fileURL, options: .atomic)

        let finishWithResult: (Bool, String?) -> Void = { saved, errMsg in
            var result: [String: Any] = [
                "ok": true,
                "uri": fileURL.absoluteString,
                "filePath": fileURL.path,
                "mimeType": mime,
                "width": Int(dims.width),
                "height": Int(dims.height),
                "sizeBytes": data.count,
                "timestampMs": Int(Date().timeIntervalSince1970 * 1000),
                "savedToLibrary": saved
            ]
            if let errMsg = errMsg {
                result["error"] = errMsg
            }
            self.onEvent("photoCaptured", result)
            done?(result)
        }

        if saveLib {
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
                guard status == .authorized || status == .limited else {
                    finishWithResult(false, "Photos permission not granted.")
                    return
                }
                PHPhotoLibrary.shared().performChanges({
                    let req = PHAssetCreationRequest.forAsset()
                    req.addResource(with: .photo, data: data, options: nil)
                }) { success, saveErr in
                    finishWithResult(success, saveErr?.localizedDescription)
                }
            }
        } else {
            finishWithResult(false, nil)
        }
    }
}

extension VibeVerseCameraEngine: AVCaptureFileOutputRecordingDelegate {
    func fileOutput(
        _ output: AVCaptureFileOutput,
        didStartRecordingTo fileURL: URL,
        from connections: [AVCaptureConnection]
    ) {
        recordingStartTime = Date().timeIntervalSince1970
        onEvent("recordingStarted", stateDictionary())
    }

    func fileOutput(
        _ output: AVCaptureFileOutput,
        didFinishRecordingTo outputFileURL: URL,
        from connections: [AVCaptureConnection],
        error: Error?
    ) {
        let elapsedMs = Int(max(0, (Date().timeIntervalSince1970 - recordingStartTime) * 1000))
        recordingStartTime = 0
        let done = pendingStopCompletion
        let saveLib = pendingRecordingSaveToLibrary
        pendingStopCompletion = nil

        if let error = error {
            let payload: [String: Any] = [
                "ok": false,
                "mimeType": "video/mp4",
                "width": 0,
                "height": 0,
                "durationMs": elapsedMs,
                "hasAudio": recordingHasAudio,
                "timestampMs": Int(Date().timeIntervalSince1970 * 1000),
                "savedToLibrary": false,
                "error": error.localizedDescription
            ]
            onEvent("recordingError", payload)
            done?(payload)
            return
        }

        let finish: (Bool, String?) -> Void = { saved, errMsg in
            var result: [String: Any] = [
                "ok": true,
                "uri": outputFileURL.absoluteString,
                "filePath": outputFileURL.path,
                "mimeType": "video/mp4",
                "width": 0,
                "height": 0,
                "durationMs": elapsedMs,
                "hasAudio": self.recordingHasAudio,
                "timestampMs": Int(Date().timeIntervalSince1970 * 1000),
                "savedToLibrary": saved
            ]
            if let errMsg = errMsg {
                result["error"] = errMsg
            }
            self.onEvent("recordingStopped", result)
            done?(result)
        }

        if saveLib {
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
                guard status == .authorized || status == .limited else {
                    finish(false, "Photos permission not granted.")
                    return
                }
                PHPhotoLibrary.shared().performChanges({
                    PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: outputFileURL)
                }) { success, saveErr in
                    finish(success, saveErr?.localizedDescription)
                }
            }
        } else {
            finish(false, nil)
        }
    }
}
