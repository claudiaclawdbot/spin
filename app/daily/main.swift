import Cocoa
import WebKit

// Private pipe to scripts/org daily. Only the bundled top document has a bridge.
final class Daily: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    let preview = Bundle.main.bundleIdentifier == "app.whirlhouse.mac"
    var displayName:String { preview ? "Whirlhouse" : "SPIN Daily" }
    let root = Bundle.main.resourceURL!
    var page: URL { root.appendingPathComponent("ui/index.html") }
    var window: NSWindow!
    var web: WKWebView!
    let worker = Process()
    let input = Pipe(), output = Pipe(), errors = Pipe()
    let writer = DispatchQueue(label:"dev.spin.daily.input")
    var quitting = false
    var smoke = CommandLine.arguments.contains("--smoke")
    var pending: [Data] = []
    var loaded = false
    var projects: [String:String] = [:]
    let services = ["ChatGPT":"https://chatgpt.com/", "Claude":"https://claude.ai/", "Grok":"https://grok.com/",
                    "usage-codex":"https://chatgpt.com/settings/usage","usage-claude":"https://claude.ai/settings/usage",
                    "install-codex":"https://developers.openai.com/codex/cli/",
                    "install-claude":"https://code.claude.com/docs/en/quickstart",
                    "usage-grok":"https://grok.com/dashboard/usage","install-grok":"https://docs.grok.com/build/agents-window/cloud-agent/self-hosted/worker-reference",
                    "install-omp":"https://github.com/can1357/oh-my-pi",
                    "install-cursor":"https://cursor.com/download"]
    let setupKeys = ["codex","claude","omp","grok"]

    func applicationDidBecomeActive(_ notification: Notification) {
        if loaded { web.evaluateJavaScript("window.dispatchEvent(new Event('spin-active'))",completionHandler:nil) }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let app = NSMenu()
        app.addItem(withTitle:"Quit \(displayName)",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        menu.addItem(withTitle:"",action:nil,keyEquivalent:"").submenu = app
        let edit = NSMenu(title:"Edit")
        for (label,key,sel) in [("Undo","z","undo:"),("Redo","Z","redo:"),("Cut","x","cut:"),("Copy","c","copy:"),("Paste","v","paste:"),("Select All","a","selectAll:")] {
            edit.addItem(withTitle:label,action:Selector(sel),keyEquivalent:key)
        }
        menu.addItem(withTitle:"",action:nil,keyEquivalent:"").submenu = edit
        NSApp.mainMenu = menu
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name:"spin")
        web = WKWebView(frame:.zero,configuration:config)
        web.navigationDelegate = self
        web.underPageBackgroundColor = NSColor(calibratedRed:0.065,green:0.07,blue:0.1,alpha:1)
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width:1280,height:840)
        window = NSWindow(contentRect:NSRect(x:0,y:0,width:min(screen.width-40,1280),height:min(screen.height-55,835)),
            styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width:800,height:540)
        window.title = displayName
        window.appearance = NSAppearance(named:.darkAqua)
        window.titlebarSeparatorStyle = .none
        window.contentView = web
        window.center()
        window.setFrameAutosaveName(displayName)
        if !smoke { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps:true) }
        do { try start() } catch { return fail(error.localizedDescription) }
        web.loadFileURL(page,allowingReadAccessTo:page.deletingLastPathComponent())
        if smoke { DispatchQueue.main.asyncAfter(deadline:.now()+25) { exit(2) } }
    }

    func fail(_ reason:String) {
        if quitting { return }
        if smoke { fputs(reason+"\n",stderr); exit(1) }
        let alert = NSAlert()
        alert.messageText = "\(displayName) could not continue"
        alert.informativeText = reason
        alert.runModal()
        NSApp.terminate(nil)
    }
    func start() throws {
        let node = [root.path+"/bin/node","/usr/local/bin/node","/opt/homebrew/bin/node"].first {
            FileManager.default.isExecutableFile(atPath:$0)
        }
        guard let node else { return fail("Install Node.js 22 or newer, then reopen \(displayName).") }
        worker.executableURL = URL(fileURLWithPath:node)
        worker.arguments = [root.path+"/scripts/org","daily"]
        worker.currentDirectoryURL = root
        var env = ProcessInfo.processInfo.environment
        for key in ["NODE_OPTIONS","NODE_PATH","SPIN_ROOT","OMP_ROOT"] { env.removeValue(forKey:key) }
        env["SPIN_PREVIEW"] = preview ? "1" : "0"
        worker.environment = env
        worker.standardInput = input
        worker.standardOutput = output
        worker.standardError = errors
        worker.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { self?.fail("The local coordinator stopped. Daily and Whirlhouse share one queue. Close the other app and make sure the profile is accessible.") }
        }
        try worker.run()
        DispatchQueue.global().async { [self] in
            var buffer = Data()
            while true {
                let data = output.fileHandleForReading.availableData
                if data.isEmpty { break }
                buffer.append(data)
                while let at = buffer.firstIndex(of:10) {
                    let line = Data(buffer[..<at])
                    buffer.removeSubrange(...at)
                    DispatchQueue.main.async { self.deliver(line) }
                }
            }
        }
        DispatchQueue.global().async { [self] in
            while true {
                let data = errors.fileHandleForReading.availableData
                if data.isEmpty { break }
                if smoke { FileHandle.standardError.write(data) }
            }
        }
    }

    func deliver(_ data:Data) {
        if !loaded { pending.append(data); return }
        if let response = try? JSONSerialization.jsonObject(with:data) as? [String:Any],
           let board = (response["result"] ?? response["state"]) as? [String:Any],
           board["cards"] is [[String:Any]],
           let rows = board["projects"] as? [[String:Any]] {
            projects.removeAll()
            for row in rows {
                if let id = row["id"] as? String, let dir = row["dir"] as? String { projects[id] = dir }
            }
        }
        web.evaluateJavaScript("window.receive('"+data.base64EncodedString()+"')",completionHandler:nil)
    }
    func send(_ msg:[String:Any]) {
        guard var data = try? JSONSerialization.data(withJSONObject:msg) else { return }
        data.append(10)
        writer.async { [self,data] in
            do { try input.fileHandleForWriting.write(contentsOf:data) }
            catch { DispatchQueue.main.async { self.fail("Cannot write to coordinator.") } }
        }
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.standardizedFileURL == page.standardizedFileURL,
              let msg = message.body as? [String:Any], let op = msg["op"] as? String, let seq = msg["seq"] as? Int else { return }
        func reply(_ result:Any = true, error:String? = nil) {
            var out:[String:Any] = ["seq":seq,"result":result]
            if let error { out["error"] = error }
            if let data = try? JSONSerialization.data(withJSONObject:out) { deliver(data) }
        }
        switch op {
        case "workspace","workspaceInfo","desktopCheck","cancelDesktop","runOne","stopOnce",
             "setMode","build","buildDiff","ceoRun","ceoAuto","stopBuild","resumeBuild","inspectSite":
            guard preview && !smoke else { return reply(false,error:"Unavailable in this build.") }
            send(msg)
        case "smoke":
            if smoke {
                for key in setupKeys {
                    let path = root.appendingPathComponent("connect/"+key+".command").path
                    if !FileManager.default.isExecutableFile(atPath:path) { return fail("Missing setup launcher") }
                }
                quitting = true
                input.fileHandleForWriting.closeFile()
                worker.waitUntilExit()
                print("Daily UI + org bridge OK")
                exit(worker.terminationStatus)
            }
            reply()
        case "folder": reply(false,error:"Choose a folder through the native picker.")
        case "chooseChange":
            guard !smoke, let key=msg["project"] as? String, let path=projects[key] else {
                return reply(false,error:"Select a connected project.")
            }
            let folder=URL(fileURLWithPath:path,isDirectory:true)
            let panel=NSOpenPanel()
            panel.directoryURL=folder
            panel.canChooseDirectories=false
            panel.canChooseFiles=true
            panel.allowsMultipleSelection=false
            panel.resolvesAliases=false
            panel.prompt="Choose file"
            panel.message="Choose a clean, tracked source or documentation file in this project, up to 12 KiB. You will preview the content before sending it."
            panel.beginSheetModal(for:window) { response in
                guard response == .OK, let url=panel.url else {return reply(false)}
                guard url.path.hasPrefix(path+"/"),url.resolvingSymlinksInPath().path==url.path else {
                    return reply(false,error:"Choose a file inside this project without symbolic links.")
                }
                reply(String(url.path.dropFirst(path.count+1)))
            }
        case "choose","import","reconnect":
            let picker = NSOpenPanel()
            picker.canChooseDirectories = op != "import"
            picker.canChooseFiles = op == "import"
            picker.allowsMultipleSelection = false
            let original = (msg["project"] as? String).flatMap { projects[$0] }
            if op == "reconnect" {
                guard let dir=original else { return reply(false,error:"Select a connected project.") }
                picker.directoryURL=URL(fileURLWithPath:dir,isDirectory:true)
                picker.message="Select the original project folder to read local Git history."
                picker.prompt="Reconnect"
            }
            if op == "import" { picker.allowedContentTypes = [.plainText,.text] }
            picker.beginSheetModal(for:window) { [self] result in
                guard result == .OK, let url=picker.url else { return reply(false) }
                if op == "reconnect" {
                    guard url.resolvingSymlinksInPath().path == original else {
                        return reply(false,error:"Choose the same folder. Use + to add a different project.")
                    }
                    return reply(true)
                }
                if op == "choose" { send(["op":"folder","seq":seq,"dir":url.path]); return }
                guard let vals = try? url.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey]),
                      vals.isRegularFile == true, (vals.fileSize ?? Int.max) <= 96000,
                      let content=try? String(contentsOf:url,encoding:.utf8), content.utf16.count<=24000 else {
                    return reply(false,error:"Choose a UTF-8 text file up to 24,000 characters.")
                }
                reply(content)
            }
        case "export":
            guard !smoke, let text=msg["text"] as? String, !text.isEmpty, text.utf8.count <= 1048576
            else { return reply(false,error:"Cannot export this report.") }
            let panel=NSSavePanel()
            panel.nameFieldStringValue="\(displayName) report.md"
            panel.canCreateDirectories=true
            panel.beginSheetModal(for:window) { response in
                guard response == .OK, let url=panel.url else { return reply(false) }
                guard url.isFileURL, url.pathExtension.lowercased()=="md" else {
                    return reply(false,error:"Choose a Markdown file ending in .md.")
                }
                do {
                    try text.write(to:url,atomically:true,encoding:.utf8)
                    reply()
                } catch { reply(false,error:"Could not save the Markdown file. Try another folder.") }
            }
        case "copy":
            guard let text=msg["text"] as? String else { return reply(false) }
            NSPasteboard.general.clearContents()
            reply(NSPasteboard.general.setString(text,forType:.string))
        case "connect":
            guard !smoke, let key=msg["key"] as? String, setupKeys.contains(key) else {
                return reply(false,error:"Unknown setup request.")
            }
            let launcher=root.appendingPathComponent("connect/"+key+".command")
            let terminal=URL(fileURLWithPath:"/System/Applications/Utilities/Terminal.app")
            NSWorkspace.shared.open([launcher],withApplicationAt:terminal,configuration:.init()) { _,error in
                reply(error == nil,error:error?.localizedDescription)
            }
        case "growth":
            // The web view never chooses a path, destination or program.
            let fm = FileManager.default
            let desk = fm.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/SPIN Daily/Growth/index.html").standardizedFileURL
            guard !smoke, desk.resolvingSymlinksInPath().path == desk.path,
                  let info = try? fm.attributesOfItem(atPath:desk.path),
                  info[.type] as? FileAttributeType == .typeRegular,
                  (info[.ownerAccountID] as? NSNumber)?.uint32Value == getuid(),
                  let mode = info[.posixPermissions] as? NSNumber, mode.intValue & 0o077 == 0
            else { return reply(false,error:"Private growth desk unavailable. Refresh the local campaign queue.") }
            if NSWorkspace.shared.open(desk) { reply() }
            else { reply(false,error:"Could not open the growth desk.") }
        case "service":
            guard !smoke, let key=msg["key"] as? String, let address=services[key], let url=URL(string:address)
            else { return reply(false,error:"Unknown destination.") }
            if NSWorkspace.shared.open(url) { reply() }
            else { reply(false,error:"Unable to open the default browser.") }
        case "spin" where preview: reply(false,error:"Choose a project in Workspaces.")
        case "editor","spin","reveal":
            guard !smoke else { return reply(false) }
            let url = URL(fileURLWithPath:op == "spin" ? "/Applications/SPIN.app" : "/Applications/Cursor.app")
            let done: (NSRunningApplication?,Error?)->Void = { _,error in reply(error == nil,error:error?.localizedDescription) }
            if op == "spin" || (op == "editor" && msg["project"] == nil) { NSWorkspace.shared.openApplication(at:url,configuration:.init(),completionHandler:done) }
            else if let id=msg["project"] as? String, let dir=projects[id] {
                let folder=URL(fileURLWithPath:dir,isDirectory:true)
                guard folder.resolvingSymlinksInPath().path==dir,
                      (try? folder.resourceValues(forKeys:[.isDirectoryKey]))?.isDirectory == true else {
                    return reply(false,error:"Reconnect the original project folder before opening it.")
                }
                if op == "reveal" {
                    NSWorkspace.shared.activateFileViewerSelecting([folder])
                    reply()
                } else {
                    NSWorkspace.shared.open([folder],withApplicationAt:url,configuration:.init(),completionHandler:done)
                }
            } else { reply(false,error:"Select a connected folder first.") }
        default: send(msg)
        }
    }
    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction, decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url?.standardizedFileURL == page.standardizedFileURL ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        loaded=true
        pending.forEach(deliver)
        pending.removeAll()
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {
        loaded=false
        web.reload()
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool { !CommandLine.arguments.contains("--continuous") }
    func applicationShouldHandleReopen(_ sender:NSApplication, hasVisibleWindows flag:Bool)->Bool {
        if !flag { window.makeKeyAndOrderFront(nil) }
        return true
    }
    func applicationWillTerminate(_ notification:Notification) {
        quitting=true
        input.fileHandleForWriting.closeFile()
    }
}
let app = NSApplication.shared
let delegate = Daily()
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
