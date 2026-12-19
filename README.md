# 家里吃

双击「预览.html」，用浏览器体验。无需安装依赖。微信开发者工具可导入本目录，选择测试号，源码位于 mini/。

1. 微信本机演示和网页共用九道带图示例菜，首次使用时提供当日三餐点单。联网新家庭菜单默认为空。演示默认是大厨，进入「厨房」点击「上传菜品」，填写菜名和分类，可选图片，保存并上架。
2. 进入家庭切换为小满，选择已上架的菜并提交。换成阿禾可再点一次。
3. 切换大厨，在餐桌查看两人的汇总和留言。点击菜品可取消采纳，再确认菜单，最后点击开饭啦。
4. 如果想吃菜单外的菜，家人点「提个意向」。大厨在厨房选择「采纳并编辑」或「暂不安排」。只有大厨保存上架后家人才能点该菜，意向不自动转订单。已有家庭保留原数据。

每个身份每轮保留一份点单，重复提交会覆盖自己的选择。订单记录提交时的菜名。新家庭默认使用大厨身份。

## 加菜、新一轮与预约

- 在「点菜」或「首页」切换今天、明天预约，再选早餐、午餐或晚餐。预约按北京时间保存，明天可提前确认，到用餐当天才能开饭。
- 大厨在「首页」点击「重新开放点单」，可在准备中或已开饭时取消确认，保留本轮点单和留言。调整完成后再次确认。
- 已开饭后还可「开启新一轮」，原轮次变为只读，家庭菜单仍可点。点「查看前几轮记录」查看本日同餐的历史，普通家人只看到最终菜名及本人点单。
- 联网版需先升级服务端。006.sql 保留旧餐次 ID 并标记为第 1 轮，007.sql 限制一个账号同时只加入一个家庭。升级前先核查多家庭成员，见 [部署说明](deploy/README.md)。

默认演示模式为单设备原型，同一家庭内可切换体验身份。浏览器与微信缓存互相独立。联网模式另见下文。请使用演示数据。

## 开发

- mini/pages 下分为 menu、table、kitchen 和 family。demo.js 管理演示模式，online.js 调用联网服务，共用 mini/app.wxss。
- node tools/art.js 重新生成内置 SVG 插画。
- node tools/preview.js 将小程序页面模板、菜图、公共样式和本地业务逻辑打包到预览.html。浏览器适配仅覆盖当前使用的部分小程序语法。
- 创建 work 目录后运行 node tools/test.js，使用干净浏览器环境打开 work/test.html，标题 PASS 表示演示流程通过。

## 阶段 A
使用 Node 24，npm ci 安装，npm run check 检查，npm run preview 生成浏览器演示和 work/test.html（先创建 work 目录）。浏览器预览只验证本地逻辑。微信开发者工具导入项目根目录，打开自动化端口 19427 后可运行 node tools/smoke.js。开发工具未加载基础库时无法执行自动化。

## 阶段 B–F · 联网版与测试

每个账号同时只能属于一个家庭。退出后可重新创建或加入家庭，管理员退出前需转让管理权。创建或加入成功后，其余待审批申请自动失效。

联网模式提供微信登录、家庭审核、厨师权限、私有图片、餐桌轮询及点单确认。图片暂存 PostgreSQL，未接入外部对象存储。微信请求更新操作使用 POST 加 X-Jlc-Action: update 映射为 PATCH。体验包构建、验收、备份与回退见 RELEASE.md。

开发环境在根目录新建 .env，填写 DB_PASSWORD、DATABASE_URL（postgres://postgres:密码@127.0.0.1:55439/jialichi）、WX_APP_ID、WX_SECRET。仅用随机字母数字作本地数据库密码。docker compose up -d 后运行 npm run build 和 npm start。启动自动迁移，默认监听 127.0.0.1:3409。
将 mini/config.js 的 baseUrl 设为后端 HTTPS 地址（不含 /v1），项目配置中使用对应 AppID。空地址仅供本地演示。真实密钥仅放服务端。测试可用 PowerShell 设置 $env:TEST_DB='1' 后 npm run integration，测试在独立临时 schema 运行，使用注入的虚构微信身份，不开放模拟登录路由。

### 本机菜图

演示版图片位于 `mini/assets/dishes/`。旧版网页的图片地址会在首次打开时转换。演示模式无需连接数据库。

本地联网开发时，先完成构建和数据库初始化，再在 PowerShell 运行 `$env:TEST_DB='1'` 和 `node --env-file=.env tools/import-menu.js "家庭名"`。导入只针对本机开发库或测试库中名称唯一的指定家庭，将九道预览菜和旧版十二道示例菜的图片写入 PostgreSQL 的 `assets.image` 并关联 `dishes.asset`。同名菜有图则跳过，无图则补图，重名有歧义则跳过。不会导入模拟订单。

### 本机验收

测试仅接受回环地址 127.0.0.1 或 localhost，使用端口 55439 的 jialichi 开发库，或指定端口的 jialichi_test 独立库。连接串禁止附加查询参数。不使用线上数据库或到线上库的端口转发。

```powershell
docker compose up -d db
npm run check
$env:TEST_DB='1'
npm run integration
node --env-file=.env tools/three-users.js
npm run rehearse
Remove-Item Env:TEST_DB
```

`rehearse` 需要本地 Git 历史中有 675bd1a。脚本在 work 临时目录编译旧版，在隔离 schema 里验证旧版点单、新版确认、回退开饭与再升级。不会切换工作分支。

微信模拟器验证前先重新编译。设置 `$env:WX_AUTO_PORT='19427'` 后依次执行 `node tools/smoke.js` 和 `node tools/order-flow.js`。截图不可用时可设 `$env:WX_NO_SHOTS='1'` 单独检查页面。真实账号分享和跨设备验收见 [RELEASE.md](RELEASE.md)。
