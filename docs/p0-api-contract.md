# 家里吃 P0 联调契约

2026-12-24 · 路径前缀 /v1，以下 F 代表 /families/{familyId}。示例里的短 ID 代表 UUID。除登录外发送 Authorization: Bearer <session>。微信端可继续用 POST 加 X-Jlc-Action: update 代替 PATCH。

<a id="release"></a>

## 9.3 个人记录与家庭扩展

本地候选已通过 PostgreSQL 16 接口测试，远端尚未交付。以下为完整路径。登录后带 Authorization 和独立 X-Request-Id，写请求 Content-Type 为 application/json。超时按原路径、方法、请求号与原始字节重试。只从会话认人，日记不传 uid、familyId、查询参数或额外字段。无家庭、待审、换家均可读写。

- GET /v1/me/diary/2026-12-01/2026-12-24 使用北京时间 YYYY-MM-DD，包含首尾，最多 31 天，截止今天。slot 0/1/2 表示早午晚。updatedAt 为 Unix 毫秒。无记录不返回，删除项只留版本。近七天取今天及前六天，客户端跳过删除项，按餐去重统计，长辈偏好按账号留本机。

```json
{"data":{"today":"2026-12-24","entries":[{"date":"2026-12-23","slot":0,"foods":["白粥","鸡蛋"],"feeling":"","version":1,"updatedAt":1797984000000},{"date":"2026-12-23","slot":1,"version":2,"deleted":true}]},"requestId":"read-1"}
```

- PUT /v1/me/diary/2026-12-23/0 全量保存。foods 原数组 1–20 项，每项去首尾空白后 1–32 个 UTF-16 单元，精确同名保留首项。feeling 可省略或传空串清除，去首尾空白后最多 200 个 UTF-16 单元。仅保存本人主动选择或输入的文字。首次 version 为 0，后续用最近读取的整数版本。

```json
{"foods":["白粥","鸡蛋"],"feeling":"","version":0}
```
```json
{"data":{"date":"2026-12-23","slot":0,"version":1,"updatedAt":1797984000000},"requestId":"save-1"}
```

- DELETE /v1/me/diary/2026-12-23/0 二次确认后发 JSON 请求体。重新记录用删除后的版本。所有写成功后重新 GET，重放回执仅说明原操作成功。

```json
{"version":1}
```
```json
{"data":{"date":"2026-12-23","slot":0,"version":2,"deleted":true},"requestId":"delete-1"}
```

日期非法、未来、范围或字段错误返回 422 INVALID_INPUT。同号改内容为 409 REQUEST_MISMATCH。版本过期或删除缺失项时保留输入，重新拉取让本人核对，禁止自动覆盖。

```json
{"code":409,"errorCode":"DIARY_CONFLICT","message":"记录已变化，请刷新后核对","requestId":"save-2"}
```

- GET /v1/families/{familyId}/wishes 原列表项增加 dishId，例如 `{"id":"w","name":"汤","note":"","author":"小满","state":"published","live":true,"dishId":"d"}`。只对本家已采纳且上架的关联菜给 ID。null 或旧版缺字段时回菜单，禁止按菜名匹配或自动下单。
- POST /v1/families/{familyId}/close-empty 唯一管理员二次确认后发 `{}`，成功 `{"data":{"closed":true},"requestId":"close-1"}`。仅空轮询、邀请或申请允许关闭，原链接失效。403 ROLE_FORBIDDEN 表示非管理员。409 FAMILY_NOT_EMPTY 请转让或申请人工处理。丢响应或原家庭 404 先查 /me，禁止替换为新家庭 ID 重放。

## 首次进入

1. POST /sessions 提交 `{"code":"微信临时码","name":"小满"}`，name 可省略。返回 data 中的 token、uid，会话有效期 7 天。DELETE /sessions 注销当前用户全部会话。邀请参数由客户端跨登录保留，登录本身不入家。
2. GET /me 读取同一数据库快照。原有 uid、name、homes 保留，新增 hasPending 和 applications，只返回本人申请。serverTime 是数据库 Unix 时间戳（毫秒，例如 1797177600000），用于校准手机时钟并按北京时间选择餐次。旧接口缺少该字段时沿用手机时间。没有用户 ID 查询参数。先检查邀请入口，否则有 homes 进入家庭，无家庭且 hasPending 展示等待页，其余显示创建或接受邀请。权限丢失后清理旧家庭视图并重查。
3. 迁移 007 限制每人同时最多一个家庭，homes 保持数组。旧环境如有多条，按 id 区分，不能合并权限。plan.md T03 的多家庭前提已被单家庭规则替代，现验证跨家拒绝和离家后换家。升级旧库前先核对重复 uid，不能自动删除成员。
4. POST /families 提交 `{"name":"家里吃"}` 返回 id、name，创建者为 admin。建家或加入后其他待审申请失效。PATCH /me 修改 name。GET F 返回 id、role。homes 每项包含 hasDishes（含下架）、hasLiveDishes、hasOtherMembers、memberCount、memberLimit、canInvite。仅未满员时 admin 和 chef 可邀请，只有 admin 能审批和分配角色。

```json
{"requestId":"r1","data":{"uid":"u","name":"小满","homes":[],"hasPending":true,"applications":[{"id":"j","familyId":"f","name":"晚饭","state":"pending","canApply":false}]}}
```
```json
{"requestId":"r2","data":{"uid":"u","name":"小满","homes":[{"id":"f","name":"晚饭","role":"member","memberCount":2,"memberLimit":10,"canInvite":false,"hasDishes":true,"hasLiveDishes":false,"hasOtherMembers":true}],"hasPending":false,"applications":[{"id":"j","familyId":"f","name":"晚饭","state":"approved","canApply":false}]}}
```

## 个人头像（迁移 011）

GET /me 和 GET F/members 的成员项新增 avatarKey，无头像时为 null。GET /me/avatar 获取本人头像，GET F/avatars/{avatarKey} 只允许同家在籍成员获取当前成员的对应版本。成功返回 data 中的 avatarKey 和 image（JPEG data URL）。已移除、被替换或不属于本家的图片返回 404。申请人与邀请预览不包含头像。

PATCH /me 可同时提交 name 与 avatar，至少一项。省略 avatar 保留原图，传 null 恢复默认，传无前缀的 JPG 或 PNG Base64 上传。服务端限制原图 1 MiB、2000 万像素，自动旋转并居中裁成 256 × 256 JPEG。头像和昵称原子保存。含 avatar 时成功返回 {ok:true,avatarKey}，回执不含图片。先升级后端，再发客户端。

## 邀请和申请

每家最多 10 人，包含管理员、大厨和普通家人。GET F/members 另返回 memberLimit 和 canInvite，当前人数取 members.length。邀请和待审申请不占名额，审批通过时再次核对人数。满员后生成邀请、新申请人预览或提交申请、批准待审申请均返回 409 FAMILY_FULL。已有成员和已申请者仍可查询自己的状态。满员不会撤销邀请或拒绝待审申请，空出名额后可在有效期内重新审批。

POST F/invites 返回 id 和一次性展示的 token，链接默认 24 小时有效。DELETE F/invites/{id} 撤销。POST /join-requests 提交 `{"token":"链接令牌","apply":false}` 检查，改为 true 提交。每次主动刷新使用新请求 ID，等待期间可直接 GET /me。示例为同一家庭已申请时的 data。

```json
{"id":"j","name":"晚饭","state":"pending","canApply":false,"alreadyPending":true}
```

| state | 处理 |
|---|---|
| new | 仅预览，canApply 为 true，可以提交 |
| pending | 等待审批，同家换链接仍返回原待审 id，重复操作返回 200 和 alreadyPending=true |
| approved | 历史审批通过不代表仍有权限，以 homes 为准。有效链接命中当前成员时 joined=true，此时 id 沿用原家庭 ID，非 joined 时有记录的 id 为申请 ID |
| rejected | 拒绝，需新邀请 |
| revoked | 待审链接撤销，需新邀请 |
| expired | 到期或因已加入其他家庭而失效，需新邀请 |

canApply 指该链接能否再提交，已有记录不可复用。新邀请需重新预览。不要以家庭名或数组顺序关联申请。链接失效直接检查返回 404，不影响已获批成员。未加入者看不到家庭内容。

GET F/members 返回 members、pending（仅管理员）、invites（仅厨师和管理员）。PATCH F/join-requests/{申请ID} 发送 `{"approve":true}` 或 false，成功返回 ok。PATCH F/members/{uid} 的 role 可为 member、chef、admin（转让）或 remove。管理员先转让才能退出。

## 菜单与同步

- GET/POST F/dishes、PATCH F/dishes/{id} 沿用 name、c、desc、time、asset、live，编辑带 version。POST F/assets 上传 image，GET F/assets/{id} 取图。普通家人仅能读上架菜及关联图片。GET/POST F/wishes 和 POST F/wishes/{id}/decline 保持原接口。
- GET F/meals/{YYYY-MM-DD}/{slot} 首次创建第 1 轮，0/1/2 对应早午晚。北京时间今天和明天可读写，新增 today、tomorrow、role。历史限同日同餐前几轮。家人仅见本人点单和公开最终菜单，厨师含管理员可见全部有效点单及留言。
- 前台每 5 秒查一次，恢复前台或网络时立即刷新。按 uid、家庭、日期、餐次、餐次 id 隔离缓存，丢弃过时响应。比较 id、version、角色和日期。点单、撤回、状态转换会提高 version，菜品、成员、昵称变化也会更新当前轮版本，包括已确认和已开饭餐次。新轮 id 改变，版本可从 0 开始。家庭页及意向列表需单独刷新。10 秒为双机待验目标。
- OPEN 点单中，PREPARING 已确认，READY 已开饭。确认与点单串行，先提交则旧确认需复核，先确认则拒绝后到点单。确认保存菜名快照。明天可确认，当天才可开饭。

orders[].items[].name 保留提交时的菜名。点单中的厨师可见上架菜品的 currentName，用于确认前核对实际将制作的菜名，其他情况为 null。确认后始终以 final 为准。

餐次 data 示例

```json
{"id":"m","round":1,"status":"OPEN","version":3,"orderVersion":1,"chef":false,"role":"member","today":"2026-12-13","tomorrow":"2026-12-14","orders":[{"uid":"u","name":"小满","note":"少盐","active":true,"version":1,"items":[{"id":"d","name":"白菜","live":true}]}],"final":[],"history":[]}
```

以下路径相对 F/meals/{餐次ID}。所有修改成功后重新读取当前餐次。

| 操作 | 请求体和结果 |
|---|---|
| PUT /orders/me | `{"ids":["d"],"note":"少盐","orderVersion":1}` 全量替换，首次为 0，只比较本人版本。返回 `{"ok":true,"orderVersion":2,"mealVersion":4}` |
| DELETE /orders/me | `{"orderVersion":2}` 仅撤本人，返回同上结构。撤销后版本继续递增 |
| POST /confirm | `{"ids":["d"],"mealVersion":4}` 仅采纳有效点单中的上架菜，返回 ok |
| POST /ready | `{"mealVersion":5}` 返回 ok。兼容旧端省略版本，新端必须带上以免误操作其他人刚确认的菜单 |
| POST /reopen | `{"mealVersion":6}` 从准备中或开饭恢复 OPEN，保留仍在家的有效订单和留言，清除最终菜单，返回 ok |
| POST /next | `{"mealVersion":6}` 仅 READY 可用，返回新 id、round，旧轮只读，不能把旧草稿提交到新 id |

## 重试及错误

认证后写请求每次用户操作生成独立 X-Request-Id，推荐 UUID，1–100 位字母数字或点、下划线、冒号、短横线。超时或重登后原样重放同一方法、路径和原始 JSON 字节，包括字段顺序。按 uid 和请求 ID 保存成功回执，和业务更新同事务提交。重放返回原回执，不代表当前版本。修改内容必须换 ID 并重新核对版本。登录换码不适用。创建邀请不保存明文令牌，重复请求返回 INVITE_CREATED，丢失链接时撤销后重新生成。

```json
{"code":409,"errorCode":"ORDER_CHANGED","message":"本人点单已更新，请刷新","requestId":"r3"}
```

code 仍为 HTTP 数字，新增 errorCode。前端保留 requestId 排查，避免按 message 分支。

| HTTP | errorCode | 建议 |
|---|---|---|
| 401 | AUTH_REQUIRED | 重新登录一次，保留邀请参数 |
| 403 | NOT_MEMBER / ROLE_FORBIDDEN | 前者清理原家庭缓存，后者刷新角色并停止越权动作 |
| 404 | INVITE_INVALID / INVITE_EXPIRED / INVITE_REVOKED | 分别提示无效、过期、撤销，请重新分享 |
| 404 | NOT_FOUND | 资源不可用，刷新列表 |
| 409 | HAS_FAMILY / APPLICATION_CLOSED / INVITE_CREATED | 查家庭、刷新审批列表或重新生成链接 |
| 409 | FAMILY_FULL | 提示“家庭已满，最多 10 人”，刷新成员列表，保留待审申请，勿提示链接失效 |
| 409 | FAMILY_NOT_EMPTY | 禁止关闭，转让管理权或联系人工处理 |
| 409 | DIARY_CONFLICT | 保留输入，重查该餐和删除版本，请本人复核 |
| 409 | MEAL_CLOSED / MEAL_CHANGED / ORDER_CHANGED | 停止提交、重新核对汇总或重新核对本人订单 |
| 409 | ROUND_CHANGED / DATE_CHANGED / FUTURE_MEAL | 换轮、刷新日期或等当天开饭 |
| 422 或 409 | DISH_UNAVAILABLE | 提交或确认时刷新上架列表，保留可用选择 |
| 409 | REQUEST_MISMATCH / CONFLICT | 检查请求 ID 或刷新冲突数据，不自动覆盖 |
| 400、413、422 | INVALID_INPUT | 检查 JSON、大小、字段类型和 ID |
| 500、503 | INTERNAL / UNAVAILABLE | 保留请求 ID，核对是否成功，再决定重试 |

服务端按 requestId 的 UTF-8 SHA-256 十六进制值查 requestIdHash。每次网络尝试独立 attemptId。start 表示到达，end 记录状态、错误码、毫秒数及 outcome。committed 表示写事务提交，replay 为已提交回执，read 为查询，rejected 为拒绝，unconfirmed 或仅有 start 时不得推断写入结果。日志不包含原始路径、正文、会话或令牌。

## 迁移与验收

使用 001–011，启动时自动执行缺失迁移。009 为家庭增加 10 人上限，010 新增 diary_entries，不导入样例。011 增加账号头像，已有用户默认无头像。升级前用 `select family_id, count(*) from family_members group by family_id having count(*) > 10` 核对超员情况。如有结果，先由家庭确认成员安排，迁移会停止并保留原关系。仅将 DATABASE_URL 指向独立测试库，设置 TEST_DB=1 后运行 npm run integration。测试建临时 schema，模拟微信身份。真机分享、真实登录、弱网重试、跨午夜和双机可见延迟仍须按 RELEASE.md 验证。

## V1 登录补充

POST /v1/sessions 请求 `{"code":"临时码"}`，成功 `{"data":{"token":"示例业务凭证","uid":"示例用户","expiresIn":604800},"requestId":"r1"}`。GET /v1/me 沿用 serverTime 毫秒时间戳。PATCH /v1/me 仅改本人昵称，DELETE /v1/sessions 注销所有设备，不删除账号。普通接口 401 重登一次，403 按权限处理。

登录 401 WX_CODE_INVALID、WX_CODE_USED 需重新 wx.login，403 WX_BLOCKED 不循环重试，429 LOGIN_LIMIT 稍后重试，503 WX_CONFIG 联系运维。504 WX_TIMEOUT、502 WX_RESPONSE、503 WX_UNAVAILABLE 或 DB_UNAVAILABLE 暂停后重新取码。请求体最多 4096 字节。不要重用一次性 code。测试、正式分别用匹配的 WX_APP_ID 和 API_URL 生成包，API_URL 为 HTTPS 根域名，不带 /v1。密钥只进后端。

内部 GET /health 和 GET /ready 无参数，成功均为 200 `{"ok":true}`。后者检查数据库会话表，失败 503 `{"message":"服务未就绪","errorCode":"DB_UNAVAILABLE","code":503,"requestId":"r2"}`。不验证微信连通性。
