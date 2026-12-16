import UIKit
import Capacitor
import WebKit
import Network

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// Tela principal do app iOS. O Capacitor carrega o site (server.url) dentro
/// de um WKWebView. Quando o aparelho está sem internet, ou o site não responde,
/// esta tela nativa aparece por cima, com o botão "Tentar de novo".
class IUserViewController: CAPBridgeViewController {
    private var offlineView: UIView?
    private var navigationProxy: OfflineNavigationProxy?
    private let pathMonitor = NWPathMonitor()
    /// Endereço que falhou por último: é ele que o botão e a volta da rede tentam de novo.
    private var failedURL: URL?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        installOfflineView()
        installNavigationProxy()
        startWatchingNetwork()
        checkSite()
    }

    deinit {
        pathMonitor.cancel()
    }

    private var siteURL: URL {
        bridge?.config.serverURL ?? URL(string: "https://www.iuser.com.br")!
    }

    private func installOfflineView() {
        let overlay = UIView()
        overlay.backgroundColor = .systemBackground
        overlay.isHidden = true
        overlay.translatesAutoresizingMaskIntoConstraints = false

        let logo = UIImageView(image: UIImage(named: "OfflineLogo"))
        logo.contentMode = .scaleAspectFit
        logo.translatesAutoresizingMaskIntoConstraints = false

        let title = UILabel()
        title.text = "Sem conexão"
        title.font = .systemFont(ofSize: 24, weight: .bold)
        title.textColor = .label
        title.textAlignment = .center

        let message = UILabel()
        message.text = "Não foi possível abrir o iUser. Verifique sua conexão com a internet e tente de novo."
        message.font = .systemFont(ofSize: 16)
        message.textColor = .secondaryLabel
        message.textAlignment = .center
        message.numberOfLines = 0

        var buttonConfig = UIButton.Configuration.filled()
        buttonConfig.title = "Tentar de novo"
        buttonConfig.baseBackgroundColor = UIColor(red: 0.976, green: 0.451, blue: 0.086, alpha: 1) // #f97316
        buttonConfig.baseForegroundColor = .white
        buttonConfig.cornerStyle = .capsule
        buttonConfig.contentInsets = NSDirectionalEdgeInsets(top: 14, leading: 32, bottom: 14, trailing: 32)
        let retry = UIButton(configuration: buttonConfig)
        retry.addTarget(self, action: #selector(retryTapped), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [logo, title, message, retry])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 12
        stack.setCustomSpacing(24, after: logo)
        stack.setCustomSpacing(28, after: message)
        stack.translatesAutoresizingMaskIntoConstraints = false

        overlay.addSubview(stack)
        view.addSubview(overlay)

        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            overlay.topAnchor.constraint(equalTo: view.topAnchor),
            overlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            overlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            overlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            stack.centerYAnchor.constraint(equalTo: overlay.centerYAnchor),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: safe.leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(lessThanOrEqualTo: safe.trailingAnchor, constant: -32),
            stack.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
            logo.widthAnchor.constraint(equalToConstant: 96),
            logo.heightAnchor.constraint(equalToConstant: 96),
        ])
        offlineView = overlay
    }

    /// Troca o delegate de navegação do WKWebView por um que repassa tudo ao
    /// delegate do Capacitor e avisa quando a página falha por conexão.
    private func installNavigationProxy() {
        guard let webView = webView, let original = webView.navigationDelegate else { return }
        let proxy = OfflineNavigationProxy(original: original) { [weak self] url in
            self?.failedURL = url
            self?.checkSite()
        }
        webView.navigationDelegate = proxy
        navigationProxy = proxy
    }

    private func startWatchingNetwork() {
        pathMonitor.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            DispatchQueue.main.async {
                // A rede voltou com a tela sem conexão aberta: confere o site de novo.
                if self?.offlineView?.isHidden == false {
                    self?.checkSite()
                }
            }
        }
        pathMonitor.start(queue: DispatchQueue(label: "br.com.iuser.network"))
    }

    /// Confere se o site responde. Só erro de conexão conta como "sem internet":
    /// qualquer resposta do servidor (mesmo 404 ou 500) mostra que há conexão.
    private func checkSite() {
        var request = URLRequest(url: siteURL)
        request.httpMethod = "HEAD"
        request.timeoutInterval = 15
        URLSession.shared.dataTask(with: request) { [weak self] _, _, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if let error = error, OfflineNavigationProxy.isConnectionError(error) {
                    self.offlineView?.isHidden = false
                } else if self.offlineView?.isHidden == false {
                    // Voltou a conexão: esconde a tela e carrega a página que tinha falhado.
                    self.offlineView?.isHidden = true
                    self.loadFailedURL()
                }
            }
        }.resume()
    }

    private func loadFailedURL() {
        webView?.load(URLRequest(url: failedURL ?? siteURL))
    }

    @objc private func retryTapped() {
        checkSite()
    }
}

/// Repassa ao delegate original (do Capacitor) todas as chamadas de navegação
/// e avisa quando uma página falha por causa da conexão.
final class OfflineNavigationProxy: NSObject, WKNavigationDelegate {
    private let original: WKNavigationDelegate
    private let onConnectionFailure: (URL?) -> Void

    private static let connectionCodes: Set<Int> = [
        NSURLErrorNotConnectedToInternet,
        NSURLErrorNetworkConnectionLost,
        NSURLErrorTimedOut,
        NSURLErrorCannotFindHost,
        NSURLErrorCannotConnectToHost,
        NSURLErrorDNSLookupFailed,
        NSURLErrorDataNotAllowed,
        NSURLErrorInternationalRoamingOff,
    ]

    init(original: WKNavigationDelegate, onConnectionFailure: @escaping (URL?) -> Void) {
        self.original = original
        self.onConnectionFailure = onConnectionFailure
        super.init()
    }

    static func isConnectionError(_ error: Error) -> Bool {
        let nsError = error as NSError
        return nsError.domain == NSURLErrorDomain && connectionCodes.contains(nsError.code)
    }

    override func responds(to aSelector: Selector!) -> Bool {
        super.responds(to: aSelector) || original.responds(to: aSelector)
    }

    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        original.responds(to: aSelector) ? original : super.forwardingTarget(for: aSelector)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        original.webView?(webView, didFailProvisionalNavigation: navigation, withError: error)
        reportIfConnectionError(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        original.webView?(webView, didFail: navigation, withError: error)
        reportIfConnectionError(error)
    }

    private func reportIfConnectionError(_ error: Error) {
        guard OfflineNavigationProxy.isConnectionError(error) else { return }
        let url = (error as NSError).userInfo[NSURLErrorFailingURLErrorKey] as? URL
        onConnectionFailure(url)
    }
}
