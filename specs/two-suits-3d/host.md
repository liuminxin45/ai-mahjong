# 四人好友桌

你的电脑开着就能当牌桌。第一位入座的人选局数和换三张，等朋友坐好再点开局。缺几个人就补几位电脑。可以只有电脑当服务器，四个人都用手机玩。

## Windows 上怎么开

1. 在构建输出目录 `artifacts/two-suits-3d` 双击 **开局域网桌.cmd**。有外地朋友就改用 **开公网桌.cmd**，同一个窗口同时提供两种入口。两个脚本选一个就够了。
2. 浏览器会打开仅本机可见的邀请页。电脑也要打牌，先点「在电脑上入桌」。手机横屏扫二维码。一个人只开一个页面。入桌后选空闲角色，灰色名字表示已经有人选了。
3. **同一 Wi-Fi** 的朋友扫局域网码。不依赖外网。多个网卡会有多个码，选与手机同网的地址。也可在支持多播域名的设备访问 `http://majiang.local:39272`，点「好友桌」填邀请页上的桌号。不要把仅本机可见的邀请页地址或 127.0.0.1 发给朋友。
4. **外地或用手机流量** 的朋友打开「外地朋友」下面的 HTTPS 链接。临时入口由房主电脑主动建立，不要求家里有公网 IP 或在路由器配置端口。只把带桌号的链接发给本桌朋友。
5. 打完点「回到开桌」。电脑开桌窗口保持运行，可以接着玩。关窗口会结束这张桌和内存中的成绩。需要保留成绩请先截图。

| 朋友所在网络 | 谁走哪条路 |
| --- | --- |
| 全都在房主同一网络 | 四人都用局域网。房主电脑可直接进本机地址 |
| 两人或三人和电脑同网 | 同网的人扫局域网码，其他人用公网链接 |
| 两边各两人 | 电脑所在一边用局域网码，另一边共同用公网链接 |
| 四个人都不在电脑旁 | 四人都开同一条公网链接，电脑保持开机且不睡眠 |

所有牌局指令都到同一台电脑裁决。公网入口代理网页和小消息，朋友所在的第二个局域网不会自行选出第二台房主机。各端在本地渲染牌和角色。系统广播 DNS-SD 服务 `_mahjong._tcp.local` 和 `majiang.local`，广播里不含桌号。普通网页无法像原生应用那样直接浏览 UDP 多播服务，路由器隔离或系统不解析时优先扫码。浏览器能力边界参见 [Chrome Direct Sockets](https://developer.chrome.com/docs/iwa/direct-sockets) 和 [本地网络访问说明](https://developer.chrome.com/blog/local-network-access)。

## 公网和语音的取舍

公网按钮使用 [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)。它给测试用的临时域名，无需账号或自购域名，服务没有在线率保证。流量经过第三方隧道，链路绕行可能增加延迟。局域网打牌和离线练习独立可用。反复新开临时隧道会变更域名，浏览器要重新缓存。常一起打可以保持房主程序开着。如果已有可访问的 HTTPS 反向代理，指向同一端口，支持 `/room` 的 WebSocket Upgrade，设 `TABLE_PUBLIC_URL` 为网站根地址，用局域网启动方式即可省去临时隧道。

- 公网按钮优先使用 `host.cjs` 旁的 `cloudflared.exe`。换到其他电脑时，可从 [官方 Windows 下载页](https://developers.cloudflare.com/tunnel/downloads/) 取对应架构，或设置 `CLOUDFLARED` 指向本机已有程序。手机不需要安装客户端。只开局域网不需要该工具。
- 想说话的双方各点一次麦克风。手机通常需要 HTTPS，纯局域网 HTTP 地址只能打牌和听游戏报牌。想用语音的手机可在开局前直接用 HTTPS 邀请进入，这时牌局也经公网入口。见 [MDN 麦克风权限](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)。
- 真人音频用 WebRTC 逐对连接，房主只转发协商消息。开麦后默认尝试 STUN 探测，未配置付费中继。部分网络无法直连时，牌局仍能继续，语音可能不通。可按需用环境变量 `TABLE_ICE` 提供自己的 ICE 服务器 JSON 数组，`[]` 仅使用本地候选。见 [WebRTC 中继](https://webrtc.org/getting-started/turn-server)。
- 局域网 HTTP 用于可信的家庭网络。只在需要的网络上放行牌桌端口，不向公网直接开放未加密的 HTTP。开局后席位固定。连接中断时保留原标签页，自动重连到本席，超过 90 秒由电脑暂代，回来后接手尚未操作的部分。座位保存在本标签页会话里，换浏览器、换域名或关掉原标签页可能无法恢复。语音断开会释放麦克风，回桌后重新点开。

## 从代码构建

只需在房主机上准备 Node.js 和 pnpm。先在仓库根目录运行下列命令，Windows 构建会同时生成两个启动脚本。

```sh
pnpm --dir specs/two-suits-3d/prototype install --frozen-lockfile
node specs/two-suits-3d/prototype/pack.mjs
```

其他系统可运行 `node artifacts/two-suits-3d/host.cjs --lan`，需要临时公网入口再加 `--public`。不带两个参数时只监听本机。默认端口 39272 可通过 `TABLE_PORT` 修改。多个网卡时可用 `TABLE_IP` 指定优先展示和广播的局域网 IPv4 地址。入口与语音之外不依赖原有 Edge 服务。参见[增量更新与回归](web.md)和[电脑策略对照](prototype/bots.md)。
