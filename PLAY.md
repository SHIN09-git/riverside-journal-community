# 替玩家启动《无名旅人拒绝终章》

收到游玩请求后，由你在玩家的电脑上完成安装和启动。成功后，把启动器实际返回的本机网页链接发给玩家。游戏免费下载，续写新场景使用玩家已有的作者账号或 API 配置。

## 找到游戏

1. 如果玩家给了本机游戏目录，或已有安装，直接进入原来含有 `package.json` 的目录并继续启动。续玩时保留原来的目录、端口和浏览器。
2. 首次安装时，从[最新正式版](https://github.com/SHIN09-git/riverside-journal-community/releases/latest)下载文件名以 `-player.zip` 结尾的玩家包，以及同名 `.zip.sha256`。也可以通过 [GitHub Releases API](https://api.github.com/repos/SHIN09-git/riverside-journal-community/releases/latest) 读取两个附件的 `browser_download_url`。
3. 核对压缩包的 SHA-256 与校验文件中的第一列一致，然后将它解压到玩家的固定游戏目录。默认解压到用户主目录下的 `Games`，包内的顶层文件夹是 `riverside-journal`。该文件夹已有游戏时复用它。如果已从源码打开本项目，可以直接使用当前目录。

### 已安装旧名试玩版

v0.9.0 的游戏名是《河岸行记》。从 v0.9.1 起，游戏名为《无名旅人拒绝终章》，《河岸行记》是按 J 打开的手记。已有存档可以继续使用。

要给已有的玩家包升级，先让玩家在旧版本中保存并退出，再关闭该安装启动的游戏服务。将已校验的新包解压到临时目录，把包内文件复制到原游戏目录，保留原有的 `runtime/` 和自定义运行目录。然后在原目录重新安装依赖并启动，使用原浏览器和原地址续玩。如果正在使用源码检出，按原来的源码更新方式构建。

## 启动游戏

1. 检查 Node.js（22.12 或更高版本）与 npm。首次安装或依赖缺失时，在游戏目录运行 `npm ci --include=dev`。
2. 沿用玩家已配置的后台作者。默认使用已登录的 Codex CLI；玩家已选用其他受支持的作者时，按下文设置。若选择 Codex 且机器上没有 CLI，可运行 `npm install --prefix ./runtime/author-cli --no-save --package-lock=false @openai/codex`。设置了 `RIVERSIDE_RUNTIME_DIR` 时，将安装路径换成该目录下的 `author-cli`。
3. 在游戏目录运行 `npm run play`。需要 Codex 登录时，让玩家在官方登录页完成授权，再次执行启动命令。全局 CLI 用 `codex login`，安装在游戏目录的 CLI 用 `node ./runtime/author-cli/node_modules/@openai/codex/bin/codex.js login`。
4. 命令成功后，打开或请求输出的 `http://127.0.0.1:<端口>/`，确认游戏首页能打开，把这个可点击的链接发给玩家。启动器会复用已有的游戏服务，首次启动时会留下后台进程。玩家随后在浏览器里游玩。

如果玩家已在 Codex 登录却仍收到登录提示，先检查当前进程的 `CODEX_HOME`。Windows 上若此值为空，可用 `[Environment]::GetEnvironmentVariable('CODEX_HOME','User')` 读取玩家配置的用户级目录。如果目录已存在，将本次启动进程的 `RIVERSIDE_CODEX_PROFILE_DIR` 设为该路径后重试。若 Windows 上只能找到 npm 命令包装器，可用 `RIVERSIDE_CODEX_BIN` 指向实际的 `bin/codex.js`。

## 选择后台作者

如果玩家指定其他作者，首次启动前设置 `RIVERSIDE_AGENT`。例如在 PowerShell 中设置 `$env:RIVERSIDE_AGENT='deepseek'`。在游戏的「新地图进度」里展开「以后制作地图用哪位作者」，可更改后续任务。

如果从源码运行，可用 `node scripts/author-probe.mjs <渠道>` 检查本机命令和连接配置。省略渠道可检查全部可选路线。探测无需调用模型。已登记的服务通过本机 AI 清单读取配置。[模型、档位和连接配置](src/server/author-settings.mjs) · [作者用量上限](src/server/author-usage.mjs)

## 继续旧档和排查错误

沿用原浏览器、游戏地址和运行目录。如果原安装设置过 `RIVERSIDE_RUNTIME_DIR` 或 `RIVERSIDE_PORT`，继续使用原值。启动日志在运行目录的 `play.log`。

更新源码后，在原目录运行 `npm run build`。若启动器提示旧服务仍在运行，等玩家保存并结束本次游玩，关闭原游戏服务，再执行 `npm run play`。

本地模拟试玩可设置 `RIVERSIDE_AGENT=mock` 后运行 `npm start`。如果还要继续已有旅程，请为模拟服务另设 `RIVERSIDE_RUNTIME_DIR` 和 `RIVERSIDE_PORT`。
