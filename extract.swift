import Foundation
import PDFKit
import Vision
import AppKit
func read(_ image: CGImage) throws -> String {
 let request=VNRecognizeTextRequest()
 request.recognitionLanguages=CommandLine.arguments.contains("english") ? ["en-US"] : ["zh-Hans","en-US"]
 request.usesLanguageCorrection=false
 try VNImageRequestHandler(cgImage:image).perform([request])
 return (request.results ?? []).compactMap{$0.topCandidates(1).first?.string}.joined(separator:"\n")
}
if CommandLine.arguments[1]=="--folder" {
 let app=NSApplication.shared
 app.setActivationPolicy(.accessory)
 let panel=NSOpenPanel()
 panel.canChooseFiles=false
 panel.canChooseDirectories=true
 panel.allowsMultipleSelection=false
 panel.prompt="读取案件文件夹"
 app.activate(ignoringOtherApps:true)
 if panel.runModal() == .OK, let folder = panel.url { print(folder.path) }
 exit(0)
}
let url=URL(fileURLWithPath:CommandLine.arguments[1])
if url.pathExtension=="pdf" {
 guard let doc=PDFDocument(url:url),!doc.isLocked,doc.pageCount<=5000 else {exit(2)}
 for i in 0..<doc.pageCount {
 guard let page=doc.page(at:i) else{continue}
 let s=page.string ?? ""
 print("[Page \(i+1)]")
 if s.count>60 || (doc.pageCount>40 && !s.isEmpty){ print(s) }
 else if let image=page.thumbnail(of:NSSize(width:1800,height:2400),for:.mediaBox).cgImage(forProposedRect:nil,context:nil,hints:nil){print(try read(image))}
 }
} else {
 guard let source=CGImageSourceCreateWithURL(url as CFURL,nil),let image=CGImageSourceCreateThumbnailAtIndex(source,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:2800] as CFDictionary) else {exit(2)}
 print(try read(image))
}
