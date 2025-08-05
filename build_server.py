import os
import subprocess
import sys

print("Building Python server...")

# Try different ways to run pyinstaller
commands_to_try = [
    ["pyinstaller", "--onefile", "--add-data=column_presets.json;.", "--distpath=server_dist", "--name=gliggo_server", "server.py"],
    ["python", "-m", "PyInstaller", "--onefile", "--add-data=column_presets.json;.", "--distpath=server_dist", "--name=gliggo_server", "server.py"],
    [sys.executable, "-m", "PyInstaller", "--onefile", "--add-data=column_presets.json;.", "--distpath=server_dist", "--name=gliggo_server", "server.py"]
]

for i, cmd in enumerate(commands_to_try):
    try:
        print(f"Trying method {i+1}: {' '.join(cmd)}")
        subprocess.run(cmd, check=True)
        print(" Server built successfully!")
        print(" Server executable: server_dist/gliggo_server.exe")
        break
    except FileNotFoundError:
        print(f" Method {i+1} failed: Command not found")
        continue
    except subprocess.CalledProcessError as e:
        print(f" Method {i+1} failed: {e}")
        continue
    except Exception as e:
        print(f" Method {i+1} failed: {e}")
        continue
else:
    print(" All methods failed. Let's install PyInstaller properly:")
    print("Run: python -m pip install pyinstaller")
    sys.exit(1)