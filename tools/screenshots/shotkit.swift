// shotkit: crop, flatten, convert to sRGB, scale and encode a screenshot for the website.
// Build: swiftc -O shotkit.swift -o shotkit
// Usage: shotkit <in.png> <out.jpg|out.png> [--crop x,y,w,h] [--width W] [--quality 0.82] [--bg 0a0a0a] [--keep-alpha]
//        shotkit --probe <in.png> x,y [x,y ...]   (prints the sRGB colour of pixels, for checking backgrounds)
// Crops are in the source image's pixels. Output is always sRGB and carries no metadata but the colour profile.
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(1) }

func load(_ path: String) -> CGImage {
    guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
          let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { fail("can't read \(path)") }
    return img
}

let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
var args = Array(CommandLine.arguments.dropFirst())

if args.first == "--probe" {
    guard args.count >= 3 else { fail("usage: shotkit --probe <in.png> x,y ...") }
    let img = load(args[1])
    // Redraw into sRGB, then read pixels.
    let w = img.width, h = img.height
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: srgb,
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { fail("no context") }
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    let data = ctx.data!.assumingMemoryBound(to: UInt8.self)
    for p in args.dropFirst(2) {
        let c = p.split(separator: ",").compactMap { Int($0) }
        guard c.count == 2 else { continue }
        let (x, y) = (c[0], c[1])          // y from the top
        let o = (y * w + x) * 4             // CGContext memory is top row first
        print(String(format: "%d,%d  #%02x%02x%02x  alpha %d", x, y, data[o], data[o+1], data[o+2], data[o+3]))
    }
    exit(0)
}

guard args.count >= 2 else { fail("usage: shotkit <in.png> <out.jpg|png> [--crop x,y,w,h] [--width W] [--quality q] [--bg rrggbb] [--keep-alpha]") }
let input = args.removeFirst(), output = args.removeFirst()
var crop: CGRect? = nil, width: Int? = nil, quality = 0.82, bg = (CGFloat(10), CGFloat(10), CGFloat(10)), keepAlpha = false
while !args.isEmpty {
    let a = args.removeFirst()
    switch a {
    case "--crop":
        let v = args.removeFirst().split(separator: ",").compactMap { Double($0) }
        guard v.count == 4 else { fail("--crop x,y,w,h") }
        crop = CGRect(x: v[0], y: v[1], width: v[2], height: v[3])
    case "--width": width = Int(args.removeFirst())
    case "--quality": quality = Double(args.removeFirst()) ?? 0.82
    case "--bg":
        let hex = args.removeFirst(); let n = UInt32(hex, radix: 16) ?? 0x0a0a0a
        bg = (CGFloat((n >> 16) & 255), CGFloat((n >> 8) & 255), CGFloat(n & 255))
    case "--keep-alpha": keepAlpha = true
    default: fail("unknown option \(a)")
    }
}
var img = load(input)
if let r = crop {
    guard let c = img.cropping(to: r.integral) else { fail("crop outside the image") }
    img = c
}
let outW = width ?? img.width
let outH = Int((Double(img.height) * Double(outW) / Double(img.width)).rounded())
guard let ctx = CGContext(data: nil, width: outW, height: outH, bitsPerComponent: 8, bytesPerRow: 0, space: srgb,
                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { fail("no context") }
ctx.interpolationQuality = .high
if !keepAlpha {
    ctx.setFillColor(CGColor(srgbRed: bg.0 / 255, green: bg.1 / 255, blue: bg.2 / 255, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: outW, height: outH))
}
ctx.draw(img, in: CGRect(x: 0, y: 0, width: outW, height: outH))
guard let out = ctx.makeImage() else { fail("no image") }
let isJPEG = output.lowercased().hasSuffix(".jpg") || output.lowercased().hasSuffix(".jpeg")
let type = (isJPEG ? UTType.jpeg : UTType.png).identifier as CFString
guard let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: output) as CFURL, type, 1, nil) else { fail("can't write \(output)") }
var props: [CFString: Any] = [:]
if isJPEG { props[kCGImageDestinationLossyCompressionQuality] = quality }
CGImageDestinationAddImage(dest, out, props as CFDictionary)
guard CGImageDestinationFinalize(dest) else { fail("encode failed") }
let size = (try? FileManager.default.attributesOfItem(atPath: output)[.size] as? Int) ?? 0
print("\(output)  \(outW)×\(outH)  \(size / 1024) KB")
