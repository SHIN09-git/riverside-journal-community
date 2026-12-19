"""Build a reproducible player archive and its local installation manifest."""
import hashlib
import json
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def write_player(root, package, build, files, notices=None):
    version = package["version"]
    intro = f"""无名旅人拒绝终章 v{version} · 电脑玩家版

先解压整个文件夹，双击「开始游玩.html」，点「复制游玩指令」。
在能操作本机的 Agent 里选好游戏文件夹，再把指令发给它。首次安装需要联网。
打开 Agent 发回的本机链接。在木桥村找引路人伊芙，告诉她你想去哪里。
想先走就选「随商队先行」，想打过断旗关就选「留下守村」。收好路引后也能再去找伊芙选。
想去回潮码头，先选记忆城，读过总闸告示去行李房，再约去码头。到码头后找乘客约三拍，或按旧船票接船。
想跟船走一段，选「去海边给老柯烤面包」。老柯敲窗时，可以只约一站，也能跟到北雪湾。
按 Esc 进入「设置」，可以单独放大「对话与说明」。按 J 打开「下一站」查看约定或改道。
地图续写会使用你的作者额度。由当前聊天写稿时，请保持聊天运行。
续玩时选同一个文件夹、使用同一个浏览器并打开原地址。不要清除该地址的网站数据。
本地进度和已生成的地图留在原安装和浏览器中，另装一份不会带过去。

也可以运行本机样例，不使用在线作者额度。安装 Node.js 22.12 或更高版本后，
在游戏目录执行 npm ci --include=dev，再执行 npm run sample，打开 http://127.0.0.1:45103 。
样例使用独立存档，支持记忆城等预设路线。选定路线后再次找伊芙上车。

本包免费、非商业发行。素材来源见「素材署名.txt」。构建号 {build["buildId"]}。
"""
    output = root / "output"
    output.mkdir(exist_ok=True)
    archive = output / f"riverside-journal-v{version}-player.zip"
    temp = archive.with_suffix(".zip.tmp")
    manifest = {}
    with ZipFile(temp, "w", ZIP_DEFLATED) as bundle:
        def add(name, data):
            if isinstance(data, str):
                data = data.encode("utf-8")
            stamp = ZipInfo("riverside-journal/" + name, (2026, 1, 1, 0, 0, 0))
            stamp.create_system = 3
            stamp.external_attr = 0o100644 << 16
            bundle.writestr(stamp, data, compress_type=ZIP_DEFLATED, compresslevel=6)
            manifest[name] = hashlib.sha256(data).hexdigest()

        for name, file in sorted(files.items()):
            if name == "开始游玩.html":
                page = file.read_text(encoding="utf-8")
                if page.count('data-player=""') != 1:
                    raise ValueError("游玩页缺少本地玩家包标记")
                add(name, page.replace('data-player=""', f'data-player="{version}"'))
            else:
                add(name, file.read_bytes())
        if notices is not None:
            add("THIRD_PARTY_NOTICES.txt", notices)
        add("package.json", json.dumps(package, ensure_ascii=False, indent=2) + "\n")
        add("先读我.txt", intro)
        add("player-files.json", json.dumps({"version": version, "files": manifest}, ensure_ascii=False, indent=2) + "\n")
    with ZipFile(temp) as bundle:
        bad = bundle.testzip()
        if bad:
            raise ValueError(f"无法解压 {bad}")
    temp.replace(archive)
    checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix(".zip.sha256").write_text(f"{checksum}  {archive.name}\n", encoding="utf-8", newline="\n")
    print(archive)
