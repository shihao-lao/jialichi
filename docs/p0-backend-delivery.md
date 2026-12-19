# V1 后端交付记录

1. 登录沿用 OpenID 唯一约束、随机业务令牌及摘要存储，新增上游错误分类、8 秒超时、限流、过期清理和 AppID 绑定。修改 server/src 下 api.ts、auth.ts、db.ts、main.ts、server/migrations/008.sql、tests/api.test.js。微信错误参照[官方登录接口](https://developers.weixin.qq.com/miniprogram/dev/server/API/user-login/api_code2session.html)，40163 为兼容处理。前端按 [接口文档](p0-api-contract.md) 处理登录和七天会话，退出影响全部设备。
2. 修改正式与私有 Compose、deploy/Caddyfile、deploy/ops.sh、两份环境示例和 tools/rehearse-api.js、tools/rehearse-db.sh。上线、迁移、回退和外部凭据见[部署清单](production-deployment-checklist.md)。未公开部署。
3. [数据清单](privacy-data-inventory.md) 供产品和前端核对。注销、共享内容归属、历史匿名化、保留期限及备份处理待决策。未执行账号销毁。
4. 本机虚构身份和隔离 PostgreSQL 验证。构建、Compose 配置、API 和数据库健康、三人脚本、006 到 008 再回退及重升级、007 冲突阻断、备份恢复通过。备案后仍须真机测试微信、HTTPS、分享与双端同步。
