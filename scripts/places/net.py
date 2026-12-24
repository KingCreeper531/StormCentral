"""Downloads for scripts/build-places.py. They stay in the work folder, and are only ever read, never run."""
import collections
import csv
import http.client
import io
import re
import struct
import sys
import time
import urllib.error
import urllib.request
import zipfile
import zlib

# A source with fewer rows than this share of last time's is more likely broken than shorter.
LEAST = 0.9


def fetch(url, first=None, last=None):
    """What is at an address, or only its bytes from `first` to `last`."""
    headers = {} if first is None else {"Range": f"bytes={first}-{last}"}
    for again in (3, 6, 12, 24, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90) as answer:
                if first is not None and answer.status != 206:
                    sys.exit(f"{url} doesn't give parts of a file")
                return answer.read()
        except (OSError, http.client.HTTPException) as error:
            if isinstance(error, urllib.error.HTTPError) and error.code in (401, 403, 404) or not again:
                raise
            time.sleep(again)


class Left(collections.Counter):
    """How many rows of a source aren't in our lists, for each reason, and where it is worth a look, which. `look`: what a person should look at, whether it is in or not."""

    def __init__(self):
        super().__init__()
        self.rows, self.look = [], []

    def put(self, why, **row):
        self[why] += 1
        self.rows.append({"why": why, **row})


def broken(name, data):
    """What is wrong with a download, or None. A server may answer with a page about repairs, or stop halfway, and say it is fine."""
    if name.endswith(".zip"):
        try:
            bad = zipfile.ZipFile(io.BytesIO(data)).testzip()
        except (zipfile.BadZipFile, zlib.error, EOFError, OSError) as error:
            return f"it can't be opened ({error})"
        return bad and f"{bad} inside it is damaged"
    if name.endswith(".parquet"):
        return None if data[:4] == data[-4:] == b"PAR1" and len(data) > 8 else "it isn't a whole .parquet file"
    if name.endswith(".csv"):
        first, last = data[:20_000].partition(b"\n")[0], data[-20_000:].rstrip(b"\r\n").rpartition(b"\n")[2]
        columns, end = (next(csv.reader([line.decode("latin-1")]), []) for line in (first, last))
        if len(columns) < 3 or data.lstrip().startswith(b"<"):
            return f"its first line isn't names of columns: {first[:60]!r}"
        if len(end) != len(columns) or not data.endswith(b"\n"):
            return f"it stops in the middle of a line: {last[-60:]!r}"
    return None


class Work:
    """The folder with the downloads, and how many rows each source had."""

    def __init__(self, folder, last, fewer):
        folder.mkdir(parents=True, exist_ok=True)
        self.folder, self.last, self.fewer, self.sources, self.files = folder, last, fewer, {}, {}

    def save(self, url):
        """The file at an address, downloaded once. The lists put their edition into the address, so a new one is a new file."""
        file = self.files[url] = self.folder / f"{zlib.crc32(url.encode()):08x}-{url.split('?')[0].rsplit('/', 1)[-1][-60:]}"
        if not file.exists():
            print("  downloading", url, flush=True)
            data = fetch(url)
            if why := broken(file.name, data):
                sys.exit(f"What came from {url} is broken: {why}. It wasn't kept, and nothing was written. Run this again, it goes on from here.")
            part = file.with_name(file.name + ".part")
            part.write_bytes(data)
            part.replace(file)
        return file

    def rows(self, source, count, edition, url=None):
        """Notes how long a list is. Stops when it is much shorter than last time. `url`: its file, or the folder with them."""
        before = self.last.get(source, {}).get("rows", 0)
        if count < before * LEAST and source not in self.fewer:
            # Half a file looks like a short list, so the next run gets it again.
            files = [file for at, file in self.files.items() if url and at.startswith(url)]
            for file in files:
                file.unlink(missing_ok=True)
            again = "The download may not have been whole: it is deleted, and running this again gets a new one. " if files else ""
            sys.exit(
                f'"{source}" has {count:,} rows, and {before:,} last time ({self.last[source]["edition"]}). Nothing was written.\n'
                f'{again}If it stays that short, look at {url or "it"}, and only when that is right, add --fewer "{source}".'
            )
        self.sources[source] = {"edition": str(edition), "rows": count, **({"url": url} if url else {})}


def member(file, *ends):
    """The one file in a .zip whose name ends like this, open."""
    archive = zipfile.ZipFile(file)
    names = [name for name in archive.namelist() if name.lower().endswith(ends)]
    if len(names) != 1:
        sys.exit(f"{file} should have one file ending in {ends}, and has {names}")
    return archive.open(names[0])


def table(opened, encoding="utf-8-sig", **how):
    """The rows of an open .csv file."""
    return csv.DictReader(io.TextIOWrapper(opened, encoding=encoding, errors="replace", newline=""), **how)


def dbf(opened):
    """The rows of an open .dbf file, the table of a shapefile."""
    data = opened.read()
    count, begin, size = struct.unpack("<IHH", data[4:12])
    fields = [data[at : at + 32] for at in range(32, begin - 1, 32)]
    columns = [(field[:11].split(b"\0")[0].decode(), field[16]) for field in fields if field[0] != 13]
    for row in range(count):
        at, values = begin + row * size + 1, {}
        for name, width in columns:
            values[name] = data[at : at + width].decode("utf-8", "replace").strip()
            at += width
        yield values


def bucket(url, prefix, inside=""):
    """The names in an open Amazon bucket that begin with `prefix`. `inside`: "/" gives folders instead of files."""
    names, more = [], ""
    while True:
        page = fetch(f"{url}?list-type=2&prefix={prefix}&delimiter={inside}{more}").decode()
        names += re.findall(rf"<Prefix>({re.escape(prefix)}[^<]+)</Prefix>" if inside else r"<Key>([^<]+)</Key>", page)
        token = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", page)
        if not token:
            return names
        more = "&continuation-token=" + urllib.request.quote(token[1], safe="")


class Remote(io.RawIOBase):
    """A big file on the net, of which only some parts are read: at least `ahead` bytes at a time."""

    def __init__(self, url, ahead):
        request = urllib.request.Request(url, method="HEAD")
        with urllib.request.urlopen(request, timeout=60) as answer:
            self.size = int(answer.headers["Content-Length"])
        self.url, self.ahead, self.at, self.begin, self.held = url, ahead, 0, 0, b""

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, to, whence=0):
        self.at = to + (0, self.at, self.size)[whence]
        return self.at

    def hold(self, begin, end):
        """Fetches a stretch in one request. Reading inside it costs nothing until the next."""
        self.begin, self.held = begin, fetch(self.url, begin, min(end, self.size) - 1)

    def read(self, count=-1):
        count = self.size - self.at if count < 0 else min(count, self.size - self.at)
        if count <= 0:
            return b""
        if not self.begin <= self.at <= self.at + count <= self.begin + len(self.held):
            self.hold(self.at, self.at + max(count, self.ahead))
        from_here = self.at - self.begin
        self.at += count
        return self.held[from_here : from_here + count]

    def readinto(self, into):
        data = self.read(len(into))
        into[: len(data)] = data
        return len(data)
