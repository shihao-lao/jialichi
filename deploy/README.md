# 家里吃 · 阿里云单机部署

## 备案前私有测试

在 Windows 本机的项目根目录运行下面的命令，把示例地址替换为已核对 SSH 指纹并登录过的服务器。适用于新的 Ubuntu x86_64 主机。可加 `-CheckOnly` 仅检查打包清单。

```powershell
powershell.exe -NoProfile -File .\deploy\private.ps1 -Server 192.0.2.1
```

脚本按清单打包后端源码，通过 SSH 上传并校验文件。必要时用 Ubuntu 软件源安装 Docker、Compose 和 Buildx，启用 Docker 开机启动。服务器需能下载 Docker Hub 官方镜像和锁文件中的 npm 依赖。看到 `PRIVATE API READY` 表示接口检查和迁移数量检查通过。未登录访问 `/v1/me` 应返回 401。

如果服务器访问 Docker Hub 超时，可以在本机 Docker Desktop 的 Linux 容器模式下准备离线包，再通过 SSH 上传。首次准备需在本机具备 Node 24 和 PostgreSQL 16 的 Linux amd64 镜像或可下载它们。已生成包时只运行第二条命令。修改后端代码或升级依赖后，需要重新执行第一条。

```powershell
powershell.exe -NoProfile -File .\deploy\private.ps1 -PrepareOffline
powershell.exe -NoProfile -File .\deploy\private.ps1 -Server 192.0.2.1 -Offline
```

离线包在 `work/private-offline.tgz`，旁边的 `.sha256` 文件用于校验。服务器直接导入两个镜像，不从 Docker Hub 拉取，也不在服务器上安装 npm 依赖。仍需已安装 Docker 及相关组件，或能访问 Ubuntu 软件源。离线包是生成时的代码快照，不含数据库数据，重试保留服务器上已有的测试库。

测试环境使用 `/opt/jialichi-private` 和独立的 `jialichi-private_data` 卷。再次执行会保留密码和测试数据、更新代码并自动迁移，仅用于测试数据。不会上传本机 .env，也不会发布小程序。微信登录默认不可用。接口只绑定服务器回环地址，数据库不映射到宿主机。可在本机另开终端运行 `ssh -N -L 127.0.0.1:13409:127.0.0.1:3409 root@192.0.2.1`，保持连接后访问 `http://127.0.0.1:13409/v1/me`。

## 正式环境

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
