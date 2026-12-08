"""The sign-in helper: the openCal server as one program, bundled with the installer.

The installer starts it in setup mode on 127.0.0.1 with OPENCAL_* variables (page 18,
step 13). `make helper` builds it with PyInstaller into installer/src-tauri/helper/.
"""
from opencal.__main__ import main

if __name__ == "__main__":
    main()
