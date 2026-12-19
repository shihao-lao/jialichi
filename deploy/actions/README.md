# 后端持续部署

推送 develop 后由 GitHub Actions 执行检查、编译及临时 PostgreSQL 集成测试。通过后在 Linux x86_64 执行器构建 API，只发送压缩后的容器文件系统。SSH 使用固定主机公钥。服务端校验摘要，以固定用户、启动参数和本机 Compose 配置导入镜像，等待健康检查。小程序代码仍需单独上传微信。

## 环境隔离

* develop 只允许 develop 分支。复用 /opt/jialichi-private/.env.private 和 jialichi-private_data，接口只监听服务器 127.0.0.1:3409。只放测试数据。首次运行需要已有 jialichi-db:private-offline 或可拉取 postgres:16-alpine。真实微信登录需要另配测试凭据。
* production 只允许 main 分支。由仓库所有者在 Actions → Backend deployment → Run workflow 选择 main，输入 DEPLOY PRODUCTION。检查通过后在 Review deployments 中确认提交摘要，再批准 production。关闭管理员绕过，允许指定的所有者审核自己发起的运行。推送 main 不发布。
* 正式环境仅升级已安装的 /opt/jialichi，要求 db、web 已启动、.env.prod 已配置、独立数据卷已初始化。升级前检查迁移兼容性并暂停写入。脚本备份数据库后只替换 API。Compose、反向代理、基础设施和启动参数变动需单独审阅并同步，首次安装见 ../README.md。

## 初始化与维护

两个环境分别配置 SSH_HOST、SSH_KEY 和 SSH_KNOWN_HOSTS。每个环境使用不同的无口令 CI 专用 Ed25519 密钥，注释分别为 jlc-actions-develop 和 jlc-actions-production。私钥只交给对应环境的 Secrets，已验证的主机公钥记录写入 SSH_KNOWN_HOSTS。禁止提交真实密钥或部署包。

在可信本机准备 develop.pub、production.pub，将两份公钥及 compose.private.yaml、deploy/init.sql、deploy/actions/{bootstrap,receive}.sh 按目录结构传到服务器私有临时目录。在该目录以 root 执行 bash deploy/actions/bootstrap.sh。只使用已审阅的安装包。公钥绑定 restrict 和固定命令。轮换时删除 authorized_keys 中对应旧公钥，保留其他登录方式。需确保执行器可以访问 SSH，避免无条件放开管理端口。

健康检查失败后先检查容器日志及数据库迁移。各部署目录下 .actions-current 和 .actions-previous 保存最近成功版本与前版镜像名。回退前先核对数据库兼容性，使用同一 Compose 项目和已验证旧镜像重建 API，数据库不会自动降级。定期检查 docker system df 和备份空间，保留可回退版本。禁止清卷。
