"""Native messaging: each message is a 32-bit length followed by JSON."""

import json
import struct


def read_message(stream):
    header = stream.read(4)
    if len(header) < 4:
        return None
    (length,) = struct.unpack("=I", header)
    return json.loads(stream.read(length))


def write_message(stream, message):
    body = json.dumps(message, ensure_ascii=False).encode()
    stream.write(struct.pack("=I", len(body)) + body)
    stream.flush()
