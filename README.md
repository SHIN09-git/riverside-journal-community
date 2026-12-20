# 流式游戏开发

[![你在玩这一关，AI 在做下一关。点击下载《玩到一半，再做下一关》横版实机影片，3 分 53 秒](docs/streaming/watch.webp)](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-story-zh.mp4)

**[下载正片 · 3:53](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-story-zh.mp4)**　[竖版故事 · 1:15](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-courtyard-zh.mp4)　[原速改道 · 1:36](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-detour-uncut.mp4)　[五站全程 · 5:58](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-five-stops-uncut.mp4)　[English](docs/streaming/en.md)

**下一关可以等你玩到一半再开始做。** 在手记里写下想去哪儿、想亲手做什么，合上它，接着玩。你的 AI 助手一边读这段旅程，一边用游戏已有的场景和玩法写下一关。准备好以后，再向身边的人问路。

这就是我们说的**流式游戏开发**。仓库里有一个可以直接玩的例子，单人像素 RPG **《无名旅人拒绝终章》**。有一回，我们正在高架上找一辆夜班车，忽然想改道。

> 下一站想去小院弹五弦琴，弹给阿蓝的爸爸。他修了一夜的灯。

[![实机剪辑。游戏建议去听演出，玩家改成弹给修灯人听。在高架上找车时，AI 交回稿件。问路进小院，弹完五个音，出现两个新选择。点击下载原速录像。](docs/streaming/moments.gif)](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-detour-uncut.mp4)

**琴是游戏里原有的。** 玩家选了听众，AI 为这一局写了弹完后的选择和修灯人的回应。你可以[对着录屏看交稿](docs/streaming/README.md)，也可以[在本机比较两种结果](docs/streaming/README.md#把同一局再玩一次)。

## 把这句话发给你的 Agent

先在能操作电脑的 AI 助手里选好项目文件夹，再复制下方整句。它会安装或续玩游戏，给你一个本机网页地址，并接手续写。

~~~text
请按 https://github.com/SHIN09-git/riverside-journal-community/blob/main/PLAY.md 在我当前选中的项目文件夹启动或续玩《无名旅人拒绝终章》，由你用当前模型和思考档位接手续写，把本机游玩链接发给我。
~~~

**[下载 v0.13.0 玩家包](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-journal-v0.13.0-player.zip)** · [安装与升级](PLAY.md) · [玩家指南](docs/player-guide.md) · [不用模型的本机样例](REVIEW-013.md)

游戏免费，非商业发行。续写会用到你自己的作者账号或 API 额度。通过当前聊天续写时，需要让这次聊天保持运行。已有安装默认沿用原版本，升级时请明确告诉助手。

## 一句愿望怎样变成一关游戏

在木桥村找伊芙，选「查一件奇怪的事」里的记忆城，随商队先行。到了记忆城，先读总闸旁的告示。按 **J** 可以在手记里安排下一站。片中到了回潮码头，我们写下「去永夜霓虹高架，用暗号认出载着修灯人的夜班车，不要战斗」。

<details>
<summary>展开看影片里的五站怎样接起来，含解谜答案</summary>

| 玩家的选择 | 游戏里发生的变化 |
| --- | --- |
| 在记忆城，把仅剩的电留给末班车 | 到了行李房，你要找司机、扳道岔、推车。若把电留给诊所，这里要比对凭据领包。 |
| 把行李车推到接货闸，再到码头问乘客 | 两条船回拍相同，司机能帮你试绳。载人的船绷紧了缆绳，空船的缆绳却垂了下去。 |
| 指定霓虹高架、修灯人和暗号 | 作者从已有的场景与玩法里选出合适的组合，写下巡线员阿蓝等父亲回家的理由，设定广告牌怎样偷听。 |
| 故意先发错一拍 | 一块只记第一遍的广告牌会露馅。若它记住最后一遍，原来的办法就失灵了。 |
| 找车时改道，想给修灯人弹琴 | 在高架问阿蓝就能去小院。跟弹五个音后，可以请她爸爸来坐，也可以开窗轻轻弹。只有邀请他，他才会出现在长凳旁。 |

</details>

[离线对照实验](docs/streaming/README.md#把同一局再玩一次)只改广告牌的一条规则，就能看到同一串动作如何产生两种结果。也可以直接看[四份交稿和操作](docs/streaming/take.json)、[小院交稿和琴谱](docs/streaming/encore.json)或[回放代码](tests/streaming-demo.test.mjs)。

## 如果你也在做游戏

1. **尽早问一句。** 在对话或手记里收下下一站的打算，记录它属于哪一局、哪次选择。[下一站的选择](src/server/upcoming-plans.mjs)
2. **把能提前做的部分交给作者。** 当前关卡照常运行。作者可以挑规则、写人物和场景。哪辆车坐着人，由游戏决定。[作者通道](src/server/host-author.mjs) · [三拍交稿规则](src/server/signal-author.mjs)
3. **等玩家真正做出选择。** 通过检查的草稿可以先备好。当前章有了结果，再确定接入哪条路。玩家改了主意，旧稿不能挤掉新选择。[旅程调度](src/server/journeys.mjs) · [场景接入](src/server/field-author.mjs)
4. **让规则决定后果。** 谁听见了什么、能否放行、走错后怎样挽回，都由游戏根据玩家的实际操作计算。[信号规则](src/world/signal.ts) · [像素场景](src/client/signal-art.ts) · [回归测试](tests/signals.test.mjs)

v0.13.0 的三拍玩法有海港、高架、云海和轨道站四套场景。作者可以重组规则、人物和故事。新的美术体系或全新操作仍需要开发者扩展。准备时间取决于作者、任务和返工情况，未完成时可以继续探索，按 **Esc → 新地图进度** 查看状态。

[从源码运行与验收](docs/development.md) · [回潮码头版本记录](https://github.com/SHIN09-git/riverside-journal-community/releases/tag/v0.13.0) · [v0.12 连续冒险](https://github.com/SHIN09-git/riverside-journal-community/releases/tag/v0.12.0) · [下一阶段开发计划](docs/next-worlds.md)

## 代码与素材许可

项目原创代码采用 MIT，允许商用、修改和分发，需保留版权与许可声明。第三方代码、字体和美术分别遵循各自许可。本游戏的非商业发行使用 Kenmi 的 Cute Fantasy Free、Zerie 的 Soldier 图集和 Cup Nooble 的 Sprout Lands Basic。各素材的作者、用途及许可说明见随包署名文件。[MIT](LICENSE) · [素材与使用条件](docs/玩家包素材署名.txt) · [第三方代码声明](docs/third-party-code/THIRD_PARTY_NOTICES.txt)
