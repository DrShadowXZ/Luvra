"""Make the end of the ELF section table coincide with the SquashFS offset."""
import struct
import sys
from pathlib import Path

data = bytearray(Path(sys.argv[1]).read_bytes())
if len(data) != 1048576 or data[:6] != b'\x7fELF\x02\x01' or data[8:11] != b'AI\x02':
    raise SystemExit("Expected the 1 MiB ELF64 little-endian type 2 launcher")
offset, = struct.unpack_from("<Q", data, 40)
stride, count = struct.unpack_from("<HH", data, 58)
size = stride * count
dest = len(data) - size
if stride != 64 or not count or offset < 64 or offset > dest:
    raise SystemExit("Invalid section header table")
# The extractor starts at 256 KiB. Only use its trailing zero padding.
if dest != offset:
    if offset + size > 262144 or dest < 262144 or any(data[dest:]):
        raise SystemExit("Cannot relocate section headers without overwriting launcher data")
    data[dest:] = data[offset:offset + size]
    struct.pack_into("<Q", data, 40, dest)
Path(sys.argv[2]).write_bytes(data)
