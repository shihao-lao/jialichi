# V1.0 客户端接口协调

沿用 /v1 和 p0-api-contract.md。只在登录时向 POST /sessions 发送微信临时 code，接收 token，GET /me 复核 homes、applications 和角色。PATCH /me 仅提交 name，通过 POST 与 X-Jlc-Action 映射。DELETE /sessions 按现有契约注销所有设备会话。退出家庭另走成员接口，管理员先转让。微信登录配置错误识别 WX_CONFIG，凭证过期识别 401，普通 403 不清会话。

## 尚缺个人信息删除申请及进度查询

以下为建议，未接入。需产品确定是否同时注销账号、家庭管理员转让规则、核验方式、保留范围和时限。阻塞自助删除和隐私说明定稿，不阻塞登录、选图或本地构建。

- 建议 POST /v1/privacy/deletion-requests，使用当前身份和幂等请求号，正文 {"scope":"personal_data","confirmed":true}。返回 {"data":{"id":"申请编号","state":"pending","submittedAt":"时间"}}。提交成功只代表受理。
- 建议 GET /v1/privacy/deletion-requests/me 返回本人申请的 id、state、updatedAt、retainedCategories 和 reason。状态区分 pending、processing、completed、rejected。不得返回其他成员隐私。
- 建议区分 401 AUTH_REQUIRED、403 VERIFICATION_REQUIRED、409 ADMIN_TRANSFER_REQUIRED、409 REQUEST_PENDING、429 RATE_LIMITED 和服务不可用。重复请求返回原申请，删除完成前不得显示已删除。
- 请后端和产品核实账号标识、图片、历史菜单、留言、意向、请求记录及备份的清理周期，提供实际联系渠道。未确认前仅提供反馈咨询。

## 退出前会话已失效

当前 DELETE /sessions 若返回 401，前端只能清除本机状态，无法保证其他设备已注销。请确认是否需要单独的全设备注销流程和再验证。建议有效请求返回 {"data":{"ok":true,"scope":"all"}}，失败提示重新验证。此项不阻塞本机退出。
