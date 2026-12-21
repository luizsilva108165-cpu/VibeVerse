package com.vibeverse.camera.camera

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.Settings
import android.util.Size
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.MediaStoreOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * VibeVerse native Android camera engine powered by Jetpack CameraX + Camera2 interop + MediaStore.
 *
 * Manages lifecycle-aware preview behind the Capacitor WebView (when requested),
 * photo capture, video recording with pause/resume, zoom, focus, exposure compensation,
 * physical rear flash/torch, and front-camera Screen Flash window brightness overrides.
 */
class VibeVerseCameraEngine(
    private val activity: AppCompatActivity,
    private val onEvent: (String, JSObject) -> Unit
) {
    private val cameraExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val mainExecutor = ContextCompat.getMainExecutor(activity)

    private var cameraProvider: ProcessCameraProvider? = null
    private var activeCamera: Camera? = null
    private var previewUseCase: Preview? = null
    private var imageCapture: ImageCapture? = null
    private var videoCapture: VideoCapture<Recorder>? = null
    private var activeRecording: Recording? = null
    private var previewView: PreviewView? = null

    @Volatile
    private var initialized: Boolean = false
    @Volatile
    private var previewVisible: Boolean = false
    @Volatile
    private var currentFacing: String = "environment"
    @Volatile
    private var activeCameraId: String? = null
    @Volatile
    private var currentZoom: Double = 1.0
    @Volatile
    private var currentFlashMode: String = "off"
    @Volatile
    private var currentExposureEv: Double = 0.0
    @Volatile
    private var isRecording: Boolean = false
    @Volatile
    private var isRecordingPaused: Boolean = false
    @Volatile
    private var recordingStartMs: Long = 0L
    @Volatile
    private var recordingAccumulatedMs: Long = 0L
    @Volatile
    private var lastError: String? = null

    private var savedScreenBrightness: Float? = null
    private var screenFlashActive: Boolean = false
    private var pendingStopCallback: ((JSObject) -> Unit)? = null
    private var recordingHasAudio: Boolean = false

    fun hasCameraPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun hasMicrophonePermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun hasPhotoLibraryPermission(): Boolean {
        return when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ->
                ContextCompat.checkSelfPermission(
                    activity,
                    Manifest.permission.READ_MEDIA_IMAGES
                ) == PackageManager.PERMISSION_GRANTED
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q -> true
            else -> ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            ) == PackageManager.PERMISSION_GRANTED
        }
    }

    fun openAppSettings(): Boolean {
        return try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", activity.packageName, null)
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        } catch (_: Throwable) {
            false
        }
    }

    fun getStateObject(): JSObject {
        val elapsedMs = if (isRecording) {
            recordingAccumulatedMs + if (isRecordingPaused) 0L else max(0L, System.currentTimeMillis() - recordingStartMs)
        } else {
            0L
        }
        return JSObject().apply {
            put("initialized", initialized)
            put("previewActive", previewVisible && initialized)
            put("facing", currentFacing)
            put("activeCameraId", activeCameraId)
            put("zoom", currentZoom)
            put("flashMode", currentFlashMode)
            put("exposureEv", currentExposureEv)
            put("isRecording", isRecording)
            put("isRecordingPaused", isRecordingPaused)
            put("recordingDurationMs", elapsedMs)
            put("screenFlashActive", screenFlashActive)
            put("lastError", lastError)
        }
    }

    @OptIn(ExperimentalCamera2Interop::class)
    fun getCapabilitiesObject(): JSObject {
        val manager = activity.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
        val devicesArr = JSArray()
        var hasFront = false
        var hasRear = false
        var anyFlash = false
        var hardwareLevel = "unknown"
        val videoRes = JSArray()
        val photoRes = JSArray()

        if (manager != null) {
            try {
                for (camId in manager.cameraIdList) {
                    val chars = manager.getCameraCharacteristics(camId)
                    val facingInt = chars.get(CameraCharacteristics.LENS_FACING)
                    val facingStr = when (facingInt) {
                        CameraCharacteristics.LENS_FACING_FRONT -> {
                            hasFront = true
                            "user"
                        }
                        CameraCharacteristics.LENS_FACING_BACK -> {
                            hasRear = true
                            "environment"
                        }
                        else -> continue
                    }
                    val hasFlash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
                    if (hasFlash && facingStr == "environment") {
                        anyFlash = true
                    }
                    val focalLengths = chars.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)
                    val focal = focalLengths?.firstOrNull()?.toDouble()
                    val pixelArray = chars.get(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE)
                    val maxZoom = chars.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM)?.toDouble() ?: 3.0
                    val role = when {
                        facingStr == "user" -> "front"
                        focal != null && focal < 2.5 -> "ultra-wide"
                        focal != null && focal >= 6.0 -> "telephoto"
                        else -> "main"
                    }
                    val hwLevelInt = chars.get(CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL)
                    if (facingStr == "environment" && hardwareLevel == "unknown") {
                        hardwareLevel = when (hwLevelInt) {
                            CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_LEVEL_3 -> "level3"
                            CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_FULL -> "full"
                            CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_LIMITED -> "limited"
                            CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_LEGACY -> "legacy"
                            else -> "unknown"
                        }
                    }

                    val devObj = JSObject().apply {
                        put("id", camId)
                        put("facing", facingStr)
                        put("role", role)
                        put("label", if (facingStr == "user") "Front Camera ($camId)" else "Rear $role ($camId)")
                        if (focal != null) put("focalLengthMm", focal)
                        put("minZoom", 1.0)
                        put("maxZoom", min(maxZoom, 10.0))
                        put("hasFlash", hasFlash)
                        put("hasTorch", hasFlash)
                        if (pixelArray != null) {
                            put("sensorWidth", pixelArray.width)
                            put("sensorHeight", pixelArray.height)
                        }
                    }
                    devicesArr.put(devObj)

                    if (facingStr == currentFacing) {
                        val map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
                        val jpegSizes: Array<Size>? = map?.getOutputSizes(android.graphics.ImageFormat.JPEG)
                        jpegSizes?.sortedByDescending { it.width * it.height }?.take(6)?.forEach { s ->
                            photoRes.put(JSObject().apply {
                                put("width", s.width)
                                put("height", s.height)
                            })
                        }
                    }
                }
            } catch (_: Throwable) {
                // Return honest empty characteristics if service access fails
            }
        }

        // Standard CameraX supported video quality tiers
        listOf(
            Triple(1280, 720, listOf(30)),
            Triple(1920, 1080, listOf(30, 60)),
            Triple(3840, 2160, listOf(30))
        ).forEach { (w, h, fpsList) ->
            videoRes.put(JSObject().apply {
                put("width", w)
                put("height", h)
                put("fps", JSArray(fpsList))
            })
        }

        val info = activeCamera?.cameraInfo
        val zoomRange = info?.zoomState?.value
        val expState = info?.exposureState
        val evStep = expState?.exposureCompensationStep?.toDouble() ?: 0.5
        val minEv = if (expState?.isExposureCompensationSupported == true) {
            expState.exposureCompensationRange.lower * evStep
        } else -2.0
        val maxEv = if (expState?.isExposureCompensationSupported == true) {
            expState.exposureCompensationRange.upper * evStep
        } else 2.0

        return JSObject().apply {
            put("platform", "android")
            put("engine", "android-camerax")
            put("available", hasCameraPermission() || hasRear || hasFront)
            put("devices", devicesArr)
            put("supportsFrontCamera", hasFront)
            put("supportsRearCamera", hasRear)
            put("supportsFlash", info?.hasFlashUnit() ?: anyFlash)
            put("supportsTorch", info?.hasFlashUnit() ?: anyFlash)
            put("supportsScreenFlashBrightness", true)
            put("supportsTapToFocus", true)
            put("supportsExposureCompensation", expState?.isExposureCompensationSupported ?: false)
            put("minExposureEv", minEv)
            put("maxExposureEv", maxEv)
            put("minZoom", zoomRange?.minZoomRatio?.toDouble() ?: 1.0)
            put("maxZoom", zoomRange?.maxZoomRatio?.toDouble() ?: 5.0)
            put("supportsPauseResumeRecording", true)
            put("supportsHeic", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            put("supportsVideoResolutions", videoRes)
            put("supportsPhotoResolutions", photoRes)
            put("hardwareLevel", hardwareLevel)
        }
    }

    fun initializeCamera(
        facing: String,
        preferredCameraId: String?,
        attachPreview: Boolean,
        onComplete: (JSObject) -> Unit
    ) {
        if (!hasCameraPermission()) {
            lastError = "Camera permission not granted"
            val errObj = getStateObject()
            onEvent("cameraError", JSObject().apply {
                put("code", "permission-denied")
                put("message", "Camera permission is required.")
            })
            onComplete(errObj)
            return
        }

        currentFacing = if (facing == "user") "user" else "environment"
        val providerFuture = ProcessCameraProvider.getInstance(activity)
        providerFuture.addListener({
            try {
                val provider = providerFuture.get()
                cameraProvider = provider
                bindCameraUseCases(provider, currentFacing, preferredCameraId, attachPreview)
                onComplete(getStateObject())
            } catch (t: Throwable) {
                lastError = t.message ?: "Failed to initialize CameraX"
                initialized = false
                onEvent("cameraError", JSObject().apply {
                    put("code", "init-failed")
                    put("message", lastError)
                })
                onComplete(getStateObject())
            }
        }, mainExecutor)
    }

    @OptIn(ExperimentalCamera2Interop::class)
    private fun bindCameraUseCases(
        provider: ProcessCameraProvider,
        facing: String,
        preferredCameraId: String?,
        attachPreview: Boolean
    ) {
        provider.unbindAll()

        val selectorBuilder = CameraSelector.Builder()
            .requireLensFacing(
                if (facing == "user") CameraSelector.LENS_FACING_FRONT
                else CameraSelector.LENS_FACING_BACK
            )

        if (!preferredCameraId.isNullOrBlank()) {
            selectorBuilder.addCameraFilter { cameraInfos ->
                val exact = cameraInfos.filter {
                    try {
                        Camera2CameraInfo.from(it).cameraId == preferredCameraId
                    } catch (_: Throwable) {
                        false
                    }
                }
                exact.ifEmpty { cameraInfos }
            }
        }

        val selector = selectorBuilder.build()

        val previewBuilder = Preview.Builder()
        val pv = previewBuilder.build()
        if (attachPreview) {
            ensurePreviewView()?.let { view ->
                pv.setSurfaceProvider(view.surfaceProvider)
                previewVisible = true
                view.visibility = View.VISIBLE
            }
        } else {
            previewVisible = false
            previewView?.visibility = View.GONE
        }
        previewUseCase = pv

        val flashInt = when (currentFlashMode) {
            "on" -> ImageCapture.FLASH_MODE_ON
            "auto" -> ImageCapture.FLASH_MODE_AUTO
            else -> ImageCapture.FLASH_MODE_OFF
        }
        val imgCap = ImageCapture.Builder()
            .setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
            .setFlashMode(flashInt)
            .build()
        imageCapture = imgCap

        val qualitySelector = QualitySelector.fromOrderedList(
            listOf(Quality.FHD, Quality.HD, Quality.SD)
        )
        val recorder = Recorder.Builder()
            .setQualitySelector(qualitySelector)
            .build()
        val vidCap = VideoCapture.withOutput(recorder)
        videoCapture = vidCap

        val cam = provider.bindToLifecycle(activity, selector, pv, imgCap, vidCap)
        activeCamera = cam
        activeCameraId = try {
            Camera2CameraInfo.from(cam.cameraInfo).cameraId
        } catch (_: Throwable) {
            null
        }
        initialized = true
        lastError = null
        currentZoom = 1.0

        cam.cameraInfo.cameraState.observe(activity) { state ->
            val err = state.error
            if (err != null) {
                lastError = "Camera error code ${err.code}"
                onEvent("cameraError", JSObject().apply {
                    put("code", when (err.code) {
                        CameraState.ERROR_CAMERA_DISABLED, CameraState.ERROR_CAMERA_FATAL_ERROR -> "permission-or-hardware"
                        CameraState.ERROR_CAMERA_IN_USE, CameraState.ERROR_MAX_CAMERAS_IN_USE -> "in-use"
                        else -> "disconnected"
                    })
                    put("message", lastError)
                })
            }
        }

        onEvent("cameraReady", getStateObject())
        onEvent("capabilitiesChanged", getCapabilitiesObject())
    }

    private fun ensurePreviewView(): PreviewView? {
        if (previewView != null) return previewView
        val root = activity.findViewById<ViewGroup>(android.R.id.content) ?: return null
        val pv = PreviewView(activity).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            scaleType = PreviewView.ScaleType.FILL_CENTER
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        root.addView(pv, 0)
        previewView = pv
        return pv
    }

    fun setPreviewVisible(visible: Boolean): Boolean {
        var applied = false
        activity.runOnUiThread {
            previewVisible = visible
            val pv = ensurePreviewView()
            if (pv != null) {
                pv.visibility = if (visible) View.VISIBLE else View.GONE
                if (visible) {
                    previewUseCase?.setSurfaceProvider(pv.surfaceProvider)
                }
                applied = true
            }
        }
        return applied || previewView != null
    }

    fun stopCamera() {
        stopRecordingInternal(null)
        restoreScreenFlash()
        activity.runOnUiThread {
            try {
                cameraProvider?.unbindAll()
            } catch (_: Throwable) {
                // Ignore unbind errors during shutdown
            }
            previewView?.visibility = View.GONE
            activeCamera = null
            imageCapture = null
            videoCapture = null
            previewUseCase = null
            initialized = false
            previewVisible = false
        }
    }

    fun switchCamera(requestedFacing: String?, onComplete: (JSObject) -> Unit) {
        val targetFacing = when (requestedFacing) {
            "user", "environment" -> requestedFacing
            else -> if (currentFacing == "environment") "user" else "environment"
        }
        initializeCamera(targetFacing, null, previewVisible) { state ->
            onEvent("cameraChanged", state)
            onComplete(state)
        }
    }

    fun setZoom(ratio: Double): Boolean {
        val cam = activeCamera ?: return false
        val zoomState = cam.cameraInfo.zoomState.value
        val minZ = zoomState?.minZoomRatio?.toDouble() ?: 1.0
        val maxZ = zoomState?.maxZoomRatio?.toDouble() ?: 5.0
        val clamped = max(minZ, min(maxZ, ratio))
        currentZoom = (clamped * 100.0).roundToInt() / 100.0
        cam.cameraControl.setZoomRatio(clamped.toFloat())
        return true
    }

    fun setFocus(nx: Double, ny: Double): Boolean {
        val cam = activeCamera ?: return false
        val pv = previewView ?: return false
        if (pv.width <= 0 || pv.height <= 0) return false
        val x = (max(0.0, min(1.0, nx)) * pv.width).toFloat()
        val y = (max(0.0, min(1.0, ny)) * pv.height).toFloat()
        val point = pv.meteringPointFactory.createPoint(x, y)
        val action = FocusMeteringAction.Builder(point, FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE)
            .setAutoCancelDuration(3, TimeUnit.SECONDS)
            .build()
        cam.cameraControl.startFocusAndMetering(action)
        return true
    }

    fun setExposure(ev: Double): Boolean {
        val cam = activeCamera ?: return false
        val expState = cam.cameraInfo.exposureState
        if (!expState.isExposureCompensationSupported) return false
        val step = expState.exposureCompensationStep.toDouble()
        if (step <= 0.0) return false
        val rawIndex = (ev / step).roundToInt()
        val clampedIndex = max(
            expState.exposureCompensationRange.lower,
            min(expState.exposureCompensationRange.upper, rawIndex)
        )
        cam.cameraControl.setExposureCompensationIndex(clampedIndex)
        currentExposureEv = clampedIndex * step
        return true
    }

    fun setFlash(mode: String): Boolean {
        val safeMode = when (mode) {
            "on", "auto" -> mode
            else -> "off"
        }
        currentFlashMode = safeMode
        val cap = imageCapture ?: return false
        cap.flashMode = when (safeMode) {
            "on" -> ImageCapture.FLASH_MODE_ON
            "auto" -> ImageCapture.FLASH_MODE_AUTO
            else -> ImageCapture.FLASH_MODE_OFF
        }
        if (activeCamera?.cameraInfo?.hasFlashUnit() == true && currentFacing == "environment") {
            activeCamera?.cameraControl?.enableTorch(safeMode == "on")
        }
        return true
    }

    fun prepareScreenFlash(): JSObject {
        var applied = false
        var prev: Float? = null
        activity.runOnUiThread {
            try {
                val attrs = activity.window.attributes
                if (savedScreenBrightness == null) {
                    savedScreenBrightness = attrs.screenBrightness
                }
                prev = savedScreenBrightness
                attrs.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL
                activity.window.attributes = attrs
                screenFlashActive = true
                applied = true
                onEvent("screenFlashStateChanged", JSObject().apply {
                    put("active", true)
                    put("appliedBrightness", true)
                })
            } catch (_: Throwable) {
                applied = false
            }
        }
        return JSObject().apply {
            put("appliedBrightness", applied || screenFlashActive)
            if (prev != null) put("previousBrightness", prev!!.toDouble())
        }
    }

    fun restoreScreenFlash(): Boolean {
        val previous = savedScreenBrightness ?: WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
        activity.runOnUiThread {
            try {
                val attrs = activity.window.attributes
                attrs.screenBrightness = previous
                activity.window.attributes = attrs
            } catch (_: Throwable) {
                // Ignore window restore errors on teardown
            } finally {
                savedScreenBrightness = null
                screenFlashActive = false
                onEvent("screenFlashStateChanged", JSObject().apply {
                    put("active", false)
                })
            }
        }
        return true
    }

    fun capturePhoto(
        saveToLibrary: Boolean,
        onComplete: (JSObject) -> Unit
    ) {
        val cap = imageCapture
        if (cap == null || !initialized) {
            onComplete(JSObject().apply {
                put("ok", false)
                put("mimeType", "image/jpeg")
                put("width", 0)
                put("height", 0)
                put("timestampMs", System.currentTimeMillis())
                put("savedToLibrary", false)
                put("error", "CameraX ImageCapture is not initialized.")
            })
            return
        }

        val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss_SSS", Locale.US).format(System.currentTimeMillis())
        val name = "VibeVerse_$timestamp.jpg"
        val contentValues = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/VibeVerse")
            }
        }

        val outputOptions = ImageCapture.OutputFileOptions.Builder(
            activity.contentResolver,
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            contentValues
        ).build()

        cap.takePicture(
            outputOptions,
            cameraExecutor,
            object : ImageCapture.OnImageSavedCallback {
                override fun onImageSaved(outputFileResults: ImageCapture.OutputFileResults) {
                    val savedUri = outputFileResults.savedUri
                    val res = JSObject().apply {
                        put("ok", true)
                        put("uri", savedUri?.toString() ?: "")
                        put("mimeType", "image/jpeg")
                        put("width", 0)
                        put("height", 0)
                        put("timestampMs", System.currentTimeMillis())
                        put("savedToLibrary", saveToLibrary && savedUri != null)
                    }
                    onEvent("photoCaptured", res)
                    onComplete(res)
                }

                override fun onError(exception: ImageCaptureException) {
                    val res = JSObject().apply {
                        put("ok", false)
                        put("mimeType", "image/jpeg")
                        put("width", 0)
                        put("height", 0)
                        put("timestampMs", System.currentTimeMillis())
                        put("savedToLibrary", false)
                        put("error", exception.message ?: "Photo capture failed")
                    }
                    onEvent("cameraError", JSObject().apply {
                        put("code", "capture-failed")
                        put("message", exception.message ?: "Photo capture failed")
                    })
                    onComplete(res)
                }
            }
        )
    }

    @SuppressLint("MissingPermission")
    fun startRecording(includeAudio: Boolean, onComplete: (JSObject) -> Unit) {
        val vidCap = videoCapture
        if (vidCap == null || !initialized) {
            onComplete(JSObject().apply {
                put("ok", false)
                put("error", "CameraX VideoCapture is not initialized.")
            })
            return
        }
        if (isRecording) {
            onComplete(JSObject().apply {
                put("ok", false)
                put("error", "Recording is already in progress.")
            })
            return
        }

        val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(System.currentTimeMillis())
        val contentValues = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "VibeVerse_$timestamp.mp4")
            put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Video.Media.RELATIVE_PATH, "Movies/VibeVerse")
            }
        }

        val options = MediaStoreOutputOptions.Builder(
            activity.contentResolver,
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        ).setContentValues(contentValues).build()

        var pending = vidCap.output.prepareRecording(activity, options)
        recordingHasAudio = includeAudio && hasMicrophonePermission()
        if (recordingHasAudio) {
            pending = pending.withAudioEnabled()
        }

        activeRecording = pending.start(mainExecutor) { event ->
            when (event) {
                is VideoRecordEvent.Start -> {
                    isRecording = true
                    isRecordingPaused = false
                    recordingStartMs = System.currentTimeMillis()
                    recordingAccumulatedMs = 0L
                    onEvent("recordingStarted", getStateObject())
                }
                is VideoRecordEvent.Pause -> {
                    isRecordingPaused = true
                    recordingAccumulatedMs += max(0L, System.currentTimeMillis() - recordingStartMs)
                    onEvent("recordingPaused", getStateObject())
                }
                is VideoRecordEvent.Resume -> {
                    isRecordingPaused = false
                    recordingStartMs = System.currentTimeMillis()
                    onEvent("recordingResumed", getStateObject())
                }
                is VideoRecordEvent.Finalize -> {
                    val totalMs = recordingAccumulatedMs +
                        if (isRecordingPaused) 0L else max(0L, System.currentTimeMillis() - recordingStartMs)
                    isRecording = false
                    isRecordingPaused = false
                    activeRecording = null
                    val res = if (!event.hasError()) {
                        JSObject().apply {
                            put("ok", true)
                            put("uri", event.outputResults.outputUri.toString())
                            put("mimeType", "video/mp4")
                            put("width", 0)
                            put("height", 0)
                            put("durationMs", totalMs)
                            put("hasAudio", recordingHasAudio)
                            put("timestampMs", System.currentTimeMillis())
                            put("savedToLibrary", true)
                        }
                    } else {
                        JSObject().apply {
                            put("ok", false)
                            put("mimeType", "video/mp4")
                            put("width", 0)
                            put("height", 0)
                            put("durationMs", totalMs)
                            put("hasAudio", recordingHasAudio)
                            put("timestampMs", System.currentTimeMillis())
                            put("savedToLibrary", false)
                            put("error", "Recording error code ${event.error}")
                        }
                    }
                    if (!event.hasError()) {
                        onEvent("recordingStopped", res)
                    } else {
                        onEvent("recordingError", res)
                    }
                    pendingStopCallback?.invoke(res)
                    pendingStopCallback = null
                }
            }
        }

        onComplete(JSObject().apply {
            put("ok", true)
            put("hasAudio", recordingHasAudio)
        })
    }

    fun stopRecording(onComplete: (JSObject) -> Unit) {
        stopRecordingInternal(onComplete)
    }

    private fun stopRecordingInternal(onComplete: ((JSObject) -> Unit)?) {
        val rec = activeRecording
        if (rec == null) {
            onComplete?.invoke(JSObject().apply {
                put("ok", false)
                put("mimeType", "video/mp4")
                put("width", 0)
                put("height", 0)
                put("durationMs", 0)
                put("hasAudio", false)
                put("timestampMs", System.currentTimeMillis())
                put("savedToLibrary", false)
                put("error", "No active recording.")
            })
            return
        }
        pendingStopCallback = onComplete
        rec.stop()
    }

    fun pauseRecording(): JSObject {
        val rec = activeRecording ?: return JSObject().apply {
            put("ok", false)
            put("supported", true)
            put("reason", "No active recording.")
        }
        rec.pause()
        return JSObject().apply {
            put("ok", true)
            put("supported", true)
        }
    }

    fun resumeRecording(): JSObject {
        val rec = activeRecording ?: return JSObject().apply {
            put("ok", false)
            put("supported", true)
            put("reason", "No active recording.")
        }
        rec.resume()
        return JSObject().apply {
            put("ok", true)
            put("supported", true)
        }
    }

    fun onHostPause() {
        restoreScreenFlash()
        if (isRecording) {
            stopRecordingInternal(null)
        }
    }

    fun onHostDestroy() {
        stopCamera()
        cameraExecutor.shutdown()
    }
}
