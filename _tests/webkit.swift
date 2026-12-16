import AppKit
import WebKit

// stdin/stdout 是私有逐行 JSON 通道；不读取系统浏览器数据，不输出 Cookie。
struct Page: Decodable {
    let url: URL
    let ua: String
    let selector: String

    func allows(_ target: URL?) -> Bool {
        guard let target, let host = url.host else { return false }
        return target.scheme == "https" && target.host == host && (target.port ?? 443) == 443
            && target.user == nil && target.password == nil
    }
}

struct Request: Decodable {
    let url: URL
    let method: String
    let headers: [String: String]
    let body: String?
}

func reply(_ value: [String: Any]) {
    guard let json = try? JSONSerialization.data(withJSONObject: value) else { exit(1) }
    FileHandle.standardOutput.write(json + Data([10]))
}

final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

func serve(_ cookies: [HTTPCookie], for page: Page) {
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.urlCredentialStorage = nil
    config.timeoutIntervalForResource = 25
    // 由临时 CookieStorage 匹配 Domain、Path、Secure 和有效期。
    for cookie in cookies { config.httpCookieStorage?.setCookie(cookie) }
    config.httpCookieAcceptPolicy = .never
    let session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    reply(["ready": true])
    while let line = readLine() {
        guard let message = try? JSONDecoder().decode(Request.self, from: Data(line.utf8)),
              page.allows(message.url), ["GET", "POST"].contains(message.method),
              message.headers["user-agent"] == page.ua else { exit(1) }
        var request = URLRequest(url: message.url)
        request.httpMethod = message.method
        request.httpBody = message.body?.data(using: .utf8)
        request.allHTTPHeaderFields = message.headers.filter { !["cookie", "host", "authorization"].contains($0.key.lowercased()) }
        session.dataTask(with: request) { data, response, error in
            if (error as? URLError)?.code == .timedOut {
                reply(["timeout": true])
                return
            }
            guard error == nil, let response = response as? HTTPURLResponse, let data,
                  data.count <= 5_000_000 else { exit(1) }
            reply(["status": response.statusCode, "data": String(decoding: data, as: UTF8.self),
                   "challenge": response.value(forHTTPHeaderField: "cf-mitigated") == "challenge"])
        }.resume()
    }
    exit(0)
}

final class Browser: NSObject, WKNavigationDelegate {
    let page: Page
    var finished = false

    init(_ page: Page) { self.page = page }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(page.allows(action.request.url) ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigation: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard page.allows(navigation.response.url) else { decisionHandler(.cancel); return }
        if navigation.isForMainFrame, let response = navigation.response as? HTTPURLResponse,
           [429, 522].contains(response.statusCode) {
            decisionHandler(.cancel)
            reply(["status": response.statusCode])
            exit(0)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.callAsyncJavaScript("return document.querySelector(selector) !== null",
                                    arguments: ["selector": page.selector], in: nil, in: .defaultClient) { result in
            guard !self.finished, case .success(let value) = result, value as? Bool == true else { return }
            self.finished = true
            webView.stopLoading()
            webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
                DispatchQueue.global().async { [page = self.page] in serve(cookies, for: page) }
            }
        }
    }
}

guard let line = readLine(),
      let page = try? JSONDecoder().decode(Page.self, from: Data(line.utf8)),
      page.allows(page.url), !page.selector.isEmpty, page.selector.utf16.count <= 512 else { exit(1) }

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .nonPersistent()
configuration.mediaTypesRequiringUserActionForPlayback = .all
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 800, height: 800), configuration: configuration)
let browser = Browser(page)
view.customUserAgent = page.ua
view.navigationDelegate = browser
view.load(URLRequest(url: page.url))
// 没有命中正常页选择器时结束验证；不等待人工输入，父进程退出也不会留驻。
DispatchQueue.main.asyncAfter(deadline: .now() + 30) {
    if !browser.finished { exit(1) }
}
app.run()
