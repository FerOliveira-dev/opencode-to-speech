import Foundation
import AVFoundation

let queue = DispatchQueue(label: "voice.capture")
let engine = AVAudioEngine()
var samples = Data()
var lastEmission = 0.0
var finished = false

func emit(_ event: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: event) {
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data([10]))
    }
}
func emitAudio(final: Bool) {
    let encoded = wav(rate).base64EncodedString()
    // Keep each protocol line small for the desktop's process-output bridge.
    let size = 4096
    var offset = encoded.startIndex
    emit(["event": "audio-start", "final": final])
    while offset < encoded.endIndex {
        let end = encoded.index(offset, offsetBy: size, limitedBy: encoded.endIndex) ?? encoded.endIndex
        emit(["event": "audio-part", "data": String(encoded[offset..<end])])
        offset = end
    }
    emit(["event": "audio-end", "final": final])
}
func little<T: FixedWidthInteger>(_ value: T) -> Data {
    var value = value.littleEndian
    return withUnsafeBytes(of: &value) { Data($0) }
}
func wav(_ rate: UInt32) -> Data {
    var data = Data("RIFF".utf8)
    data.append(little(UInt32(samples.count + 36)))
    data.append(Data("WAVEfmt ".utf8))
    data.append(little(UInt32(16)))
    data.append(little(UInt16(1)))
    data.append(little(UInt16(1)))
    data.append(little(rate))
    data.append(little(rate * 2))
    data.append(little(UInt16(2)))
    data.append(little(UInt16(16)))
    data.append(Data("data".utf8))
    data.append(little(UInt32(samples.count)))
    data.append(samples)
    return data
}
let format = engine.inputNode.outputFormat(forBus: 0)
let rate = UInt32(format.sampleRate)
func finish() {
    if finished { return }
    finished = true
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    emitAudio(final: true)
    exit(0)
}

// The host attaches Output only after Spawn returns. Wait for its handshake
// before emitting anything, including permission errors.
guard let command = readLine(), command == "start" else { exit(1) }
let permission = DispatchSemaphore(value: 0)
var allowed = false
AVCaptureDevice.requestAccess(for: .audio) { granted in
    allowed = granted
    permission.signal()
}
permission.wait()
guard allowed else {
    emit(["event": "error", "message": "Permissão de microfone negada. Autorize o capturador nas configurações de Privacidade do macOS."])
    exit(1)
}
guard rate > 0 && format.channelCount > 0 else {
    emit(["event": "error", "message": "Microfone indisponível."])
    exit(1)
}
engine.inputNode.installTap(onBus: 0, bufferSize: 4096, format: format) { buffer, _ in
    guard let channels = buffer.floatChannelData else { return }
    var chunk = Data(capacity: Int(buffer.frameLength) * 2)
    for frame in 0..<Int(buffer.frameLength) {
        var value: Float = 0
        for channel in 0..<Int(buffer.format.channelCount) { value += channels[channel][frame] }
        value /= Float(buffer.format.channelCount)
        chunk.append(little(Int16(max(-32767, min(32767, value * 32767)))))
    }
    queue.async {
        if finished { return }
        samples.append(chunk)
        let seconds = Double(samples.count) / Double(rate * 2)
        if seconds - lastEmission >= 0.75 {
            lastEmission = seconds
            emitAudio(final: false)
        }
    }
}
do {
    try engine.start()
    emit(["event": "started"])
} catch {
    emit(["event": "error", "message": error.localizedDescription])
    exit(1)
}
DispatchQueue.global().async {
    while let line = readLine() {
        if line == "stop" { queue.async { finish() }; return }
    }
    queue.async { finish() }
}
dispatchMain()
