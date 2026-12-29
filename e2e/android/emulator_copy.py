"""Makes a copy of HALO's APK that runs on a PC's emulator: python emulator_copy.py HALO.apk halo-emulator.apk

The released APK has native code for phones (arm64) only, and loads it straight from the APK file. An x86 emulator can
translate that code, but only from real files. So the copy asks Android to unpack it when it is installed. Nothing else
changes. The copy is signed with a throwaway key: use it for tests only.

Needs Java 17 and the Android SDK (ANDROID_HOME).
"""
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

EXTRACT_NATIVE_LIBS = 0x010104EA  # android:extractNativeLibs
RESOURCE_MAP, START_ELEMENT = 0x0180, 0x0102
TRUE = 0xFFFFFFFF


def unpack_on_install(manifest: bytes) -> bytes:
    """Turn extractNativeLibs on in Android's binary form of the manifest."""
    x = bytearray(manifest)
    u16, u32 = (lambda o: struct.unpack_from("<H", x, o)[0]), (lambda o: struct.unpack_from("<I", x, o)[0])
    at, ids, changed = 8, [], 0
    while at < len(x):
        kind, head, size = u16(at), u16(at + 2), u32(at + 4)
        if kind == RESOURCE_MAP:
            ids = [u32(at + head + 4 * i) for i in range((size - head) // 4)]
        elif kind == START_ELEMENT:
            element = at + head
            first, each, count = u16(element + 8), u16(element + 10), u16(element + 12)
            for i in range(count):
                attribute = element + first + i * each
                name = u32(attribute + 4)
                if name < len(ids) and ids[name] == EXTRACT_NATIVE_LIBS:
                    struct.pack_into("<I", x, attribute + 16, TRUE)
                    changed += 1
        at += size
    if changed != 1:
        sys.exit(f"Expected extractNativeLibs once in the manifest, found it {changed} times.")
    return bytes(x)


def java(name: str) -> str:
    home = os.environ.get("JAVA_HOME")
    found = shutil.which(name, path=str(Path(home) / "bin")) if home else shutil.which(name)
    return found or sys.exit("Java 17 is needed: set JAVA_HOME.")


def main(source: str, target: str) -> None:
    sdk = os.environ.get("ANDROID_HOME") or sys.exit("Set ANDROID_HOME to the Android SDK.")
    tools = max(Path(sdk, "build-tools").iterdir(), key=lambda p: [int(n) for n in p.name.split("-")[0].split(".")])
    with tempfile.TemporaryDirectory() as tmp:
        plain, key = Path(tmp, "plain.apk"), Path(tmp, "test.jks")
        with zipfile.ZipFile(source) as old, zipfile.ZipFile(plain, "w") as new:
            for item in old.infolist():
                if item.filename.startswith("META-INF/") and item.filename.endswith((".RSA", ".SF", ".MF", ".EC", ".DSA")):
                    continue  # the old signature
                data = old.read(item)
                copy = zipfile.ZipInfo(item.filename, (1981, 1, 1, 1, 1, 0))
                copy.compress_type = item.compress_type
                new.writestr(copy, unpack_on_install(data) if item.filename == "AndroidManifest.xml" else data)
        run = lambda *cmd: subprocess.run([str(c) for c in cmd], check=True, capture_output=True, text=True)
        run(shutil.which("zipalign", path=str(tools)), "-f", "4", plain, target)
        run(java("keytool"), "-genkeypair", "-keystore", key, "-alias", "t", "-storepass", "testtest", "-keypass", "testtest",
            "-dname", "CN=test", "-keyalg", "RSA", "-validity", "3000")
        run(java("java"), "-jar", tools / "lib" / "apksigner.jar", "sign", "--ks", key, "--ks-pass", "pass:testtest",
            "--v4-signing-enabled", "false", target)
    print(f"Made {target}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
