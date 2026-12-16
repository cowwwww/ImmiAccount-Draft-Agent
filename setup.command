#!/bin/zsh
set -eu
cd "${0:A:h}"
id="${1:?Supply the Chrome extension ID}"
[[ "$id" =~ '^[a-p]{32}$' ]] || exit 1
swiftc extract.swift -o .ocr
chmod 700 bridge.py .ocr
/opt/homebrew/bin/python3 - "$id" <<'PY'
from pathlib import Path
import json,sys
directory=Path.home()/'Library/Application Support/Google/Chrome/NativeMessagingHosts'
directory.mkdir(parents=True,exist_ok=True)
path=directory/'com.immi.draft.json'
host=dict(name='com.immi.draft',description='Immi Draft local document reader',path=str(Path('bridge.py').resolve()),type='stdio',allowed_origins=['chrome-extension://'+sys.argv[1]+'/'])
if path.exists() and json.loads(path.read_text())!=host: raise SystemExit('Existing registration differs')
path.write_text(json.dumps(host))
path.chmod(0o600)
print('Local document reader registered for this extension.')
PY
