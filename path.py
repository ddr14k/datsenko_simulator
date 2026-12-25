from pathlib import Path

MARK = '[MP-REJOIN]'

NEW = """/* [MP-REJOIN] after a reload, go back into the room, but only once the game has finished loading */
const saved = store('sessionStorage', 'gr_room');
document.body.classList.remove('mp-on');
hide();
refresh();
const invite = (query.get('room') || '').trim().toUpperCase();
if(invite){ // the parameter is removed, so a later reload relies on the saved room
  const url = new URL(location.href);
  url.searchParams.delete('room');
  history.replaceState(null, '', url.href);
}
if(saved && typeof saved.code === 'string' && saved.code.length === 6 && (!invite || invite === saved.code)){
  const wait = setInterval(() => {
    if(code){ clearInterval(wait); return; }   // the player already made or joined a room
    if(!gameReady() || busy) return;
    clearInterval(wait);
    show();
    enter(saved.code, !!saved.isHost, saved.hostState);
  }, 100);
} else if(invite){
  codeIn.value = invite.slice(0, 6);
  show();
  joinBtn.onclick();
}
})();
"""

path = Path('src/mp/multiplayer.js')
if not path.is_file():
    raise SystemExit(f'Not found: {path} (run in the game root folder)')
raw = path.read_bytes().decode('utf-8')
crlf = '\r\n' in raw
text = raw.replace('\r\n', '\n')
if MARK in text:
    raise SystemExit('Already patched')
first = '// every page load starts with a clean lobby and the start menu\n'
start = text.find(first)
if text.count(first) != 1 or not text.rstrip().endswith('})();'):
    raise SystemExit(f'Patch failed, nothing written: {path}: startup block')
text = text[:start] + NEW

backup = Path(f'{path}.rejoin.bak')
if not backup.exists():
    backup.write_bytes(path.read_bytes())
path.write_bytes((text.replace('\n', '\r\n') if crlf else text).encode('utf-8'))
print('Patched')