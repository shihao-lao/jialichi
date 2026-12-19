# 家里吃 V1.0 前端交付记录

## 本次范围
- P0-01 已接入现有 wx.login 和服务端登录流程，用户点击后才首次登录。已有凭证通过 /me 验证。邀请随登录路由传递，隐私页用页面栈返回。401 合并恢复一次，重放保留请求号，退出二次确认并清理会话、草稿和轮询。没有要求头像、手机号或微信昵称。
- P0-02 根目录默认本机演示，npm run preview 生成旧浏览器原型。Node 24 下分别配置 WX_APP_ID、API_URL 后使用 npm run release -- development、npm run release -- trial（默认）、npm run release -- production。开发支持回环 HTTP 端口，体验与生产要求 HTTPS 域名且无路径。联调脚本 prepare 单独输出 development 目录，不得提交微信。构建只检查 AppID 格式及常见占位符，归属和可用性由平台核实。白名单复制，检查后才更名，失败清理临时目录。没有上传。
- P0-03 新增 pages/privacy，登录页、家庭页、选图表单均可访问。选图时才请求微信默认隐私授权，不注册自定义 onNeedPrivacyAuthorization，也不重复使用 agreePrivacyAuthorization 或 getPrivacySetting 弹窗。拒绝、取消、压缩失败保留表单。上传失败可重试或移除图片后保存。清理缓存仅针对联网业务数据，保留登录。账号删除待后端和产品确认，见 p0-client-requirements.md。

## 文件
- mini/app.json、mini/config.js、mini/components/{footer,members}.wxml
- mini/pages/{login,online,page}.js、mini/pages/{login,family}.wxml、mini/pages/privacy.{js,json,wxml,wxss}
- mini/services/{api,dishes,photo}.js、package.json、tools/{release,wx-trial}.js
- tests/{navigation,photo,release}.test.js、docs/p0-client-requirements.md、本文

## 验证
- npm test 本地 35 项，34 通过、1 项数据库集成跳过。包含模拟微信登录、重复点击、邀请跨隐私页返回、退出取消及重登、迟到 401、网络恢复、拒绝及取消选图、压缩失败、虚构配置的开发和发布包、非法配置及失败清理。未使用真实微信凭证。
- npm run preview 成功生成原型。npm run check 的 ESLint 通过，Prettier 在并行修改的 tests/api.test.js 和 tools/rehearse-api.js 报告格式问题，未覆盖他人文件。
- 微信开发者工具初次连接失败，沙箱外重试 19427 成功。基础库 3.18.1，WX_NO_SHOTS=1 运行 tools/smoke.js，本机演示的 menu、table、kitchen、family 四页启动通过。未截图，登录和隐私授权仅做本地模拟测试，未做真机验证。

## 微信公众平台及上线前待办
核实备案、主体、真实 AppID 和服务端密钥配对、HTTPS 证书及 request 合法域名。按下文核对公众平台隐私保护指引、图片用途、联系方式、删除渠道和未成年人规则。未配置或提交平台指引。隐私接口基础库 2.32.3 起，选图 2.10.0 起。缺少授权能力时提示升级，可继续无图保存。

- 官方参考 [登录](https://developers.weixin.qq.com/miniprogram/dev/api/open-api/login/wx.login.html)、[隐私授权](https://developers.weixin.qq.com/miniprogram/dev/api/open-api/privacy/wx.requirePrivacyAuthorize.html)、[平台指引](https://developers.weixin.qq.com/miniprogram/dev/api/open-api/privacy/wx.openPrivacyContract.html)、[选图](https://developers.weixin.qq.com/miniprogram/dev/api/media/video/wx.chooseMedia.html)。
- 真机验收需覆盖首次和过期登录、跨设备注销、邀请分享及审批、单家庭冲突、相机和相册权限、授权撤回、图片上传失败重试、无图保存、反馈、弱网和安全区。真实凭证和备案未验证。

## 隐私保护指引草稿

家里吃用户隐私保护指引
上线前草稿，部分信息待产品确认。你可以先阅读，再决定是否使用。
### 一、我们如何收集和使用您的信息
微信登录时，服务器用临时登录码换取小程序用户标识，识别账号。你设置的昵称用于区分家人。家庭名称、邀请、申请和成员关系用于入家审核及权限管理。菜品图片用于展示菜单，点单记录用于备餐和查看历史，留言用于说明口味，想吃意向用于建议新菜。
### 二、我们申请的设备权限
只有点击选图时才会调用微信选图或拍照功能。拒绝或取消仍可无图保存。登录不要求头像、微信昵称或手机号。我们不申请通讯录、精确位置或身份证信息。
### 三、家庭成员之间的信息可见范围
家人能看到成员昵称、上架菜品和最终菜单。本人和本家大厨（含管理员）可查看个人点单、留言和意向。管理员可查看入家申请。有效邀请的接收者可查看家庭名称，请谨慎分享。
### 四、信息存储和保护方式
联网数据及图片保存在服务端数据库。正式版本通过 HTTPS 通信，服务端校验成员权限。本机保存登录凭证以恢复会话，未提交草稿暂存在运行内存。服务器具体所在地待产品确认。
### 五、信息保存期限
当前登录会话有效期为七天。退出登录不会删除家庭、菜单和历史记录。其他数据、日志及备份的具体保存期限待产品确认。
### 六、用户如何管理个人信息
在家庭页可修改昵称、清理本机草稿或退出登录。退出家庭会解除成员关系，管理员需先转让管理权。点单截止前可修改或撤回自己的点单。
### 七、用户如何撤回授权
可在微信小程序右上角菜单的设置中管理已开放的权限，也可在手机系统设置中关闭微信相机或相册权限。关闭权限会影响后续选图，不会删除已上传图片。
### 八、用户如何申请删除个人信息
目前没有自助注销或删除账号功能。可通过微信反馈提出咨询，请勿提交登录凭证。正式受理渠道、身份核验、删除范围和处理时间待产品确认。
### 九、未成年人个人信息保护
请未成年人在监护人指导下阅读和使用。请勿在图片或留言中透露儿童身份、学校或住址。监护人申请处理信息的具体流程待产品确认。
### 十、指引更新与联系方式
可从登录页和家庭页查看本指引。运营主体、联系方式、生效日期和重大变更通知方式待产品确认。
查看微信平台隐私保护指引
用户反馈
