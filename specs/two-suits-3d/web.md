# 好友桌网页构建与弱网更新

手机和电脑用同一份网页。首次打开请等牌桌载入，浏览器在后台准备离线副本。**同一浏览器、同一地址**再次打开时，已经保存的资源可以复用。更换域名、协议或端口会建立独立缓存。若只想下载一个文件玩人机，直接保存[离线样桌](prototype/table.html)即可。

| 访问方式 | 首次成功后 | 断网时 |
| --- | --- | --- |
| HTTPS 或本机 localhost、127.0.0.1 | 支持 Service Worker 且允许存储时，从已装好的版本启动，后台检查更新 | 可从无桌号的根地址重开人机练习 |
| 手机访问局域网 HTTP 地址 | 每次打开校验入口，按内容复用浏览器已缓存的模块 | 无法保证重开网页，麦克风需要 HTTPS |

缓存仅保存页面、游戏代码和声音素材。**好友对局、座位恢复和实时通话仍需联网**。浏览器清理网站数据、回收空间或首次安装未完成时，需要联网重新加载。旧版页面遇到房主的版本校验提示时，请等新版本下载完成再重新打开邀请。更新程序不会自己刷新正在打的牌局。

## 构建与启动

从仓库根目录运行，使用项目指定的 Node.js 和 pnpm 版本。手机浏览器需支持 WebGL 2 和原生 import map。

```sh
pnpm --dir specs/two-suits-3d/prototype install --frozen-lockfile
node specs/two-suits-3d/prototype/web-build.mjs
```

[网页构建脚本](prototype/web-build.mjs)读取 [table.js](prototype/table.js) 和 [table.html.in](prototype/table.html.in)，输出到 `artifacts/two-suits-3d/web/`。将这个目录作为网站根目录即可运行人机桌。需要好友联机时，下面的[打包命令](prototype/pack.mjs)会同时构建网页与[房主服务](prototype/host-cli.js)。同网开桌后，房主先打开终端中的本机邀请页，保持进程运行。

```sh
node specs/two-suits-3d/prototype/pack.mjs
node artifacts/two-suits-3d/host.cjs --lan
```

只改网页构建不会重写[双击版](prototype/build.mjs)。房主服务启动时读入一份构建结果，等牌局结束再重启服务以切换版本。

## 缓存与发布约定

| 路径 | 响应与缓存要求 |
| --- | --- |
| `/`、`/index.html` | 同一份 HTML，`text/html`，`Cache-Control: no-cache`，内容 ETag |
| `/sw.js` | 根作用域的 Service Worker，`text/javascript`，`Cache-Control: no-cache`，内容 ETag |
| `/assets/<模块>.<20 位十六进制摘要>.js` | `text/javascript`，`Cache-Control: public, max-age=31536000, immutable` |
| `/room` | 好友桌 WebSocket，反向代理需转发升级请求，离线缓存不处理 |

[内置服务器](prototype/host.js)支持 gzip、Brotli 和条件请求。自建静态站也可按 `Accept-Encoding` 压缩并设置 `Vary: Accept-Encoding`，解压后的每个字节须与构建结果相同。缺失资源返回 404。发布时先放新模块，再替换入口和 `sw.js`。滚动发布的静态站建议暂时保留旧模块，方便仍在载入旧入口的设备。无需外接 CDN。

1. 构建把 Three.js、物理库、真人报牌、牌桌音效、规则引擎及游戏逻辑分为六个模块。入口用 import map 指向各自的内容地址，附带预载与完整性校验。只改游戏代码时，其他五个文件的地址保持不变。
2. 页面载入后才注册或检查更新。[离线程序](prototype/web-worker.js)优先从旧版本复用同地址模块，再尝试浏览器 HTTP 缓存，缺失时下载。入口和所有模块按完整 SHA-256 校验。出现缺件、断网、内容错误、类型错误或写入失败，安装会终止，原有完整版本继续服务。
3. 全部写入成功后才激活新版本，清理本应用旧缓存。已开的页面沿用已加载的模块，下次打开网页使用新版本。入口带查询参数时仍返回同一份页面，房间信息不写入缓存。

## 复测

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
node specs/two-suits-3d/prototype/check-web.mjs
```

[浏览器测试](prototype/check-web.mjs)在临时目录生成两版真实牌桌，第二版只改业务入口。正常模式用本机 HTTP 服务统计请求，检查首装、二次打开、清空 HTTP 缓存后损坏更新回退、断网开局、增量更新、旧手牌仍能打出九条并应胡、新版离线重开，以及普通 HTTP 入口的 304 与模块复用。

本机 TCP 回环不可用时，可在命令末尾加 `--route`。此模式由 Playwright 提供响应，以不同脚本查询参数触发同作用域的新安装。Chromium 仍实际执行 Service Worker、Cache Storage、离线导航与牌桌交互。拦截请求会禁用普通 HTTP 缓存，所以此模式只验证 HTTP 页面可玩，无法测量普通 HTTP 缓存命中率或原生更新探测。
