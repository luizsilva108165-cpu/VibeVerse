import UIKit
import Capacitor

/**
 * Custom Capacitor bridge controller that registers app-local native Swift plugins
 * and applies VibeVerse's dark graphite launch background before the WebView renders.
 */
class VibeVerseBridgeViewController: CAPBridgeViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let graphiteBackground = UIColor(red: 8.0 / 255.0, green: 9.0 / 255.0, blue: 11.0 / 255.0, alpha: 1.0)
        view.backgroundColor = graphiteBackground
        webView?.isOpaque = false
        webView?.backgroundColor = graphiteBackground
        webView?.scrollView.backgroundColor = graphiteBackground
    }

    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(VibeVerseDevicePlugin())
        bridge?.registerPluginInstance(VibeVerseCameraPlugin())
    }
}
