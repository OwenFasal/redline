// brandkit: the website's brand files that need a font or a renderer, made without a network or a library.
// Build: swiftc -O brandkit.swift -o brandkit
//
//   brandkit wordmark <Inter-Variable.ttf> <text> <size> <weight> <tracking> <x> <baselineY>
//       Prints an SVG path (`d`) for the text in Inter at that weight and optical size 14, each glyph followed by
//       <tracking> units (like SVG letter-spacing), starting at x on the baseline. Used for the lockups and banner,
//       so the wordmark "RedLine" never depends on the viewer's fonts.
//   brandkit icon <size> <out.png> [--rounded]
//       Draws the logo (96-unit tile #0a0a0a, white half-disc gauge, black needle and hub) at size × size pixels.
//       --rounded clips the tile to rx 22/96 like favicon.svg (transparent corners); without it the tile is
//       full bleed, as iOS and Android mask icons themselves.
import Foundation
import CoreText
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(1) }
let args = Array(CommandLine.arguments.dropFirst())
guard let mode = args.first else { fail("usage: brandkit wordmark|icon …") }

func fmt(_ v: CGFloat) -> String {
    let r = (v * 100).rounded() / 100
    var s = String(format: "%.2f", r)
    while s.contains(".") && (s.hasSuffix("0") || s.hasSuffix(".")) { s.removeLast() }
    return s == "-0" ? "0" : s
}

if mode == "wordmark" {
    guard args.count == 8, let size = Double(args[3]), let weight = Double(args[4]), let tracking = Double(args[5]),
          let x0 = Double(args[6]), let y0 = Double(args[7]) else { fail("usage: brandkit wordmark <ttf> <text> <size> <weight> <tracking> <x> <y>") }
    guard let provider = CGDataProvider(url: URL(fileURLWithPath: args[1]) as CFURL), let cgFont = CGFont(provider) else { fail("can't read the font") }
    var font = CTFontCreateWithGraphicsFont(cgFont, CGFloat(size), nil, nil)
    let wght = 0x77676874, opsz = 0x6F70737A
    let variation: [NSNumber: NSNumber] = [NSNumber(value: wght): NSNumber(value: weight), NSNumber(value: opsz): 14]
    let desc = CTFontDescriptorCreateWithAttributes([kCTFontVariationAttribute: variation] as CFDictionary)
    font = CTFontCreateCopyWithAttributes(font, CGFloat(size), nil, desc)
    let attr = NSAttributedString(string: args[2], attributes: [
        NSAttributedString.Key(kCTFontAttributeName as String): font,
        NSAttributedString.Key(kCTKernAttributeName as String): NSNumber(value: tracking)])
    let line = CTLineCreateWithAttributedString(attr)
    var d = ""
    var advance: CGFloat = 0
    for run in CTLineGetGlyphRuns(line) as! [CTRun] {
        let n = CTRunGetGlyphCount(run)
        var glyphs = [CGGlyph](repeating: 0, count: n), pos = [CGPoint](repeating: .zero, count: n)
        CTRunGetGlyphs(run, CFRange(location: 0, length: n), &glyphs)
        CTRunGetPositions(run, CFRange(location: 0, length: n), &pos)
        let runFont = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName] as! CTFont
        for i in 0..<n {
            guard let path = CTFontCreatePathForGlyph(runFont, glyphs[i], nil) else { continue }
            let gx = CGFloat(x0) + pos[i].x, gy = CGFloat(y0)
            path.applyWithBlock { el in
                let p = el.pointee.points
                func pt(_ q: CGPoint) -> String { fmt(gx + q.x) + " " + fmt(gy - q.y) }
                switch el.pointee.type {
                case .moveToPoint: d += "M" + pt(p[0])
                case .addLineToPoint: d += "L" + pt(p[0])
                case .addQuadCurveToPoint: d += "Q" + pt(p[0]) + " " + pt(p[1])
                case .addCurveToPoint: d += "C" + pt(p[0]) + " " + pt(p[1]) + " " + pt(p[2])
                case .closeSubpath: d += "Z"
                @unknown default: break
                }
            }
        }
    }
    advance = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
    let bounds = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
    FileHandle.standardError.write("advance \(fmt(advance)), ink x \(fmt(CGFloat(x0) + bounds.minX))…\(fmt(CGFloat(x0) + bounds.maxX)), y \(fmt(CGFloat(y0) - bounds.maxY))…\(fmt(CGFloat(y0) - bounds.minY))\n".data(using: .utf8)!)
    print(d)
} else if mode == "icon" {
    guard args.count >= 3, let px = Int(args[1]) else { fail("usage: brandkit icon <size> <out.png> [--rounded]") }
    let rounded = args.contains("--rounded")
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!
    guard let ctx = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { fail("no context") }
    let s = CGFloat(px) / 96
    // Flip to the SVG's coordinates (y down), in 96 units.
    ctx.translateBy(x: 0, y: CGFloat(px)); ctx.scaleBy(x: s, y: -s)
    let black = CGColor(srgbRed: 10/255, green: 10/255, blue: 10/255, alpha: 1)
    let white = CGColor(srgbRed: 250/255, green: 250/255, blue: 250/255, alpha: 1)
    ctx.setFillColor(black)
    if rounded { ctx.addPath(CGPath(roundedRect: CGRect(x: 0, y: 0, width: 96, height: 96), cornerWidth: 22, cornerHeight: 22, transform: nil)); ctx.fillPath() }
    else { ctx.fill(CGRect(x: 0, y: 0, width: 96, height: 96)) }
    // Gauge: M14 66 A34 34 0 0 1 82 66 Z (the upper half of a circle around 48,66).
    let gauge = CGMutablePath()
    gauge.move(to: CGPoint(x: 14, y: 66))
    gauge.addArc(center: CGPoint(x: 48, y: 66), radius: 34, startAngle: .pi, endAngle: 0, clockwise: false)
    gauge.closeSubpath()
    ctx.setFillColor(white); ctx.addPath(gauge); ctx.fillPath()
    // Needle and hub.
    ctx.setStrokeColor(black); ctx.setLineWidth(4); ctx.setLineCap(.round)
    ctx.move(to: CGPoint(x: 48, y: 66)); ctx.addLine(to: CGPoint(x: 74, y: 42)); ctx.strokePath()
    ctx.setFillColor(black); ctx.fillEllipse(in: CGRect(x: 43, y: 61, width: 10, height: 10))
    guard let img = ctx.makeImage(),
          let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil) else { fail("can't write") }
    CGImageDestinationAddImage(dest, img, nil)
    guard CGImageDestinationFinalize(dest) else { fail("encode failed") }
    print("\(args[2])  \(px)×\(px)")
} else { fail("unknown mode \(mode)") }
