"""Package the compiled desktop game and the local world author used during play."""
import hashlib
import json
import subprocess
from pathlib import Path
from player_archive import write_player


ROOT = Path(__file__).resolve().parents[1]


def main():
    package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    build = json.loads((ROOT / "build/build.json").read_text(encoding="utf-8"))
    package["scripts"] = {key: package["scripts"][key] for key in ("play", "start")}
    package["scripts"]["sample"] = "node scripts/play-sample.mjs"
    files = {}
    for directory in ("build", "content", "src/contracts", "src/runtime", "src/server", "src/world"):
        for file in (ROOT / directory).rglob("*"):
            if file.is_file():
                files[file.relative_to(ROOT).as_posix()] = file
    for name in ("LICENSE", "开始游玩.html", "tsconfig.json", "package-lock.json", "scripts/build.mjs", "scripts/play.mjs", "scripts/play-sample.mjs", "PLAY.md",
                 "scripts/host-author.mjs", "scripts/author-probe.mjs", "scripts/install-player.mjs",
                 "scripts/invitation-art.js"):
        files[name] = ROOT / name

    # The server verifies these images again when it publishes a newly written map.
    for asset in json.loads((ROOT / "content/presentation/adventure-v1.json").read_text(encoding="utf-8")):
        name = "src/client/assets/adventure/" + asset["file"]
        file = ROOT / name
        if hashlib.sha256(file.read_bytes()).hexdigest() != asset["contentHash"]:
            raise ValueError(f"共享素材校验失败 {name}")
        files[name] = file
    for file in (ROOT / "docs/素材许可").glob("*.txt"):
        files["许可/" + file.name] = file
    for origin, name in (("ui-frames/SOURCE.txt", "界面素材.txt"),
                         ("white-village/LICENSE.txt", "Sprout Lands Basic.txt"),
                         ("type/OFL.txt", "Noto Sans SC OFL.txt")):
        files["许可/" + name] = ROOT / "src/client/assets" / origin
    notices = subprocess.check_output(["node", "scripts/license-notices.mjs", "--stdout"], cwd=ROOT)
    checked_in = (ROOT / "docs/third-party-code/THIRD_PARTY_NOTICES.txt").read_text(encoding="utf-8")
    if notices.decode("utf-8").splitlines() != checked_in.splitlines():
        raise ValueError("第三方代码声明已变化，请重新生成并核对")
    files["素材署名.txt"] = ROOT / "docs/玩家包素材署名.txt"

    write_player(ROOT, package, build, files, checked_in)


if __name__ == "__main__":
    main()
