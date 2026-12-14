# 家里吃 · 阿里云单机部署

适用新购 Ubuntu 24.04 x86_64 主机，预装 Docker Engine 和 Compose v2 或更高版本。服务器仅运行接口、PostgreSQL 和 Caddy。微信小程序单独上传。生产库从空库开始，本机演示和已有数据库均不导入。如有旧线上库，暂停首次安装，先核对来源、备份与迁移方案。

## 首次部署

1. 将已完成备案的 API 域名解析到公网 IP。开放 TCP 80、443，SSH 仅允许管理 IP，关闭其他公网端口。确认主机时间正确、端口空闲。部署包解压至 /opt/jialichi。后续升级保留该路径下的配置和备份。
2. 在服务器项目根目录执行以下命令，仅首次生成。将空值填入受控文件，API_DOMAIN 只写域名。微信密钥只在服务端保存。

```sh
umask 077
(
  set -Ce
  {
    echo "PG_ADMIN_PASSWORD=$(openssl rand -hex 32)"
    echo "DB_PASSWORD=$(openssl rand -hex 32)"
    printf 'API_DOMAIN=\nWX_APP_ID=\nWX_SECRET=\n'
  } > .env.prod
)
```

3. 确认是新主机，创建专用卷后部署。已有卷应先核对，禁止清卷重装。普通开发命令 docker compose up 不适用于生产。

```sh
docker volume create jialichi_production_data
sh deploy/ops.sh install
```

4. 从外网请求 https://你的域名/v1/me，核对证书、HTTP 401 和 JSON 请求编号。核对正式微信后台 request 合法域名、隐私说明及备案状态。在开发机配置 WX_APP_ID 和 API_URL（含 https 前缀，无路径），执行 node tools/release.js，导入输出目录，核对 AppID。不要上传根目录或预览文件。先在独立体验环境用两台真机验收登录、家庭隔离、分享、图片、点单和撤权，再安排正式发布。

## 备份与升级

007 迁移要求每个账号只属于一个家庭。升级脚本会在备份后、替换 API 前检查是否存在多家庭账号。如有冲突，保留旧服务与备份，联系相关成员确认保留哪一家，并先转让需要退出家庭的管理权。脚本不会替用户删除任何成员。数据库约束仍会拦截检查后新增的冲突，升级期间应暂停写入。

在服务器配置每日备份并检查执行结果，例如在有 Docker 权限的部署账户 crontab 中添加以下一行。备份含用户身份、会话及图片，限制访问，加密复制到异地，监控剩余空间。上线前验证异地恢复，按约定保留周期清理。

```cron
15 3 * * * cd /opt/jialichi && /bin/sh deploy/ops.sh backup
```

升级前保留旧部署包，确认迁移向后兼容，在维护窗口执行 sh deploy/ops.sh upgrade。脚本自动备份并检查归档目录，完整恢复需单独验证。可用以下命令在独立新库恢复，先确认磁盘空间，替换文件名。若同名库存在，第一步失败即停止。

```sh
dc() { docker compose --env-file .env.prod -f compose.prod.yaml "$@"; }
dc exec -T db createdb -U postgres jlc_restore_check &&
dc exec -T db pg_restore --exit-on-error -U postgres -d jlc_restore_check < backups/文件名.dump &&
dc exec -T db psql -U postgres -d jlc_restore_check -c 'select name from migrations order by name; select count(*) from families; select count(*) from orders; select count(*) from assets;'
```

核对恢复库与备份时记录的数量。若发现越权、丢单或持续错误，先用 dc stop web api 停写，保留当前库和日志。数据库兼容时重新构建旧版本并启动。需要恢复时先对账备份之后的新增数据，再安排切换，禁止直接覆盖原库。单机不提供高可用，主机故障依赖异地备份。
