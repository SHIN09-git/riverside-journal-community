# 流式游戏开发

**《无名旅人拒绝终章》**　[开始游玩](#把这句话发给你的-agent) · [设计思路](docs/streaming/design.md) · [技术实现](docs/streaming/implementation.md) · [两次实测](docs/streaming/measurements.md) · [English](docs/streaming/en.md)

[![你在玩这一关，AI 在做下一关。点击下载《玩到一半，再做下一关》横版实机影片，3 分 53 秒](docs/streaming/watch.webp)](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-story-zh.mp4)

**[下载正片 · 3:53](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-story-zh.mp4)**　[竖版故事 · 1:15](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-courtyard-zh.mp4)　[原速改道 · 1:36](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-detour-uncut.mp4)　[五站全程 · 5:58](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-five-stops-uncut.mp4)　[两次改道对照 · 1:15](https://github.com/SHIN09-git/riverside-journal-community/releases/download/v0.13.0/riverside-streaming-two-detours-zh.mp4)

**下一关可以等你玩到一半再开始做。** 在手记里写下想去哪儿、想亲手做什么，合上它，接着玩。你的 AI 助手一边读这段旅程，一边用游戏已有的场景和玩法写下一关。准备好以后，再向身边的人问路。

我们把**下一关的制作放进了游戏运行的过程**。AI 可以提前写新场景，玩家仍然可以改道。等这一关有了结果，游戏再核对新内容和这局经历能不能接上。这就是我们说的**流式游戏开发**。

仓库里的单人像素 RPG《无名旅人拒绝终章》是一个可以直接玩的例子。有一回，我们正在高架上找一辆夜班车，忽然想改道。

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

## 玩家还没落闸，下一关能先做吗？

记忆城只剩一路电。玩家答应去行李房找包，却还没决定把电留给诊所还是末班车。等他落闸再动笔，可能来不及。现在就写死列车开走，又可能和他最后的选择冲突。

我们的做法是**提前制作，等事实发生再决定用哪一种玩法**。同一份行李房交稿，游戏先检查验票和推车两条路。等总闸落下，根据这一局的实际结果接入其中一条。再往后走一站，连码头上能帮忙的人也会变。

[![手记里确认一次去向，当前章结算和新关卡准备并行。两边就绪，游戏核对事实、登记、接入。](docs/streaming/handoff.svg)](docs/streaming/implementation.md)

| 想研究什么 | 从这里开始 |
| --- | --- |
| 怎么让下一站值得玩第二次？ | [设计思路](docs/streaming/design.md) · 用一只旅行包、两辆夜班车和一张留给听众的座位，讲清玩家、作者与游戏的分工。 |
| 稿件迟到、玩家改道、断线重开怎么办？ | [架构与开发方法](docs/streaming/implementation.md) · 跟一份交稿走到存档，逐步查看源码、失败用例和新玩法的开发顺序。 |
| 作者要写多久，玩家就要等多久吗？ | [两次实测](docs/streaming/measurements.md) · 两次录制中，操作脚本选通道时，路已分别通了 5.91 秒、10.30 秒。可复算时间线和请求大小。 |

**[在本机复现实验](docs/streaming/implementation.md#先跑一次实验)**，无需模型账号。可以换一次总闸方向，看下一站怎样改变，再拿另一版地图的凭据试一次，看游戏为什么拒绝接入。

v0.13.0 的三拍玩法有海港、高架、云海和轨道站四套场景。作者可以重组规则、人物和故事。新的美术体系或全新操作仍需要开发者扩展。准备时间取决于作者、任务和返工情况，未完成时可以继续探索，按 **Esc → 新地图进度** 查看状态。

[从源码运行与验收](docs/development.md) · [回潮码头版本记录](https://github.com/SHIN09-git/riverside-journal-community/releases/tag/v0.13.0) · [v0.12 连续冒险](https://github.com/SHIN09-git/riverside-journal-community/releases/tag/v0.12.0) · [下一阶段开发计划](docs/next-worlds.md)

## 代码与素材许可

项目原创代码采用 MIT，允许商用、修改和分发，需保留版权与许可声明。第三方代码、字体和美术分别遵循各自许可。本游戏的非商业发行使用 Kenmi 的 Cute Fantasy Free、Zerie 的 Soldier 图集和 Cup Nooble 的 Sprout Lands Basic。各素材的作者、用途及许可说明见随包署名文件。[MIT](LICENSE) · [素材与使用条件](docs/玩家包素材署名.txt) · [第三方代码声明](docs/third-party-code/THIRD_PARTY_NOTICES.txt)
