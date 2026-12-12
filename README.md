# 家里吃

双击「预览.html」，用浏览器体验。无需安装依赖。微信开发者工具可导入本目录，选择测试号，源码位于 mini/。

1. 新家庭菜单为空。演示默认是大厨，点击「去厨房上传菜品」，填写菜名和分类，可选图片，保存并上架。
2. 进入家庭切换为小满，选择已上架的菜并提交。换成阿禾可再点一次。
3. 切换大厨，在餐桌查看两人的汇总和留言。点击菜品可取消采纳，再确认菜单，最后点击开饭啦。
4. 如果想吃菜单外的菜，家人点「提个意向」。大厨在厨房选择「采纳并编辑」或「暂不安排」。只有大厨保存上架后家人才能点该菜，意向不自动转订单。已有家庭保留原数据。

每个身份每天每餐保留一份点单，重复提交会覆盖自己的选择。订单记录提交时的菜名。新家庭默认使用大厨身份。

默认演示模式为单设备原型，家庭分开存放，身份可自由切换。浏览器与微信缓存互相独立。联网模式另见下文。请使用演示数据。

## 开发

- mini/pages 下分为 menu、table、kitchen 和 family。demo.js 管理演示模式，online.js 调用联网服务，共用 mini/app.wxss。
- node tools/art.js 重新生成内置 SVG 插画。
- node tools/preview.js 将固定演示模板、公共样式和本地业务逻辑打包到预览.html。浏览器适配仅覆盖当前使用的部分小程序语法。
- 创建 work 目录后运行 node tools/test.js，使用干净浏览器环境打开 work/test.html，标题 PASS 表示演示流程通过。

## 阶段 A
使用 Node 24，npm ci 安装，npm run check 检查，npm run preview 生成浏览器演示和 work/test.html（先创建 work 目录）。浏览器模板固定为原型，只验证本地逻辑。微信开发者工具导入项目根目录，打开自动化端口 19427 后可运行 node tools/smoke.js。开发工具未加载基础库时无法执行自动化。

## 阶段 B–F · 联网版与测试

联网模式提供微信登录、家庭审核、厨师权限、私有图片、餐桌轮询及点单确认。图片暂存 PostgreSQL，未接入外部对象存储。微信请求更新操作使用 POST 加 X-Jlc-Action: update 映射为 PATCH。体验包构建、验收、备份与回退见 RELEASE.md。

开发环境在根目录新建 .env，填写 DB_PASSWORD、DATABASE_URL（postgres://postgres:密码@127.0.0.1:55439/jialichi）、WX_APP_ID、WX_SECRET。仅用随机字母数字作本地数据库密码。docker compose up -d 后运行 npm run build 和 npm start。启动自动迁移，默认监听 127.0.0.1:3409。
将 mini/config.js 的 baseUrl 设为后端 HTTPS 地址（不含 /v1），项目配置中使用对应 AppID。空地址仅供本地演示。真实密钥仅放服务端。测试可用 PowerShell 设置 $env:TEST_DB='1' 后 npm run integration，测试在独立临时 schema 运行，使用注入的虚构微信身份，不开放模拟登录路由。
