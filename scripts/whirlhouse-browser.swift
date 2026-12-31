import AppKit
import WebKit

// A disposable browser for a public landing page. Block scripts, frames,
// beacons, third-party resources, new navigations and persistent site storage.
final class Inspection: NSObject, WKNavigationDelegate {
    let target: URL
    var views: [WKWebView] = []
    var result: [String] = []
    init(_ url: URL) { target = url }
    func start() {
        let host = NSRegularExpression.escapedPattern(for: target.host!)
        let rules: [[String:Any]] = [
          ["trigger":["url-filter":".*"], "action":["type":"block"]],
          ["trigger":["url-filter":"^https://" + host + "/", "resource-type":["document","style-sheet","image","font"]], "action":["type":"ignore-previous-rules"]]
        ]
        let json = String(data: try! JSONSerialization.data(withJSONObject: rules), encoding: .utf8)!
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "Whirlhouse-\(target.host!)", encodedContentRuleList: json) { list, _ in
            guard let list = list else { exit(2) }
            for width in [390, 1280] {
                let config = WKWebViewConfiguration()
                config.websiteDataStore = .nonPersistent()
                config.defaultWebpagePreferences.allowsContentJavaScript = false
                config.userContentController.add(list)
                let page = WKWebView(frame:NSRect(x:0,y:0,width:width,height:844),configuration:config)
                self.views.append(page)
                page.navigationDelegate = self
                page.load(URLRequest(url:self.target, cachePolicy:.reloadIgnoringLocalCacheData, timeoutInterval:20))
            }
        }
    }
    func webView(_ page: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let ok = action.targetFrame?.isMainFrame == true && action.request.httpMethod == "GET" && action.request.url == target
        decisionHandler(ok ? .allow : .cancel)
    }
    func webView(_ page: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard let http = response.response as? HTTPURLResponse, http.statusCode == 200, response.response.mimeType == "text/html" else { exit(3) }
        decisionHandler(.allow)
    }
    func webView(_ page: WKWebView, didFinish navigation: WKNavigation!) {
        let script = """
        (() => {const d = document.documentElement;
          return [d.clientWidth, Math.max(0,d.scrollWidth-d.clientWidth), document.querySelectorAll('h1').length,
          [...document.querySelectorAll('main a[href],main button')].filter(x => x.getBoundingClientRect().width>0).length]})()
        """
        page.evaluateJavaScript(script) { value, error in
            guard error == nil, let a = value as? [Int], a.count == 4, a[0] > 0 else { exit(4) }
            self.result.append("\(a[0])px · \(a[1])px overflow · \(a[2]) main headings · \(a[3]) visible actions")
            if self.result.count == 2 {
                FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject:self.result.sorted()))
                exit(0)
            }
        }
    }
}
guard CommandLine.arguments.count == 2, let target = URL(string:CommandLine.arguments[1]),
      target.scheme == "https", let host = target.host, host.contains("."),
      host.range(of:"^[a-z0-9.-]+$",options:.regularExpression) != nil, target.absoluteString == "https://\(host)/" else { exit(1) }
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let inspection = Inspection(target)
inspection.start()
DispatchQueue.main.asyncAfter(deadline:.now()+35) { exit(5) }
app.run()
