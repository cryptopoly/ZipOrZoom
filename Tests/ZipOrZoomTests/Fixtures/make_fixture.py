"""Craft hostile archives that normal tools refuse to create.

Usage: python3 -I make_fixture.py <zip|tar> <output> <entry name>...
Each entry is a small regular file whose content is its own name.
Names are written verbatim (duplicates, leading spaces, "../", "-C/abs").
An entry written as "name=>target" becomes a symlink to target.
"""
import io
import sys
import tarfile
import unicodedata
import warnings
import zipfile


def main():
    kind, output = sys.argv[1], sys.argv[2]
    # Foundation passes arguments decomposed (NFD); store names as NFC, the
    # way Windows and Linux tools write them.
    names = [unicodedata.normalize("NFC", n) for n in sys.argv[3:]]
    if kind == "zip":
        warnings.simplefilter("ignore")  # duplicate names are intentional
        with zipfile.ZipFile(output, "w") as zf:
            for name in names:
                if "=>" in name:
                    name, target = name.split("=>", 1)
                    info = zipfile.ZipInfo(name)
                    info.create_system = 3  # unix, so external_attr mode is honoured
                    info.external_attr = 0o120777 << 16
                    zf.writestr(info, target.encode())
                else:
                    zf.writestr(zipfile.ZipInfo(name), name.encode())
    elif kind == "tar":
        with tarfile.open(output, "w", format=tarfile.PAX_FORMAT) as tf:
            for name in names:
                if "=>" in name:
                    name, target = name.split("=>", 1)
                    info = tarfile.TarInfo(name)
                    info.type = tarfile.SYMTYPE
                    info.linkname = target
                    tf.addfile(info)
                    continue
                data = name.encode()
                info = tarfile.TarInfo(name)
                info.size = len(data)
                tf.addfile(info, io.BytesIO(data))
    else:
        sys.exit("unknown kind " + kind)


if __name__ == "__main__":
    main()
