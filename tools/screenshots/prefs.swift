// prefs: reads or restores the window frame that SwiftUI saves into RedLine's shared settings when a test copy
// opens its main window (see the app's CLAUDE.md, "Testing on this Mac"). `defaults` reads an old container copy,
// so this uses UserDefaults(suiteName:) like the app.
// Build: swiftc -O prefs.swift -o prefs
// Usage: prefs read                      prints the keys a test copy may move
//        prefs restore <file>            puts back the values a previous `prefs read > file` printed, if they moved
import Foundation
let suite = UserDefaults(suiteName: "devplaceholder.U6V4HZ4H.RedLine")!
let keys = ["NSWindow Frame main", "NSStatusItem Preferred Position Item-0"]
let args = CommandLine.arguments
if args.count == 3 && args[1] == "restore" {
    guard let text = try? String(contentsOfFile: args[2], encoding: .utf8) else { print("can't read \(args[2])"); exit(1) }
    for line in text.split(separator: "\n") {
        let parts = line.split(separator: "\t", maxSplits: 1).map(String.init)
        guard parts.count == 2, keys.contains(parts[0]) else { continue }
        let now = suite.object(forKey: parts[0]).map { "\($0)" } ?? "<none>"
        if now == parts[1] { continue }
        if parts[1] == "<none>" { suite.removeObject(forKey: parts[0]) }
        else if let d = Double(parts[1]) { suite.set(d, forKey: parts[0]) }
        else { suite.set(parts[1], forKey: parts[0]) }
        print("restored \(parts[0])")
    }
    suite.synchronize()
} else {
    for k in keys { print("\(k)\t\(suite.object(forKey: k).map { "\($0)" } ?? "<none>")") }
}
