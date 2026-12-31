"""Incremental PCM16 output for the native desktop, without a media URL player."""
import ctypes as C
import json
import socket
import sys
import threading
import urllib.request


class Format(C.Structure):
    _fields_ = [("rate", C.c_double), ("format", C.c_uint32), ("flags", C.c_uint32),
                ("packetBytes", C.c_uint32), ("packetFrames", C.c_uint32),
                ("frameBytes", C.c_uint32), ("channels", C.c_uint32),
                ("bits", C.c_uint32), ("reserved", C.c_uint32)]


class Buffer(C.Structure):
    _fields_ = [("capacity", C.c_uint32), ("data", C.c_void_p),
                ("size", C.c_uint32), ("user", C.c_void_p),
                ("packetCapacity", C.c_uint32), ("packets", C.c_void_p),
                ("packetCount", C.c_uint32)]


def emit(event, **values):
    print(json.dumps({"event": event, **values}), flush=True)


def main():
    if sys.platform != "darwin":
        raise RuntimeError("O player PCM incremental requer macOS.")
    url, volume = sys.argv[1], float(sys.argv[2])
    # The URL is supplied by the authenticated local plugin, never a shell.
    if not url.startswith("http://127.0.0.1:"):
        raise RuntimeError("URL de áudio local inválida.")
    audio = C.CDLL("/System/Library/Frameworks/AudioToolbox.framework/AudioToolbox")
    pointer = C.POINTER(Buffer)
    callback_type = C.CFUNCTYPE(None, C.c_void_p, C.c_void_p, pointer)
    audio.AudioQueueNewOutput.argtypes = [C.POINTER(Format), callback_type, C.c_void_p,
                                         C.c_void_p, C.c_void_p, C.c_uint32, C.POINTER(C.c_void_p)]
    audio.AudioQueueAllocateBuffer.argtypes = [C.c_void_p, C.c_uint32, C.POINTER(pointer)]
    audio.AudioQueueEnqueueBuffer.argtypes = [C.c_void_p, pointer, C.c_uint32, C.c_void_p]
    audio.AudioQueueStart.argtypes = [C.c_void_p, C.c_void_p]
    audio.AudioQueuePause.argtypes = [C.c_void_p]
    audio.AudioQueueStop.argtypes = [C.c_void_p, C.c_bool]
    audio.AudioQueueDispose.argtypes = [C.c_void_p, C.c_bool]
    audio.AudioQueueSetParameter.argtypes = [C.c_void_p, C.c_uint32, C.c_float]
    audio.AudioQueueGetProperty.argtypes = [C.c_void_p, C.c_uint32, C.c_void_p, C.POINTER(C.c_uint32)]

    def check(code):
        if code:
            raise RuntimeError(f"Falha na saída PCM: AudioQueue OSStatus {code}.")

    condition = threading.Condition()
    free = []
    stopped = threading.Event()
    paused = False
    started = False
    disposing = False
    queue = C.c_void_p()

    @callback_type
    def returned(_user, _queue, buf):
        with condition:
            free.append(buf)
            condition.notify_all()

    fmt = Format(24000, int.from_bytes(b"lpcm", "big"), 12, 2, 1, 2, 1, 16, 0)
    check(audio.AudioQueueNewOutput(C.byref(fmt), returned, None, None, None, 0, C.byref(queue)))
    connection = None
    try:
        check(audio.AudioQueueSetParameter(queue, 1, max(0, min(1, volume))))
        for _ in range(8):
            buf = pointer()
            check(audio.AudioQueueAllocateBuffer(queue, 4800, C.byref(buf)))
            free.append(buf)

        def controls():
            nonlocal paused
            try:
                for line in sys.stdin:
                    command = json.loads(line).get("command")
                    with condition:
                        if stopped.is_set() or disposing:
                            return
                        if command == "pause":
                            paused = True
                            check(audio.AudioQueuePause(queue))
                            emit("paused")
                        elif command == "resume":
                            paused = False
                            if started:
                                check(audio.AudioQueueStart(queue, None))
                            emit("resumed")
                        elif command == "stop":
                            break
                        condition.notify_all()
            except Exception as error:
                emit("error", message=str(error))
            finally:
                stopped.set()
                with condition:
                    condition.notify_all()
                if connection is not None:
                    try:
                        connection.fp.raw._sock.shutdown(socket.SHUT_RDWR)
                    except (AttributeError, OSError):
                        pass
                    connection.close()

        threading.Thread(target=controls, daemon=True).start()
        connection = urllib.request.urlopen(url, timeout=20)
        if connection.headers.get("Content-Type") != "application/x-libra-pcm":
            raise RuntimeError("Formato inesperado no streaming PCM.")

        def read_exact(size):
            parts = bytearray()
            while len(parts) < size and not stopped.is_set():
                part = connection.read(size - len(parts))
                if stopped.is_set():
                    raise InterruptedError()
                if not part:
                    raise RuntimeError("O streaming PCM terminou incompleto.")
                parts.extend(part)
            if stopped.is_set():
                raise InterruptedError()
            return bytes(parts)

        total = 0
        while not stopped.is_set():
            size = int.from_bytes(read_exact(4), "little")
            if not size:
                break
            if size % 2 or size > 128 * 1024 * 1024 or total + size > 128 * 1024 * 1024:
                raise RuntimeError("Frame PCM inválido.")
            while size:
                with condition:
                    condition.wait_for(lambda: stopped.is_set() or (free and not paused))
                    if stopped.is_set():
                        raise InterruptedError()
                    buf = free.pop()
                part = read_exact(min(size, 4800))
                with condition:
                    condition.wait_for(lambda: stopped.is_set() or not paused)
                    if stopped.is_set():
                        raise InterruptedError()
                    C.memmove(buf.contents.data, part, len(part))
                    buf.contents.size = len(part)
                    check(audio.AudioQueueEnqueueBuffer(queue, buf, 0, None))
                    if not started:
                        check(audio.AudioQueueStart(queue, None))
                        started = True
                        emit("started")
                total += len(part)
                size -= len(part)
        if not total:
            raise RuntimeError("O Libra não enviou amostras de áudio.")
        emit("synthesis-ended", bytes=total)
        with condition:
            condition.wait_for(lambda: stopped.is_set() or not paused)
            if stopped.is_set():
                raise InterruptedError()
            check(audio.AudioQueueStop(queue, False))
        while not stopped.wait(0.02):
            running = C.c_uint32()
            length = C.c_uint32(4)
            check(audio.AudioQueueGetProperty(queue, int.from_bytes(b"aqrn", "big"), C.byref(running), C.byref(length)))
            if not running.value:
                emit("completed", bytes=total)
                return
    except InterruptedError:
        emit("cancelled")
    finally:
        stopped.set()
        if connection is not None:
            connection.close()
        with condition:
            disposing = True
            condition.notify_all()
        # Disposal may wait for a callback: never hold its condition lock here.
        check(audio.AudioQueueDispose(queue, True))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        emit("error", message=str(error))
        sys.exit(1)
