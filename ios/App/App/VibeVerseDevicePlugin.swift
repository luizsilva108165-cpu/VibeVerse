import Foundation
import UIKit
import AVFoundation
import Capacitor
import os

/**
 * Initial native iOS device capability plugin for VibeVerse (Stage 1 foundation).
 *
 * Mirrors the JS contract exposed by Android's `VibeVerseDevicePlugin.java` while
 * reporting Apple platform realities honestly:
 * - No public iOS API reliably reads the physical hardware mute switch.
 * - Unrestricted hardware volume-button interception is not permitted on iOS.
 * - AVFoundation capture & VideoToolbox encoder probing are deferred to Stage 2.
 */
@objc(VibeVerseDevicePlugin)
public class VibeVerseDevicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VibeVerseDevicePlugin"
    public let jsName = "VibeVerseDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getDeviceCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getHardwareLayoutInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getRingerMode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setCameraControlActive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "triggerHaptic", returnType: CAPPluginReturnPromise)
    ]

    @objc func getDeviceCapabilities(_ call: CAPPluginCall) {
        let processInfo = ProcessInfo.processInfo
        let totalMemoryMb = Double(processInfo.physicalMemory) / (1024.0 * 1024.0)
        let availableBytes = os_proc_available_memory()
        let availableMemoryMb: Any = availableBytes > 0
            ? Double(availableBytes) / (1024.0 * 1024.0)
            : NSNull()
        let lowMemory = availableBytes > 0 ? (Double(availableBytes) / (1024.0 * 1024.0)) < 256.0 : totalMemoryMb <= 2048.0

        let thermalState = mapThermalState(processInfo.thermalState)
        let depthInfo = detectOptionalDepthHardware()
        let isLowPower = processInfo.isLowPowerModeEnabled

        DispatchQueue.main.async { [weak self] in
            let device = UIDevice.current
            let prevBatteryEnabled = device.isBatteryMonitoringEnabled
            device.isBatteryMonitoringEnabled = true
            let rawLevel = device.batteryLevel
            let batteryState = device.batteryState
            device.isBatteryMonitoringEnabled = prevBatteryEnabled

            let batteryLevelPct: Any = rawLevel >= 0 ? Int(round(rawLevel * 100.0)) : NSNull()
            let batteryCharging = batteryState == .charging || batteryState == .full
            let refreshRateHz = UIScreen.main.maximumFramesPerSecond

            call.resolve([
                "platform": "ios",
                "manufacturer": "Apple",
                "brand": "Apple",
                "model": self?.hardwareModelIdentifier() ?? device.model,
                "osVersion": "iOS \(device.systemVersion)",
                "cpuCores": processInfo.activeProcessorCount,
                "totalMemoryMb": totalMemoryMb,
                "availableMemoryMb": availableMemoryMb,
                "lowMemory": lowMemory,
                "isLowRamDevice": totalMemoryMb <= 2500.0,
                "isPowerSaveMode": isLowPower,
                "batteryLevelPct": batteryLevelPct,
                "batteryCharging": batteryCharging,
                "refreshRateHz": refreshRateHz,
                "thermalState": thermalState,
                "thermalStatus": thermalState,
                "hasDepthSensor": depthInfo.hasDepth,
                "depthSensorKind": depthInfo.kind,
                // Native VideoToolbox encoder probing is deferred to Stage 2 AVFoundation plugin.
                "hardwareAvcEncoder": false,
                "hardwareHevcEncoder": false,
                "hardwareVp9Encoder": false,
                "hardwareVp8Encoder": false,
                "encoderNames": [] as [String],
                "encoderInspectionNote": "Deferred to Stage 2 native AVFoundation plugin"
            ])
        }
    }

    @objc func getHardwareLayoutInfo(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            let device = UIDevice.current
            let screen = UIScreen.main
            let bounds = screen.bounds
            let scale = screen.scale
            let widthPx = Int(bounds.width * scale)
            let heightPx = Int(bounds.height * scale)

            let window = self?.bridge?.viewController?.view.window
                ?? UIApplication.shared.connectedScenes
                    .compactMap { $0 as? UIWindowScene }
                    .flatMap { $0.windows }
                    .first { $0.isKeyWindow }

            let insets = window?.safeAreaInsets ?? .zero
            let hasDisplayCutout = insets.top > 20.0 || insets.left > 0.0 || insets.right > 0.0

            let orientation: String
            if let interfaceOrientation = window?.windowScene?.interfaceOrientation {
                orientation = interfaceOrientation.isLandscape ? "landscape" : "portrait"
            } else {
                orientation = bounds.width > bounds.height ? "landscape" : "portrait"
            }

            call.resolve([
                "manufacturer": "Apple",
                "brand": "Apple",
                "model": self?.hardwareModelIdentifier() ?? device.model,
                "osVersion": "iOS \(device.systemVersion)",
                "orientation": orientation,
                "screenWidthPx": widthPx,
                "screenHeightPx": heightPx,
                "density": Double(scale),
                "safeArea": [
                    "top": Double(insets.top),
                    "right": Double(insets.right),
                    "bottom": Double(insets.bottom),
                    "left": Double(insets.left)
                ],
                "hasDisplayCutout": hasDisplayCutout,
                "exactButtonCoordsAvailable": false,
                "ringerMode": "unknown",
                "ringerDetectionSupported": false
            ])
        }
    }

    @objc func getRingerMode(_ call: CAPPluginCall) {
        // iOS does not expose a reliable public API for reading the physical mute switch.
        call.resolve([
            "ringerMode": "unknown",
            "supported": false,
            "reason": "iOS does not expose a public API to read the hardware mute switch."
        ])
    }

    @objc func setCameraControlActive(_ call: CAPPluginCall) {
        // iOS prohibits unrestricted interception of physical volume buttons.
        // Stage 2 may evaluate AVCaptureEventInteraction on iOS 17.2+ with native AVFoundation.
        call.resolve([
            "active": false,
            "supported": false,
            "reason": "Unrestricted volume-button interception is not permitted on iOS. Stage 2 can evaluate AVCaptureEventInteraction (iOS 17.2+)."
        ])
    }

    @objc func triggerHaptic(_ call: CAPPluginCall) {
        let style = call.getString("style") ?? "light"
        DispatchQueue.main.async {
            switch style {
            case "heavy":
                let generator = UIImpactFeedbackGenerator(style: .heavy)
                generator.prepare()
                generator.impactOccurred()
            case "medium":
                let generator = UIImpactFeedbackGenerator(style: .medium)
                generator.prepare()
                generator.impactOccurred()
            case "selection":
                let generator = UISelectionFeedbackGenerator()
                generator.prepare()
                generator.selectionChanged()
            case "success":
                let generator = UINotificationFeedbackGenerator()
                generator.prepare()
                generator.notificationOccurred(.success)
            default:
                let generator = UIImpactFeedbackGenerator(style: .light)
                generator.prepare()
                generator.impactOccurred()
            }
            call.resolve(["triggered": true])
        }
    }

    private func mapThermalState(_ state: ProcessInfo.ThermalState) -> String {
        switch state {
        case .nominal:
            return "nominal"
        case .fair:
            return "light"
        case .serious:
            return "moderate"
        case .critical:
            return "critical"
        @unknown default:
            return "unknown"
        }
    }

    private func detectOptionalDepthHardware() -> (hasDepth: Bool, kind: String) {
        // Depth hardware is strictly optional; basic AR face tracking uses MediaPipe landmarks.
        var rearTypes: [AVCaptureDevice.DeviceType] = []
        if #available(iOS 15.4, *) {
            rearTypes.append(.builtInLiDARDepthCamera)
        }
        if !rearTypes.isEmpty {
            let lidarSession = AVCaptureDevice.DiscoverySession(
                deviceTypes: rearTypes,
                mediaType: .video,
                position: .back
            )
            if !lidarSession.devices.isEmpty {
                return (true, "lidar")
            }
        }

        let trueDepthSession = AVCaptureDevice.DiscoverySession(
            deviceTypes: [.builtInTrueDepthCamera],
            mediaType: .video,
            position: .front
        )
        if !trueDepthSession.devices.isEmpty {
            return (true, "truedepth")
        }

        return (false, "none")
    }

    private func hardwareModelIdentifier() -> String {
        var systemInfo = utsname()
        uname(&systemInfo)
        let mirror = Mirror(reflecting: systemInfo.machine)
        let identifier = mirror.children.reduce("") { result, element in
            guard let value = element.value as? Int8, value != 0 else { return result }
            return result + String(UnicodeScalar(UInt8(value)))
        }
        return identifier.isEmpty ? UIDevice.current.model : identifier
    }
}
