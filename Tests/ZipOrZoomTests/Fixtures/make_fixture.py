"""Craft hostile archives that normal tools refuse to create.

Usage: python3 -I make_fixture.py <zip|tar> <output> <entry name>...
Each entry is a small regular file whose content is its own name.
Names are written verbatim (duplicates, leading spaces, "../", "-C/abs").
"""
import io
import sys
import tarfile
import warnings
import zipfile


def main():
    kind, output, names = sys.argv[1], sys.argv[2], sys.argv[3:]
    if kind == "zip":
        warnings.simplefilter("ignore")  # duplicate names are intentional
        with zipfile.ZipFile(output, "w") as zf:
            for name in names:
                zf.writestr(zipfile.ZipInfo(name), name.encode())
    elif kind == "tar":
        with tarfile.open(output, "w", format=tarfile.PAX_FORMAT) as tf:
            for name in names:
                data = name.encode()
                info = tarfile.TarInfo(name)
                info.size = len(data)
                tf.addfile(info, io.BytesIO(data))
    else:
        sys.exit("unknown kind " + kind)


if __name__ == "__main__":
    main()
