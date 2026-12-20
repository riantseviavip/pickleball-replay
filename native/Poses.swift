// One local JPEG per line. Return normalized image coordinates, top-left origin.
import Foundation
import ImageIO
import Vision

let joints: [VNHumanBodyPoseObservation.JointName] = [
    .nose, .leftShoulder, .rightShoulder, .leftHip, .rightHip, .leftAnkle, .rightAnkle
]
func detect(_ line: String) throws -> String {
    guard let data = Data(base64Encoded: line),
          let source = CGImageSourceCreateWithData(data as CFData, nil),
          let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let w = props[kCGImagePropertyPixelWidth] as? Int,
          let h = props[kCGImagePropertyPixelHeight] as? Int,
          w > 0, h > 0, w <= 2048, h <= 2048,
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return "null" }
    let request = VNDetectHumanBodyPoseRequest()
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    let poses: [[[Double]]] = try (request.results ?? []).map { body in
        let points = try body.recognizedPoints(.all)
        return joints.map { joint in
            guard let point = points[joint] else { return [0, 0, 0] }
            return [point.location.x, 1 - point.location.y, Double(point.confidence)]
        }
    }
    return String(decoding: try JSONEncoder().encode(poses), as: UTF8.self)
}
while let line = readLine() {
    autoreleasepool {
        let result = (try? detect(line)) ?? "null"
        FileHandle.standardOutput.write(Data((result + "\n").utf8))
    }
}
