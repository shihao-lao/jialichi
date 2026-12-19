# V1 单机上线清单

- [ ] 微信小程序经 HTTPS 到 Caddy，仅 /v1/* 转发到 API。API 从独立内部网络访问 PostgreSQL 16。禁止映射数据库或 API 端口，TRUST_CADDY 仅对该拓扑开启。私有环境见 deploy/README.md，使用独立卷与 .env.private，不配置真实微信时仅验证服务。
- [ ] 备案后核对域名、DNS、公网入口、安全组、证书、微信合法域名及平台隐私指引。仅开放 80/443，管理入口限来源。不要用测试卷或测试账号。
- [ ] 参照 deploy/README.md 生成根目录 .env.prod，权限 600，字段见 deploy/production.env.example。两个密码分开生成随机十六进制值。API_DOMAIN 只填域名。核实 WX_APP_ID 与存量用户所属小程序一致，WX_SECRET 仅留服务端。首次 008 部署绑定当前 AppID 摘要，旧库本身无法证明原 AppID，之后不匹配会中止。不得直接改绑定绕过检查。
- [ ] 运行 sh deploy/ops.sh check 检查 Compose 插值。新装核对空卷 jialichi_production_data 后用 install。升级先保留旧包、暂停写入，用 upgrade 自动备份、检查 007 冲突及启动时事务迁移。发现多家庭停止并由用户确认归属，禁止直接删除。008 添加绑定表与会话索引。
- [ ] 用 status 查看健康状态，logs 查看 API 日志，start 启动既有容器。内部 /health、/ready 均应 200，公网 /v1/me 无凭据应 401。验证真实换码、会话恢复、图片与撤权。发布端单独设置 API_URL 和 WX_APP_ID，按 RELEASE.md 双机验收。
- [ ] 故障先停写并 backup。仅已验证数据库兼容时，在原项目目录换回兼容代码，保留新版运维脚本及配置，执行 CONFIRM_COMPATIBLE=yes sh deploy/ops.sh rollback。仅重新构建 API，不降级数据库。旧版不校验 AppID，必须人工核实。恢复数据只允许先还原到独立新库，核对增量、权限和快照后另行授权切换。备份调度及告警留待 P1。
