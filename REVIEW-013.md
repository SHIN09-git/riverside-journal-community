# 0.13 预览版的构建和核对

本版补齐了记忆城的现场玩法、商队与守村选择、路书和安装隔离。客户端是根据保留的 0.12 源码、0.13 玩家包和当时的服务接口重建的。构建文件逐字节相同，原作者工作区的注释和写法无法据此还原。

## 从源码试走一站

在单独的游戏目录用 Node.js 22.12 或更高版本运行下列命令。

```text
npm ci --include=dev
npm run build
npm run sample
```

打开 [本机游戏](http://127.0.0.1:45103)。找伊芙选「查一件奇怪的事」，选记忆城，确认后随商队先行。等第一站准备好，再找伊芙上车。读过总闸旁的告示，可以按 J 预订行李房。试接能反悔，落闸前可以手动保存。先保留列车，再读档保留诊所，看看两次抵达行李房时要做的事有什么不同。

本机样例使用预写内容，不能验证在线作者的延迟、成本或任意愿望。退出前先存档，关掉游戏页，再在运行服务的终端按 Ctrl+C。切回先前的预览样例时请用原浏览器、地址和目录。

| 启动方式 | 默认运行目录 |
| --- | --- |
| 在源码目录执行 `npm run sample` | `runtime-source-013/` |
| 在源码目录执行 `npm run sample:player` 或在玩家包里执行 `npm run sample` | `runtime-sample-013/` |
| 依照 [PLAY.md](PLAY.md) 接入当前作者 | `runtime/`，可另行指定 |

## 构建和发布

`npm run build`、游戏服务、浏览器测试和 `python scripts/player-package.py` 共用 `build/`。改动客户端后先重新构建。玩家包清单、许可副本和带版本号的启动页在打包时生成。源码目录里的启动页是模板。

`npm test` 包括 0.13 的场景和存档测试。装好 Chromium 后，可在构建后运行 `npm run test:013:browser`、`npm run test:worlds:browser` 和 `npm run test:worlds:slot`，分别检查记忆城、跨海路书和同一浏览器中不同安装的存档。旧版升级测试可在最后一条命令后加 `-- "<旧版源码副本路径>"`，旧副本需已安装依赖并完成构建。测试使用临时浏览器与运行目录。

## 历史版本

[原玩家包](https://github.com/SHIN09-git/riverside-journal-community/tree/eff201d77a5988a0504084540f9693455d3175cc)和[重建提交](https://github.com/SHIN09-git/riverside-journal-community/tree/ad52fba6187bc2092a976a89220ab8f03ff9423d)保留了当时的完整快照。[重建清单](docs/preview-013-build.json)记录的是该次审阅，里面的目录名只适用于当时的分支。

在包含这两次提交的完整克隆中，执行 `npm run build` 后运行 `npm run verify:013`。它逐项核对原玩家包的 315 个文件、重建提交保留的 313 个原文件和当前编译出的 71 个客户端文件。最后一组只为复核 0.13 基线而设。后续版本若有意改动客户端，应按该版的发布检查验证。
