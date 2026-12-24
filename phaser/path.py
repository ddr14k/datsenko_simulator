#!/usr/bin/env python3
# Audit fixes: repeated end-of-shift triggers (stacked jingles), frame-rate dependent camera, particles running while paused,
# pause/restart keys acting behind Settings, stuck touches after focus loss, needless HUD redraws every frame.
# Checked in headless Chromium: listener, texture and object counts did not grow over 6 restarts.
import pathlib, shutil, sys
bundle = pathlib.Path("src/bundle.js")
if not bundle.is_file():
    sys.exit("Run from the game root")
js = bundle.read_text(encoding="utf-8")
if "// audit" in js:
    sys.exit("Audit fixes are already installed")
if "// gap" not in js:
    sys.exit("Install the final-pass patch first")

FIX = r"""// audit
const setText = (id, v) => { const el = $(id); if (el && el.textContent !== v) el.textContent = v; };
const settingsOpen = () => !$('settingsScreen').hidden;
const prevCreate = Play.prototype.create, prevStep = Play.prototype.step, prevUpdate = Play.prototype.update,
  prevPause = Play.prototype.togglePause;
Play.prototype.create = function () {
  this.over = false;
  prevCreate.call(this);
  this.hud.setText = () => this.hud; // hidden canvas HUD: skip its texture redraws
  this.input.keyboard.off('keydown-R');
  this.input.keyboard.on('keydown-R', e => e.repeat || settingsOpen() || this.scene.restart());
};
// several fixed physics steps can run in one frame: end the shift only once
Play.prototype.step = function (dt) {
  if (this.over) return;
  prevStep.call(this, dt);
  if (this.done >= 10 || lostRace) { this.over = true; this.physics.pause(); }
};
Play.prototype.update = function (time, delta) {
  this.cameras.main.setLerp(1 - Math.exp(-8 * delta / 1000), 1);
  prevUpdate.call(this, time, delta);
};
Play.prototype.togglePause = function () {
  if (settingsOpen()) return;
  prevPause.call(this);
  for (const o of this.children.list) if (o.type === 'ParticleEmitter') this.paused ? o.pause() : o.resume();
};
const dropInput = () => { touches = []; };
addEventListener('blur', dropInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) { dropInput(); stopMp3(); muteScooterSound(); } });

"""

EDITS = [
    ("$('earnings').textContent = `${this.money.toFixed(2)} zł`;", "setText('earnings', `${this.money.toFixed(2)} zł`);"),
    ("$('delivered').textContent = `${this.done}/10`;", "setText('delivered', `${this.done}/10`);"),
    ("$('shiftTime').textContent = this.time2();", "setText('shiftTime', this.time2());"),
    ("if ($(num)) $(num).textContent = `${n}/10`;", "setText(num, `${n}/10`);"),
]
for old, new in EDITS:
    if js.count(old) != 1:
        sys.exit(f"Expected code not found: {old[:50]!r}; nothing changed")
    js = js.replace(old, new)
marker = "window.globoGame ??="
js = js.replace(marker, FIX + marker)

bak = pathlib.Path("src/bundle.js.audit.bak")
if not bak.exists():
    shutil.copy2(bundle, bak)
bundle.write_text(js, encoding="utf-8")
print("Audit fixes installed")