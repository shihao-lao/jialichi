# 官网和 API 持续部署

推送 develop 后由 GitHub Actions 执行检查、编译及临时 PostgreSQL 集成测试。通过后构建 API，通过校验主机公钥的 SSH 发送编译结果、迁移文件、依赖锁、官网静态资源和反馈服务。服务器校验摘要和文件清单，复用离线镜像，备份测试库后更新 API 和官网。小程序代码仍需单独上传微信。

## 查看测试版

在自己的电脑上运行以下命令并保持窗口打开。将 SSH 登录名和地址换成有权限的账号，不能使用 Actions 受限密钥。

```sh
ssh -N -L 127.0.0.1:18763:127.0.0.1:18763 -L 127.0.0.1:3409:127.0.0.1:3409 admin@your-server
```

浏览器打开 http://127.0.0.1:18763/ ，使用相同地址的 /guide/ 和 /feedback/。反馈写入独立的 /var/lib/jlc-test-inbox/inbox.sqlite3。/version.txt 应与本次 Actions 的提交一致。http://127.0.0.1:3409/ready 验证 API 连接测试数据库。测试站同时代理 /v1/*。不需要开放公网端口。

## 环境隔离

* develop 只允许 develop 分支。复用 /opt/jialichi-private/.env.private 和 jialichi-private_data，接口只监听服务器 127.0.0.1:3409。只放测试数据。真实微信登录需要另配测试凭据。
* production 只允许 main 分支。由仓库所有者在 Actions → Backend deployment → Run workflow 选择 main，输入 DEPLOY PRODUCTION。检查通过后在 Review deployments 中确认提交摘要，再批准 production。关闭管理员绕过，允许指定的所有者审核自己发起的运行。推送 main 不发布。
* 正式环境仅升级已安装的 /opt/jialichi，要求 db、web 已启动、.env.prod 已配置、独立数据卷已初始化。升级前检查迁移兼容性并暂停写入。脚本备份数据库后只替换 API。Compose、反向代理、基础设施和启动参数变动需单独审阅并同步，首次安装见 ../README.md。

## 初始化与维护

完成下方 bootstrap 后，测试机还需准备 Caddy、Python 3、curl、systemd，以及 jialichi-db:private-offline 和 jialichi-api:private-offline。API 基础镜像需使用仓库 Dockerfile 对应的 Node、依赖和启动配置。在审核过的 deploy/actions 目录执行 sudo bash install-preview.sh，仅更新测试入口和独立预览服务。服务器脚本不会被推送自动覆盖。变更依赖时须同步更新离线镜像并核对 install-preview.sh 固定的 package-lock.json SHA-256，重新安装测试入口。旧镜像中自带的编译文件和迁移文件必须仍存在于新包内，删除时须先刷新基础镜像并同步 develop.sh 清单。

测试环境保存最近一次升级前的 .before-deploy.dump 和 .site-previous。检查失败会尝试切回旧服务，数据库迁移不会自动撤销。定期核对 /srv/jlc-preview/build.* 和 jlc-develop 镜像占用，保留当前和可回退版本。正式官网不参与此工作流。

两个环境分别配置 SSH_HOST、SSH_KEY 和 SSH_KNOWN_HOSTS。每个环境使用不同的无口令 CI 专用 Ed25519 密钥，注释分别为 jlc-actions-develop 和 jlc-actions-production。私钥只交给对应环境的 Secrets，已验证的主机公钥记录写入 SSH_KNOWN_HOSTS。禁止提交真实密钥或部署包。

在可信本机准备 develop.pub、production.pub，将两份公钥及 compose.private.yaml、deploy/init.sql、deploy/actions/{bootstrap,receive}.sh 按目录结构传到服务器私有临时目录。在该目录以 root 执行 bash deploy/actions/bootstrap.sh。只使用已审阅的安装包。公钥绑定 restrict 和固定命令。轮换时删除 authorized_keys 中对应旧公钥，保留其他登录方式。需确保执行器可以访问 SSH，避免无条件放开管理端口。

健康检查失败后先检查容器日志及数据库迁移。各部署目录下 .actions-current 和 .actions-previous 保存最近成功版本与前版镜像名。回退前先核对数据库兼容性，使用同一 Compose 项目和已验证旧镜像重建 API，数据库不会自动降级。定期检查 docker system df 和备份空间，保留可回退版本。禁止清卷。
