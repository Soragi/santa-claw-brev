#!/usr/bin/env python3
"""Resume individual pinned Hugging Face files in the standard Hub cache."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import quote

RETRY_DELAYS = (5, 15, 30, 60, 60, 60, 60)


def load_manifest(path, repository, revision):
    manifest = json.loads(path.read_text())
    if (manifest['repository'], manifest['revision']) != (repository, revision):
        raise ValueError('The file manifest does not match the pinned model revision.')
    files = manifest['files']
    if not files or any(
        not re.fullmatch(r'(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*', name)
        or not isinstance(entry['size'], int) or entry['size'] <= 0
        or not re.fullmatch(r'[a-f0-9]{40}(?:[a-f0-9]{24})?', entry['oid'])
        for name, entry in files.items()
    ):
        raise ValueError('Invalid pinned file metadata.')
    return files


def size_of(path):
    try:
        return path.stat().st_size if path.is_file() else 0
    except OSError:
        return 0


def valid_digest(path, oid, size):
    digest = hashlib.sha256() if len(oid) == 64 else hashlib.sha1()
    if len(oid) == 40:
        digest.update(f'blob {size}\0'.encode('ascii'))
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(4 * 1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest() == oid


def fetch(url, partial, name, size):
    # Start each attempt at the saved byte offset with a fresh Hub redirect URL.
    # Discard curl stderr because it may include a signed CDN URL.
    with subprocess.Popen([
        'curl', '-q', '--fail', '--silent', '--location',
        '--proto', '=https', '--proto-redir', '=https',
        '--connect-timeout', '20', '--speed-limit', '1', '--speed-time', '90',
        '--continue-at', '-', '--output', str(partial), '--write-out', '%{http_code}', url,
    ], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True) as process:
        try:
            while True:
                try:
                    status, _ = process.communicate(timeout=15)
                    return process.returncode, status.strip()
                except subprocess.TimeoutExpired:
                    print(f'  {name}: {size_of(partial):,} / {size:,} bytes', flush=True)
        except BaseException:
            process.kill()
            process.wait()
            raise


def download_file(url, partial, destination, name, entry, *, transfer=fetch, pause=time.sleep):
    size, oid = entry['size'], entry['oid']
    failures = 0
    while True:
        before = size_of(partial)
        if before > size:
            partial.unlink()
            before = 0
        status, http = (0, '200') if before == size else transfer(url, partial, name, size)
        received = size_of(partial)
        if received > size:
            partial.unlink()
            raise ValueError(f'{name} exceeded the pinned file size. The invalid partial was removed.')
        if received == size:
            print(f'  {name}: verifying {size:,} bytes', flush=True)
            if not valid_digest(partial, oid, size):
                partial.unlink()
                raise ValueError(f'Checksum mismatch for {name}. The invalid partial was removed.')
            os.replace(partial, destination)
            return
        if http in ('401', '404', '410'):
            raise ValueError(f'Hugging Face returned HTTP {http} for {name}.')
        if received > before:
            failures = 0
        if failures == len(RETRY_DELAYS):
            raise ValueError(f'{name} stopped at {received:,} of {size:,} bytes. Rerun to resume.')
        delay = RETRY_DELAYS[failures]
        failures += 1
        detail = f'HTTP {http}' if http.isdigit() and int(http) >= 400 else f'curl status {status}'
        print(f'  {name}: {received:,} / {size:,} bytes ({detail}). Resuming in {delay}s.', flush=True)
        pause(delay)


def populate(repository, revision, cache, files):
    folder = 'models--' + repository.replace('/', '--')
    repo_dir = cache / folder
    snapshot = repo_dir / 'snapshots' / revision
    blobs = repo_dir / 'blobs'
    locks = cache / '.locks' / folder
    for directory in (snapshot, blobs, locks):
        directory.mkdir(parents=True, exist_ok=True)
    base = f'https://huggingface.co/{repository}/resolve/{revision}/'
    required = [(name, entry) for name, entry in files.items() if size_of(snapshot / name) != entry['size']]
    for number, (name, entry) in enumerate(required, 1):
        oid = entry['oid']
        destination = blobs / oid
        with (locks / (oid + '.lock')).open('a') as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise ValueError(f'Another download holds the cache lock for {name}. Let it finish and retry.') from None
            if size_of(snapshot / name) == entry['size']:
                continue
            print(f'Qwen file {number}/{len(required)}: {name} ({entry["size"]:,} bytes)', flush=True)
            if size_of(destination) != entry['size']:
                partial = blobs / (oid + '.incomplete')
                download_file(base + quote(name), partial, destination, name, entry)
            pointer = snapshot / name
            pointer.parent.mkdir(parents=True, exist_ok=True)
            staged = pointer.with_name(pointer.name + '.santa-link')
            staged.unlink(missing_ok=True)
            staged.symlink_to(os.path.relpath(destination, pointer.parent))
            os.replace(staged, pointer)
    if any(size_of(snapshot / name) != entry['size'] for name, entry in files.items()):
        raise ValueError('The verified snapshot is incomplete.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('manifest', type=Path)
    parser.add_argument('repository')
    parser.add_argument('revision')
    parser.add_argument('cache', type=Path)
    args = parser.parse_args()
    try:
        files = load_manifest(args.manifest, args.repository, args.revision)
        if args.check:
            snapshot = args.cache / ('models--' + args.repository.replace('/', '--')) / 'snapshots' / args.revision
            return int(any(size_of(snapshot / name) != entry['size'] for name, entry in files.items()))
        populate(args.repository, args.revision, args.cache, files)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f'Santa Claw: {exc}', file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print('Santa Claw: Download interrupted. Rerun to resume from the saved bytes.', file=sys.stderr)
        return 130
    return 0


if __name__ == '__main__':
    sys.exit(main())
