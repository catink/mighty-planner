import Foundation
import CoreImage

// Verify the rendered QR in local integration tests without logging invitation URLs.
guard let image = CIImage(data: FileHandle.standardInput.readDataToEndOfFile()),
      let reader = CIDetector(ofType: CIDetectorTypeQRCode, context: nil,
                              options: [CIDetectorAccuracy: CIDetectorAccuracyHigh]) else { exit(1) }
let links = reader.features(in: image).compactMap { ($0 as? CIQRCodeFeature)?.messageString }
guard links.count == 1, links[0].hasPrefix("https://127.0.0.1:") else { exit(2) }
print(links[0])
