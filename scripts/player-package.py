"""Package the compiled desktop game and the local world author used during play."""
import hashlib
import json
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
PREFIX = "riverside-journal/"


def main():
    package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    version = package["version"]
    build = json.loads((ROOT / "build/build.json").read_text(encoding="utf-8"))
    package["scripts"] = {key: package["scripts"][key] for key in ("play", "start")}
    files = {}
    for directory in ("build", "content", "src/contracts", "src/runtime", "src/server", "src/world"):
        for file in (ROOT / directory).rglob("*"):
            if file.is_file():
                files[file.relative_to(ROOT).as_posix()] = file
    for name in ("LICENSE", "开始游玩.html", "tsconfig.json", "package-lock.json", "scripts/build.mjs", "scripts/play.mjs",
                 "src/client/assets/river-dawn.webp"):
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

    intro = f"""无名旅人拒绝终章 v{version} · 电脑试玩版

先解压整个文件夹，双击「开始游玩.html」，点「复制游玩指令」，发给能操作你电脑的 Agent。
打开 Agent 发回的本机链接。在木桥村找引路人伊芙，告诉她你想去哪里。
首次安装需要联网；续写地图使用玩家自己选择的作者和额度。下次用同一浏览器和原地址继续。

本包供非商业试玩。素材来源见「素材署名.txt」。构建号 {build["buildId"]}。
"""
    play = """# 启动或继续无名旅人拒绝终章

在保存这份游戏的固定目录里运行。首次安装需要 Node.js 22.12 或更新版本及 npm，执行 `npm ci --include=dev`。
默认后台作者使用玩家已登录的 Codex CLI。如果未安装，可在项目里执行
`npm install --prefix ./runtime/author-cli --no-save --package-lock=false @openai/codex`。
需要登录时，由玩家在官方登录页面完成授权。已有的自定义 Codex 配置目录可通过 RIVERSIDE_CODEX_PROFILE_DIR 指定。

执行 `npm run play`，等它检查作者和网页，再把返回的本机地址发给玩家。分享包内含已构建的客户端。
下次续玩沿用原目录、运行目录、浏览器和地址。玩家在设置里可以查看后台生成进度、选择后续地图的作者和调节音乐音量。
"""
    output = ROOT / "output"
    output.mkdir(exist_ok=True)
    archive = output / f"riverside-journal-v{version}-player.zip"
    temp = archive.with_suffix(".zip.tmp")
    # Release downloads keep their checksum when rebuilt from unchanged files.
    with ZipFile(temp, "w", ZIP_DEFLATED) as bundle:
        def add(name, data):
            info = ZipInfo(PREFIX + name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            bundle.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=6)

        for name, file in sorted(files.items()):
            add(name, file.read_bytes())
        add("THIRD_PARTY_NOTICES.txt", checked_in)
        add("package.json", json.dumps(package, ensure_ascii=False, indent=2) + "\n")
        add("先读我.txt", intro)
        add("PLAY.md", play)
    with ZipFile(temp) as bundle:
        bad = bundle.testzip()
        if bad:
            raise ValueError(f"无法解压 {bad}")
    temp.replace(archive)
    checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix(".zip.sha256").write_text(f"{checksum}  {archive.name}\n", encoding="utf-8")
    print(archive)


if __name__ == "__main__":
    main()
