#!/usr/bin/env python3
"""Remove legacy and temp files after the ESM refactor. Run from the game root.
   python3 cleanup.py            preview only
   python3 cleanup.py --apply    archive to .patch_backup/, then delete

Removes old js/ sources, *bak/temp files and patch_game.py (obsolete after the
refactor). Patch scripts saved under other names are left alone, as are assets,
src/, levels/, src/bundle.js, the log and earlier backups."""
import sys, time, zipfile
from pathlib import Path

REQUIRED = ['index.html', 'server.js', 'src/boot.js', 'levels/index.js']
PROTECTED = {'.git', '.patch_backup', 'node_modules', 'assets', 'src', 'levels'}
LEGACY = [f'js/{n}.js' for n in 'setup audio input level state physics render main'.split()]
OBSOLETE = ['patch_game.py']          # targets the old js/ layout
TEMP_SUFFIXES = ('bak', '.tmp', '.orig', '.swp', '~')

def log(msg):
    print(msg)
    with open('patch_game.log', 'a', encoding='utf-8') as f:
        f.write(f'{time.strftime("%F %T")} {msg}\n')

def active_text():
    files = [Path(p) for p in ('index.html', 'server.js', 'start_game.sh', 'stop_game.sh')]
    files += [*Path('src').rglob('*.js'), *Path('levels').rglob('*.js')]
    return '\n'.join(f.read_text(encoding='utf-8', errors='replace') for f in files if f.is_file())

def find():
    found = []
    for p in sorted(Path('.').rglob('*')):
        if p.is_symlink() or not p.is_file() or p.parts[0] in PROTECTED:
            continue
        rel = p.as_posix()
        if rel in LEGACY or rel in OBSOLETE or p.name.lower().endswith(TEMP_SUFFIXES):
            found.append(p)
    return found

def main():
    missing = [f for f in REQUIRED if not Path(f).is_file()]
    if missing:
        sys.exit(f'Not a refactored game root. Missing: {", ".join(missing)}. Nothing deleted.')
    used = active_text()
    targets = []
    for p in find():
        if p.as_posix() in used:
            print(f'KEEP (still referenced) {p.as_posix()}')
        else:
            targets.append(p)
    if not targets:
        return print('Nothing to remove.')
    if '--apply' not in sys.argv:
        for p in targets:
            print(f'WOULD DELETE {p.as_posix()} ({p.stat().st_size} bytes)')
        return print(f'{len(targets)} files. Run again with --apply.')

    Path('.patch_backup').mkdir(exist_ok=True)
    archive = Path('.patch_backup') / (time.strftime('%Y%m%d-%H%M%S') + '-cleanup.zip')
    with zipfile.ZipFile(archive, 'x', zipfile.ZIP_DEFLATED) as z:
        for p in targets:
            z.write(p, p.as_posix())
    with zipfile.ZipFile(archive) as z:
        if z.testzip() or len(z.namelist()) != len(targets):
            sys.exit('Archive check failed. Nothing deleted.')
    log(f'Archive: {archive}')
    for p in targets:
        p.unlink()
        log(f'DELETED {p.as_posix()}')
    js = Path('js')
    if js.is_dir() and not any(js.iterdir()):
        js.rmdir()
        log('DELETED js/ (empty)')

if __name__ == '__main__':
    main()