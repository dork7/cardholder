import ExpoModulesCore
import PDFKit
import UIKit

// Renders one page of a PDF to a JPEG in the caches folder: the page a PDF card shows as its picture,
// and the pages of the card view and the page picker. The caller deletes the JPEG.
public class CardPdfModule: Module {
  private func drawWatermarks(_ texts: [String], in rect: CGRect) {
    guard !texts.isEmpty, let context = UIGraphicsGetCurrentContext() else { return }
    let gap = min(rect.width, rect.height) * 0.14
    context.saveGState()
    context.translateBy(x: rect.midX, y: rect.midY)
    context.rotate(by: -.pi / 7.2)
    for (index, raw) in texts.enumerated() {
      let text = String(raw.prefix(80)) as NSString
      var size = min(rect.width, rect.height) * 0.075
      var attributes: [NSAttributedString.Key: Any] = [
        .font: UIFont.boldSystemFont(ofSize: size),
        .foregroundColor: UIColor.white.withAlphaComponent(0.72),
        .strokeColor: UIColor(red: 0.08, green: 0.14, blue: 0.12, alpha: 0.68),
        .strokeWidth: -2.0,
      ]
      let measured = text.size(withAttributes: attributes).width
      if measured > rect.width * 0.84 {
        size *= rect.width * 0.84 / measured
        attributes[.font] = UIFont.boldSystemFont(ofSize: size)
      }
      let bounds = text.size(withAttributes: attributes)
      let y = (CGFloat(index) - CGFloat(texts.count - 1) / 2) * gap
      text.draw(at: CGPoint(x: -bounds.width / 2, y: y - bounds.height / 2), withAttributes: attributes)
    }
    context.restoreGState()
  }

  public func definition() -> ModuleDefinition {
    Name("CardPdf")

    // An empty text layer is read by OCR by the caller.
    AsyncFunction("readPageText") { (uri: String, page: Int, maxLength: Int, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        guard let url = URL(string: uri), let document = PDFDocument(url: url),
              !document.isLocked, let pdfPage = document.page(at: page) else {
          promise.resolve(nil)
          return
        }
        promise.resolve(pdfPage.string.map { String($0.prefix(maxLength)) })
      }
    }

    // `page` is zero-based and clamped to the last page.
    AsyncFunction("renderPage") { (uri: String, page: Int, maxEdge: Double, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        guard let url = URL(string: uri), let document = PDFDocument(url: url) else {
          promise.reject("E_PDF", "Could not open the PDF")
          return
        }
        if document.isLocked {
          promise.reject("E_PDF_LOCKED", "The PDF is password protected")
          return
        }
        guard document.pageCount > 0, let pdfPage = document.page(at: max(0, min(page, document.pageCount - 1))) else {
          promise.reject("E_PDF", "The PDF has no pages")
          return
        }

        // thumbnail(of:for:) applies the page's rotation; the box size here is before rotation.
        let box = pdfPage.bounds(for: .mediaBox).size
        let turned = pdfPage.rotation % 180 != 0
        let width = turned ? box.height : box.width
        let height = turned ? box.width : box.height
        let scale = maxEdge / max(width, height)
        let size = CGSize(width: (width * scale).rounded(), height: (height * scale).rounded())

        let thumbnail = pdfPage.thumbnail(of: size, for: .mediaBox)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        // PDF pages are often transparent; JPEG would turn that black, so paint paper white first.
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
          UIColor.white.setFill()
          context.fill(CGRect(origin: .zero, size: size))
          thumbnail.draw(in: CGRect(origin: .zero, size: size))
        }

        guard let data = image.jpegData(compressionQuality: 0.9) else {
          promise.reject("E_PDF", "Could not encode the page")
          return
        }
        let out = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
          .appendingPathComponent("pdf-\(UUID().uuidString).jpg")
        do {
          try data.write(to: out)
        } catch {
          promise.reject("E_PDF", error.localizedDescription)
          return
        }
        promise.resolve([
          "uri": out.absoluteString,
          "pageCount": document.pageCount,
          "width": Int(size.width),
          "height": Int(size.height),
        ])
      }
    }

    // JPEGs → one PDF, a page per image, in the caches folder: a card's front and back shared as a
    // single file. The caller deletes it.
    AsyncFunction("imagesToPdf") { (uris: [String], promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        let document = PDFDocument()
        for (index, uri) in uris.enumerated() {
          guard let url = URL(string: uri), let image = UIImage(contentsOfFile: url.path), let page = PDFPage(image: image) else {
            promise.reject("E_PDF", "Could not read an image")
            return
          }
          document.insert(page, at: index)
        }
        let out = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
          .appendingPathComponent("pdf-\(UUID().uuidString).pdf")
        guard document.write(to: out) else {
          promise.reject("E_PDF", "Could not write the PDF")
          return
        }
        promise.resolve(out.absoluteString)
      }
    }

    AsyncFunction("watermarkImage") { (uri: String, texts: [String], promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        guard let url = URL(string: uri), let image = UIImage(contentsOfFile: url.path) else {
          promise.reject("E_PDF", "Could not read an image")
          return
        }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let renderer = UIGraphicsImageRenderer(size: image.size, format: format)
        let marked = renderer.image { _ in
          image.draw(in: CGRect(origin: .zero, size: image.size))
          self.drawWatermarks(texts, in: CGRect(origin: .zero, size: image.size))
        }
        guard let data = marked.jpegData(compressionQuality: 0.92) else {
          promise.reject("E_PDF", "Could not encode a marked image")
          return
        }
        let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("share", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let out = dir.appendingPathComponent("share-watermark-\(UUID().uuidString).jpg")
        do {
          try data.write(to: out)
          promise.resolve(out.absoluteString)
        } catch {
          promise.reject("E_PDF", error.localizedDescription)
        }
      }
    }

    // JPEGs → one JPEG, top to bottom at the width of the widest, shrunk so neither side passes `maxEdge`.
    AsyncFunction("stackImages") { (uris: [String], maxEdge: Double, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        let images = uris.compactMap { URL(string: $0).flatMap { UIImage(contentsOfFile: $0.path) } }
        guard !images.isEmpty, images.count == uris.count, images.allSatisfy({ $0.size.width > 0 && $0.size.height > 0 }) else {
          promise.reject("E_PDF", "Could not read an image")
          return
        }
        let widest = images.map { $0.size.width }.max() ?? 1
        let fullHeights = images.map { $0.size.height * widest / $0.size.width }
        let scale = min(1, CGFloat(maxEdge) / max(widest, fullHeights.reduce(0, +)))
        let width = max(1, (widest * scale).rounded(.down))
        let heights = fullHeights.map { max(1, ($0 * scale).rounded(.down)) }
        let size = CGSize(width: width, height: heights.reduce(0, +))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let stacked = UIGraphicsImageRenderer(size: size, format: format).image { context in
          UIColor.white.setFill()
          context.fill(CGRect(origin: .zero, size: size))
          var top: CGFloat = 0
          for (image, height) in zip(images, heights) {
            image.draw(in: CGRect(x: 0, y: top, width: width, height: height))
            top += height
          }
        }
        guard let data = stacked.jpegData(compressionQuality: 0.92) else {
          promise.reject("E_PDF", "Could not encode the merged image")
          return
        }
        // The app empties this folder at launch, in case it was closed before the picture was saved.
        let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("shared", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let out = dir.appendingPathComponent("merged-\(UUID().uuidString).jpg")
        do {
          try data.write(to: out)
          promise.resolve(out.absoluteString)
        } catch {
          promise.reject("E_PDF", error.localizedDescription)
        }
      }
    }

    AsyncFunction("watermarkPdf") { (uri: String, texts: [String], promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        guard let url = URL(string: uri), let source = PDFDocument(url: url), !source.isLocked, source.pageCount > 0 else {
          promise.reject("E_PDF", "Could not read the PDF")
          return
        }
        let bounds = CGRect(x: 0, y: 0, width: 1, height: 1)
        let renderer = UIGraphicsPDFRenderer(bounds: bounds)
        let data = renderer.pdfData { context in
          for index in 0..<source.pageCount {
            guard let page = source.page(at: index) else { continue }
            let box = page.bounds(for: .mediaBox).size
            let turned = page.rotation % 180 != 0
            let width = turned ? box.height : box.width
            let height = turned ? box.width : box.height
            let scale = 1600 / max(width, height)
            let size = CGSize(width: max(1, (width * scale).rounded()), height: max(1, (height * scale).rounded()))
            let pageBounds = CGRect(origin: .zero, size: size)
            context.beginPage(withBounds: pageBounds, pageInfo: [:])
            UIColor.white.setFill()
            context.cgContext.fill(pageBounds)
            page.thumbnail(of: size, for: .mediaBox).draw(in: pageBounds)
            self.drawWatermarks(texts, in: pageBounds)
          }
        }
        let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("share", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let out = dir.appendingPathComponent("share-watermark-\(UUID().uuidString).pdf")
        do {
          try data.write(to: out)
          promise.resolve(out.absoluteString)
        } catch {
          promise.reject("E_PDF", error.localizedDescription)
        }
      }
    }

    // Several cache files in one share sheet, in the order given (Export as image sends each PDF page).
    // Resolves once the sheet closes; the caller deletes the files afterwards.
    AsyncFunction("shareFiles") { (uris: [String], _: String, promise: Promise) in
      let urls = uris.compactMap { URL(string: $0) }
      guard !urls.isEmpty, urls.count == uris.count else {
        promise.reject("E_PDF", "Nothing to share")
        return
      }
      guard var top = self.appContext?.utilities?.currentViewController() else {
        promise.reject("E_PDF", "Could not open the share sheet")
        return
      }
      while let presented = top.presentedViewController { top = presented }
      let sheet = UIActivityViewController(activityItems: urls, applicationActivities: nil)
      sheet.completionWithItemsHandler = { _, _, _, _ in promise.resolve(nil) }
      if let popover = sheet.popoverPresentationController {
        popover.sourceView = top.view
        popover.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.midY, width: 0, height: 0)
        popover.permittedArrowDirections = []
      }
      top.present(sheet, animated: true)
    }.runOnQueue(.main)
  }
}
